import express from "express";
import { verifyToken } from "../../middlewares/auth.middleware.js";
import {
  getUserCart,
  removeItemFromCart,
  addToCart,
} from "./cart.controller.js";

const router = express.Router();

router.post("/add-to-cart", verifyToken, addToCart);
router.get("/user-cart", verifyToken, getUserCart);
router.delete("/user-cart/:productId", verifyToken, removeItemFromCart);

export default router;
