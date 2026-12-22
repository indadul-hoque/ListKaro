import express from "express";
import { verifyToken } from "../../middlewares/auth.middleware.js";
import {
  createRazorpayOrder,
  reconcilePaymentOrder,
  handleRazorpayWebhook,
} from "./payment.controller.js";

const router = express.Router();

router.post("/create-order", verifyToken, createRazorpayOrder);
router.get("/reconcile/:razorpayOrderId", verifyToken, reconcilePaymentOrder);
router.post("/webhook", handleRazorpayWebhook);

export default router;
