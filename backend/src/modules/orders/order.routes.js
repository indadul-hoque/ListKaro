import express from "express";
import { verifyToken } from "../../middlewares/auth.middleware.js";
import {
  placeOrder,
  getAllOrders,
  getOrderById,
  cancleOrder,
  markPaymentFailed,
} from "./order.controller.js";

const router = express.Router();

router.post("/", verifyToken, placeOrder);
router.post("/place-order", verifyToken, placeOrder);
router.post("/order", verifyToken, placeOrder);
router.post("/payment-failed", verifyToken, markPaymentFailed);
router.put("/cancel-order/:orderId", verifyToken, cancleOrder);
router.get("/get-all-orders", verifyToken, getAllOrders);
router.get("/get-order-by-id/:orderId", verifyToken, getOrderById);

export default router;
