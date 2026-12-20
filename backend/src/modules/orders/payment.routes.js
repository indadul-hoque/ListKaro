import express from "express";
import razorpayInstance from "../../config/razorpay.js";

const paymentRoute = express.Router();

paymentRoute.post("/payment", async (req, res) => {
  const { price } = req.body;
  try {
    const options = {
      amount: Math.round(Number(price) * 100),
      currency: "INR",
      receipt: `receipt_${Date.now()}`,
    };
    const order = await razorpayInstance.orders.create(options);
    res.status(200).json(order);
  } catch (error) {
    res.status(500).json({ error: "Failed to create Razorpay order" });
  }
});

export default paymentRoute;
