import razorpayInstance from "../../config/razorpay.js";
import { env } from "../../config/env.js";
import {
  withTransaction,
  sessionOptions,
} from "../../utils/withTransaction.js";
import Order from "./order.model.js";
import {
  OrderHttpError,
  validateAndBuildOrderData,
  verifyRazorpayWebhookSignature,
  fetchAndVerifyCapturedPayment,
  inspectRazorpayOrderPayments,
  fulfillPaidOrder,
} from "./order.helper.js";

/**
 * Creates a Razorpay order after validating checkout data against MongoDB
 * and persists a pending order linked to the Razorpay order ID.
 */
export const createRazorpayOrder = async (req, res) => {
  try {
    const userId = req.userId;
    const { customerDetails, cartItems, totalAmount } = req.body;

    const { normalizedCustomerDetails, orderItemsArray, calculatedTotal } =
      await validateAndBuildOrderData({
        customerDetails,
        cartItems,
        totalAmount,
      });

    const razorpayOrder = await razorpayInstance.orders.create({
      amount: Math.round(calculatedTotal * 100),
      currency: "INR",
      receipt: `receipt_${Date.now()}`,
    });

    const pendingOrder = await withTransaction(async (session) => {
      const [createdOrder] = await Order.create(
        [
          {
            userId,
            customerDetails: normalizedCustomerDetails,
            orderItems: orderItemsArray,
            totalAmount: calculatedTotal,
            paymentMode: "online",
            paymentStatus: "pending",
            fulfillmentStatus: "pending",
            shipmentStatus: "pending",
            stockDeducted: false,
            cartCleared: false,
            paymentDetails: {
              razorpayOrderId: razorpayOrder.id,
              razorpayPaymentId: null,
              razorpaySignature: null,
              capturedAmountPaise: null,
              currency: razorpayOrder.currency || "INR",
            },
          },
        ],
        sessionOptions(session),
      );

      return createdOrder;
    });

    return res.status(200).json({
      success: true,
      id: razorpayOrder.id,
      amount: razorpayOrder.amount,
      currency: razorpayOrder.currency,
      orderId: pendingOrder._id,
    });
  } catch (error) {
    console.error("Create Razorpay order error:", error);

    return res.status(error.status || 500).json({
      success: false,
      message: error.message || "Unable to initiate payment.",
    });
  }
};

/**
 * Reconciles an existing online order by checking MongoDB state and Razorpay's
 * authoritative payment status. Allows safe recovery after a page refresh.
 */
export const reconcilePaymentOrder = async (req, res) => {
  try {
    const userId = req.userId;
    const { razorpayOrderId } = req.params;

    if (!razorpayOrderId) {
      return res.status(400).json({ message: "razorpayOrderId is required." });
    }

    const existingOrder = await Order.findOne({
      "paymentDetails.razorpayOrderId": razorpayOrderId,
      userId,
    });

    if (!existingOrder) {
      return res.status(404).json({ message: "Order not found." });
    }

    if (
      existingOrder.paymentStatus === "paid" &&
      existingOrder.fulfillmentStatus === "fulfilled"
    ) {
      return res.status(200).json({
        success: true,
        status: "confirmed",
        order: existingOrder,
      });
    }

    if (
      existingOrder.paymentStatus === "paid" &&
      existingOrder.fulfillmentStatus === "manual_review"
    ) {
      return res.status(409).json({
        success: false,
        status: "manual_review",
        message:
          existingOrder.failureReason ||
          "Payment was captured, but stock was unavailable. Flagged for manual review or refund.",
        order: existingOrder,
      });
    }

    const paymentCheck = await inspectRazorpayOrderPayments({
      razorpayOrderId,
      expectedAmountInRupees: existingOrder.totalAmount,
    });

    if (paymentCheck.capturedPayment) {
      const result = await fulfillPaidOrder({
        existingOrder,
        userId,
        razorpayOrderId,
        razorpayPaymentId: paymentCheck.capturedPayment.id,
        verifiedPayment: {
          id: paymentCheck.capturedPayment.id,
          status: paymentCheck.capturedPayment.status,
          amountPaise: Number(paymentCheck.capturedPayment.amount),
          currency: String(paymentCheck.capturedPayment.currency).toUpperCase(),
        },
      });

      return res.status(200).json({
        success: true,
        status: "confirmed",
        order: result.order,
      });
    }

    return res.status(200).json({
      success: true,
      status: existingOrder.paymentStatus,
      hasPendingAuthorization: paymentCheck.hasPendingAuthorization,
      order: existingOrder,
    });
  } catch (error) {
    console.error("Reconcile payment order error:", error);
    if (error instanceof OrderHttpError) {
      return res.status(error.status).json({
        success: false,
        message: error.message,
      });
    }
    return res.status(500).json({
      success: false,
      message: "Failed to reconcile payment status.",
    });
  }
};

/**
 * Razorpay Webhook endpoint for server-to-server payment reconciliation.
 * Verifies raw-body HMAC signature and processes events idempotently.
 */
export const handleRazorpayWebhook = async (req, res) => {
  try {
    if (!env.razorpayWebhookSecret) {
      return res.status(503).json({
        success: false,
        message: "Webhook secret is not configured.",
      });
    }

    const signature = req.headers["x-razorpay-signature"];
    const eventId = req.headers["x-razorpay-event-id"] || null;

    const isValid = verifyRazorpayWebhookSignature({
      rawBody: req.rawBody,
      signature,
    });

    if (!isValid) {
      return res.status(400).json({
        success: false,
        message: "Invalid Razorpay webhook signature.",
      });
    }

    const eventType = req.body?.event;
    const paymentEntity = req.body?.payload?.payment?.entity;
    const orderEntity = req.body?.payload?.order?.entity;
    const razorpayOrderId = paymentEntity?.order_id || orderEntity?.id;
    const razorpayPaymentId = paymentEntity?.id || null;

    if (!razorpayOrderId) {
      return res.status(200).json({ success: true, ignored: true });
    }

    const existingOrder = await Order.findOne({
      "paymentDetails.razorpayOrderId": razorpayOrderId,
    });

    if (!existingOrder) {
      return res.status(200).json({ success: true, ignored: true });
    }

    if (
      eventId &&
      existingOrder.processedWebhookEvents?.includes(String(eventId))
    ) {
      return res.status(200).json({ success: true, duplicate: true });
    }

    if (eventType === "payment.captured" || eventType === "order.paid") {
      if (!razorpayPaymentId) {
        return res.status(200).json({ success: true, ignored: true });
      }

      const verifiedPayment = await fetchAndVerifyCapturedPayment({
        razorpayPaymentId,
        expectedRazorpayOrderId: razorpayOrderId,
        expectedAmountInRupees: existingOrder.totalAmount,
      });

      await fulfillPaidOrder({
        existingOrder,
        userId: existingOrder.userId,
        razorpayOrderId,
        razorpayPaymentId,
        verifiedPayment,
        webhookEventId: eventId ? String(eventId) : null,
      });

      return res.status(200).json({ success: true, reconciled: true });
    }

    if (eventType === "payment.failed") {
      await Order.findOneAndUpdate(
        {
          _id: existingOrder._id,
          paymentStatus: { $ne: "paid" },
        },
        {
          $set: {
            paymentStatus: "failed",
            failureReason: String(
              paymentEntity?.error_description || "Payment failed at Razorpay.",
            ).slice(0, 300),
            ...(razorpayPaymentId
              ? { "paymentDetails.razorpayPaymentId": razorpayPaymentId }
              : {}),
          },
          ...(eventId
            ? { $addToSet: { processedWebhookEvents: String(eventId) } }
            : {}),
        },
      );

      return res.status(200).json({ success: true, recordedFailure: true });
    }

    return res.status(200).json({ success: true, ignored: true });
  } catch (error) {
    console.error("Razorpay webhook error:", error);
    return res.status(500).json({
      success: false,
      message: "Webhook processing failed.",
    });
  }
};
