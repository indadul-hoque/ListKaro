import express from "express";
import { verifyToken } from "../../middlewares/auth.middleware.js";
import {
  getUserCart,
  removeItemFromCart,
  addToCart,
  updateCartItemQuantity,
} from "./cart.controller.js";

const router = express.Router();

router.post("/add-to-cart", verifyToken, addToCart);
router.get("/user-cart", verifyToken, getUserCart);
router.patch("/user-cart/:productId", verifyToken, updateCartItemQuantity);
router.delete("/user-cart/:productId", verifyToken, removeItemFromCart);

export default router;
