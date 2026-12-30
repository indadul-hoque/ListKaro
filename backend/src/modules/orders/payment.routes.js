import express from "express";
import { verifyToken } from "../../middlewares/auth.middleware.js";
import {
  createRazorpayOrder,
  reconcilePaymentOrder,
  handleRazorpayWebhook,
} from "./payment.controller.js";

const router = express.Router();

router.post("/orders", verifyToken, createRazorpayOrder);
router.get("/orders/:razorpayOrderId/reconcile", verifyToken, reconcilePaymentOrder);
router.post("/webhook", handleRazorpayWebhook);

export default router;
