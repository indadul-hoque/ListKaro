import mongoose from "mongoose";
import Order from "./order.model.js";
import {
  OrderHttpError,
  verifyRazorpaySignature,
  fetchAndVerifyCapturedPayment,
  inspectRazorpayOrderPayments,
  validateAndBuildOrderData,
  deductStockAndClearCart,
  fulfillPaidOrder,
  createCodOrder,
  buildInvoiceReceipt,
  renderInvoicePdfBuffer,
} from "./order.helper.js";
import {
  withTransaction,
  sessionOptions,
} from "../../utils/withTransaction.js";

// ========================================
// PLACE / CONFIRM ORDER
// ========================================

export const placeOrder = async (req, res) => {
  try {
    const userId = req.userId;
    if (!userId) {
      return res.status(401).json({
        message: "Unauthorized! Please log in.",
      });
    }

    const {
      customerDetails,
      cartItems,
      totalAmount,
      paymentMode,
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature,
    } = req.body;

    if (!["online", "cashOnDelivery", "cod"].includes(paymentMode)) {
      return res.status(400).json({
        message: "Invalid payment mode.",
      });
    }

    const normalizedPaymentMode =
      paymentMode === "cod" ? "cashOnDelivery" : paymentMode;

    // Online Payment Confirmation Flow
    if (normalizedPaymentMode === "online") {
      if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
        return res.status(400).json({
          message: "Missing Razorpay payment details.",
        });
      }

      const isSignatureValid = verifyRazorpaySignature({
        razorpayOrderId,
        razorpayPaymentId,
        razorpaySignature,
      });

      if (!isSignatureValid) {
        return res.status(400).json({
          message: "Invalid Razorpay payment signature.",
        });
      }

      const existingOrder = await Order.findOne({
        "paymentDetails.razorpayOrderId": razorpayOrderId,
        userId,
      });

      if (existingOrder) {
        // Fast path: already paid and already fulfilled
        if (
          existingOrder.paymentStatus === "paid" &&
          existingOrder.fulfillmentStatus === "fulfilled"
        ) {
          return res.status(200).json({
            success: true,
            message: "Order already confirmed.",
            order: existingOrder,
          });
        }

        const verifiedPayment = await fetchAndVerifyCapturedPayment({
          razorpayPaymentId,
          expectedRazorpayOrderId: razorpayOrderId,
          expectedAmountInRupees: existingOrder.totalAmount,
        });

        const result = await fulfillPaidOrder({
          existingOrder,
          userId,
          razorpayOrderId,
          razorpayPaymentId,
          razorpaySignature,
          verifiedPayment,
        });

        return res.status(result.status).json({
          success: true,
          message: result.alreadyConfirmed
            ? "Order already confirmed."
            : "Order placed successfully.",
          order: result.order,
        });
      }

      // Direct online confirmation fallback when no pre-created pending order exists
      const { calculatedTotal } = await validateAndBuildOrderData({
        customerDetails,
        cartItems,
        totalAmount,
      });

      const verifiedPayment = await fetchAndVerifyCapturedPayment({
        razorpayPaymentId,
        expectedRazorpayOrderId: razorpayOrderId,
        expectedAmountInRupees: calculatedTotal,
      });

      const createdOrder = await withTransaction(async (session) => {
        const opts = sessionOptions(session);
        const built = await validateAndBuildOrderData({
          customerDetails,
          cartItems,
          totalAmount,
          session,
        });

        await deductStockAndClearCart({
          orderItemsArray: built.orderItemsArray,
          purchasedProductIds: built.purchasedProductIds,
          userId,
          deductStock: true,
          clearCart: true,
          session,
        });

        const draftOrder = {
          _id: new mongoose.Types.ObjectId(),
          userId,
          customerDetails: built.normalizedCustomerDetails,
          orderItems: built.orderItemsArray,
          totalAmount: built.calculatedTotal,
          paymentMode: "online",
          paymentStatus: "paid",
          fulfillmentStatus: "fulfilled",
          shipmentStatus: "confirmed",
          stockDeducted: true,
          cartCleared: true,
          paymentDetails: {
            razorpayOrderId,
            razorpayPaymentId,
            razorpaySignature,
            capturedAmountPaise: verifiedPayment.amountPaise,
            currency: verifiedPayment.currency,
          },
          createdAt: new Date(),
        };
        draftOrder.invoice = buildInvoiceReceipt(draftOrder);

        const [saved] = await Order.create([draftOrder], opts);
        return saved;
      });

      res.set?.("Location", `/api/v1/orders/${createdOrder._id}`);
      return res.status(201).json({
        success: true,
        message: "Order placed successfully.",
        order: createdOrder,
      });
    }

    // 2. Cash on Delivery Flow (completely independent of Razorpay)
    const savedOrder = await createCodOrder({
      userId,
      customerDetails,
      cartItems,
      totalAmount,
    });

    res.set?.("Location", `/api/v1/orders/${savedOrder._id}`);
    return res.status(201).json({
      success: true,
      message: "Order placed successfully.",
      order: savedOrder,
    });
  } catch (error) {
    console.error("Order placement error:", error);

    if (error instanceof OrderHttpError) {
      return res.status(error.status).json({
        message: error.message,
      });
    }

    if (error.name === "ValidationError") {
      return res.status(400).json({
        message: error.message,
      });
    }

    return res.status(500).json({
      message: "Failed to place order.",
    });
  }
};

// ========================================
// CANCEL ORDER
// ========================================

export const cancleOrder = async (req, res) => {
  try {
    const userId = req.userId;
    const orderId = req.params.orderId;

    if (!userId) {
      return res.status(401).json({
        message: "Unauthorized access.",
      });
    }

    const order = await Order.findOne({
      _id: orderId,
      userId,
    });

    if (!order) {
      return res.status(404).json({
        message: "Order not found.",
      });
    }

    if (order.shipmentStatus === "cancelled") {
      return res.status(409).json({
        success: false,
        message: "Order is already cancelled.",
      });
    }

    if (order.shipmentStatus === "delivered") {
      return res.status(409).json({
        success: false,
        message: "Order is already delivered.",
      });
    }

    const doNotCancelOrder = ["preparing", "outForDelivery"];

    if (doNotCancelOrder.includes(order.shipmentStatus)) {
      return res.status(409).json({
        success: false,
        message:
          "Order cannot be cancelled as it is already being prepared or out for delivery.",
      });
    }

    order.shipmentStatus = "cancelled";
    await order.save();

    return res.status(200).json({
      success: true,
      message: "Order cancelled successfully.",
      order,
    });
  } catch (error) {
    console.error("Order cancellation error:", error);

    return res.status(500).json({
      message: "Failed to cancel order.",
    });
  }
};

// ========================================
// GET ALL ORDERS
// ========================================

export const getAllOrders = async (req, res) => {
  try {
    const userId = req.userId;

    if (!userId) {
      return res.status(401).json({
        message: "Unauthorized access.",
      });
    }

    const isPaginated =
      req.query?.page !== undefined || req.query?.limit !== undefined;
    const filter = {
      userId,
      orderConfirmed: true,
      shipmentStatus: { $ne: "cancelled" },
    };

    const query = Order.find(filter).sort({ createdAt: -1 });
    const currentPage = Math.max(1, parseInt(req.query?.page, 10) || 1);
    const perPage = Math.min(50, Math.max(1, parseInt(req.query?.limit, 10) || 10));
    if (isPaginated) {
      query.skip((currentPage - 1) * perPage).limit(perPage);
    }

    const [orders, totalOrders] = await Promise.all([
      query,
      isPaginated ? Order.countDocuments(filter) : Promise.resolve(null),
    ]);
    const total = totalOrders ?? orders.length;

    return res.status(200).json({
      success: true,
      message: "Your orders fetched successfully.",
      totalOrders: total,
      orders,
      data: orders,
      ...(isPaginated
        ? {
            pagination: {
              total,
              page: currentPage,
              limit: perPage,
              totalPages: Math.max(1, Math.ceil(total / perPage)),
            },
          }
        : {}),
    });
  } catch (error) {
    console.error("Get user orders error:", error);

    return res.status(500).json({
      message: "Failed to fetch orders.",
    });
  }
};

// ========================================
// GET ORDER BY ID
// ========================================

export const getOrderById = async (req, res) => {
  try {
    const userId = req.userId;
    const orderId = req.params.orderId;

    if (!userId) {
      return res.status(401).json({
        message: "Unauthorized access.",
      });
    }

    const order = await Order.findOne({
      _id: orderId,
      userId,
    });

    if (!order) {
      return res.status(404).json({
        message: "Order not found.",
      });
    }

    return res.status(200).json({
      message: "Order fetched successfully.",
      order,
    });
  } catch (error) {
    console.error("Get order by ID error:", error);

    return res.status(500).json({
      message: "Failed to fetch order.",
    });
  }
};

// ========================================
// VERIFY & RECORD PAYMENT FAILURE SAFELY
// ========================================

export const markPaymentFailed = async (req, res) => {
  try {
    const userId = req.userId;
    if (!userId) {
      return res.status(401).json({ message: "Unauthorized access." });
    }

    const { razorpayOrderId, razorpayPaymentId, reason } = req.body;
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

    // Never overwrite a paid order as failed
    if (existingOrder.paymentStatus === "paid") {
      if (existingOrder.fulfillmentStatus === "fulfilled") {
        return res.status(200).json({
          success: true,
          status: "paid",
          message: "Order is already paid and confirmed.",
          order: existingOrder,
        });
      }
      return res.status(200).json({
        success: true,
        status: "paid_pending_fulfillment",
        message: "Payment was captured. Retrying confirmation is available.",
        order: existingOrder,
      });
    }

    // Verify actual payment state with Razorpay before marking failed
    let paymentCheck;
    try {
      paymentCheck = await inspectRazorpayOrderPayments({
        razorpayOrderId,
        expectedAmountInRupees: existingOrder.totalAmount,
      });
    } catch (rzpErr) {
      console.error("Unable to verify failure status with Razorpay:", rzpErr);
      return res.status(200).json({
        success: true,
        status: "pending",
        verifiedFailure: false,
        message:
          "Payment status is pending verification with Razorpay. Please check status before retrying.",
        order: existingOrder,
      });
    }

    // If Razorpay actually captured a payment, recover and fulfill it instead of marking failed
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
        status: "paid",
        message: "Payment was captured and your order has been confirmed.",
        order: result.order,
      });
    }

    // If an authorization is still in flight, keep pending rather than falsely marking failed
    if (
      paymentCheck.hasPendingAuthorization ||
      !paymentCheck.latestFailedPayment
    ) {
      return res.status(200).json({
        success: true,
        status: "pending",
        verifiedFailure: false,
        message: "Payment status is currently pending verification.",
        order: existingOrder,
      });
    }

    const failedPayment = paymentCheck.latestFailedPayment;
    const failureMessage = String(
      failedPayment.error_description ||
        reason ||
        "Payment failed at Razorpay.",
    ).slice(0, 300);

    const updatedOrder = await Order.findOneAndUpdate(
      {
        _id: existingOrder._id,
        paymentStatus: { $ne: "paid" },
      },
      {
        $set: {
          paymentStatus: "failed",
          failureReason: failureMessage,
          "paymentDetails.razorpayPaymentId":
            failedPayment.id || razorpayPaymentId || null,
        },
      },
      { new: true },
    );

    return res.status(200).json({
      success: true,
      status: "failed",
      verifiedFailure: true,
      message: failureMessage,
      order: updatedOrder,
    });
  } catch (error) {
    console.error("Mark payment failed error:", error);
    if (error instanceof OrderHttpError) {
      return res.status(error.status).json({ message: error.message });
    }
    return res
      .status(500)
      .json({ message: "Failed to verify payment failure status." });
  }
};

// ========================================
// VIEW & DOWNLOAD SAVED ORDER INVOICE
// ========================================

const resolveDeliveredOrderWithInvoice = async (orderId, userId) => {
  if (!mongoose.Types.ObjectId.isValid(orderId)) {
    throw new OrderHttpError(404, "Order not found.");
  }

  const order = await Order.findOne({ _id: orderId, userId });
  if (!order) {
    throw new OrderHttpError(404, "Order not found.");
  }

  if (order.shipmentStatus !== "delivered") {
    throw new OrderHttpError(
      403,
      "Invoice is available only after the order is delivered.",
    );
  }

  if (!order.invoice?.invoiceNumber) {
    order.invoice = buildInvoiceReceipt(order);
    await order.save();
  }

  return order;
};

export const getOrderInvoice = async (req, res) => {
  try {
    const userId = req.userId;
    if (!userId) {
      return res.status(401).json({ message: "Unauthorized access." });
    }

    const order = await resolveDeliveredOrderWithInvoice(
      req.params.orderId,
      userId,
    );

    return res.status(200).json({
      success: true,
      orderId: order._id,
      shipmentStatus: order.shipmentStatus,
      invoice: order.invoice,
    });
  } catch (error) {
    console.error("Get order invoice error:", error);
    if (error instanceof OrderHttpError) {
      return res.status(error.status).json({ message: error.message });
    }
    return res.status(500).json({ message: "Failed to load order invoice." });
  }
};

export const downloadOrderInvoice = async (req, res) => {
  try {
    const userId = req.userId;
    if (!userId) {
      return res.status(401).json({ message: "Unauthorized access." });
    }

    const order = await resolveDeliveredOrderWithInvoice(
      req.params.orderId,
      userId,
    );

    const pdfBuffer = renderInvoicePdfBuffer(order.invoice, order._id);
    const filename = `ListKaro_Invoice_${order.invoice.invoiceNumber}.pdf`;

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.setHeader("Content-Length", pdfBuffer.length);
    return res.status(200).send(pdfBuffer);
  } catch (error) {
    console.error("Download order invoice error:", error);
    if (error instanceof OrderHttpError) {
      return res.status(error.status).json({ message: error.message });
    }
    return res
      .status(500)
      .json({ message: "Failed to download order invoice." });
  }
};
