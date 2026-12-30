import express from "express";
import { verifyToken } from "../../middlewares/auth.middleware.js";
import {
  placeOrder,
  getAllOrders,
  getOrderById,
  cancleOrder,
  markPaymentFailed,
  getOrderInvoice,
  downloadOrderInvoice,
} from "./order.controller.js";

const router = express.Router();

router.post("/", verifyToken, placeOrder);
router.get("/", verifyToken, getAllOrders);
router.post("/payment-failed", verifyToken, markPaymentFailed);
router.get("/:orderId", verifyToken, getOrderById);
router.patch("/:orderId/cancel", verifyToken, cancleOrder);
router.get("/:orderId/invoice", verifyToken, getOrderInvoice);
router.get("/:orderId/invoice/download", verifyToken, downloadOrderInvoice);

export default router;
