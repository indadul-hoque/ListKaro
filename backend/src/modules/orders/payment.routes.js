import express from "express";
import razorpayInstance from "../../config/razorpay.js";
import { verifyToken } from "../../middlewares/auth.middleware.js";
import Order from "./order.model.js";
import { validateAndBuildOrderData } from "./order.controller.js";
import { withTransaction, sessionOptions } from "../../utils/withTransaction.js";

const paymentRoute = express.Router();

paymentRoute.post("/payment", verifyToken, async (req, res) => {
  try {
    const userId = req.userId;
    const { customerDetails, cartItems, totalAmount, price } = req.body;

    // Preferred checkout flow: validate customer, stock, and server-side total BEFORE opening Razorpay
    if (customerDetails && Array.isArray(cartItems) && cartItems.length > 0) {
      const {
        normalizedCustomerDetails,
        orderItemsArray,
        calculatedTotal,
      } = await validateAndBuildOrderData({
        customerDetails,
        cartItems,
        totalAmount: totalAmount ?? price,
      });

      const rzpOrder = await razorpayInstance.orders.create({
        amount: Math.round(calculatedTotal * 100),
        currency: "INR",
        receipt: `receipt_${Date.now()}`,
      });

      const pendingOrder = await withTransaction(async (session) => {
        const [created] = await Order.create(
          [
            {
              userId,
              customerDetails: normalizedCustomerDetails,
              orderItems: orderItemsArray,
              totalAmount: calculatedTotal,
              paymentMode: "online",
              paymentStatus: "pending",
              shipmentStatus: "pending",
              paymentDetails: {
                razorpayOrderId: rzpOrder.id,
                razorpayPaymentId: null,
                razorpaySignature: null,
              },
            },
          ],
          sessionOptions(session),
        );
        return created;
      });

      return res.status(200).json({
        ...rzpOrder,
        orderId: pendingOrder._id,
      });
    }

    // Legacy fallback if only { price } is passed
    const numericPrice = Number(price);
    if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
      return res.status(400).json({ message: "Valid payment amount is required" });
    }

    const rzpOrder = await razorpayInstance.orders.create({
      amount: Math.round(numericPrice * 100),
      currency: "INR",
      receipt: `receipt_${Date.now()}`,
    });

    return res.status(200).json(rzpOrder);
  } catch (error) {
    console.error("Create Razorpay order error:", error);
    const status = error.status || 500;
    return res.status(status).json({
      message: error.message || "Failed to create Razorpay order",
      error: error.message || "Failed to create Razorpay order",
    });
  }
});

export default paymentRoute;
