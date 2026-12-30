import express from "express";
import { verifyToken } from "../../middlewares/auth.middleware.js";
import {
  getUserCart,
  removeItemFromCart,
  addToCart,
  updateCartItemQuantity,
} from "./cart.controller.js";

const router = express.Router();

router.get("/", verifyToken, getUserCart);
router.post("/items", verifyToken, addToCart);
router.patch("/items/:productId", verifyToken, updateCartItemQuantity);
router.delete("/items/:productId", verifyToken, removeItemFromCart);

export default router;
