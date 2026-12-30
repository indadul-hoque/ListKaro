import express from "express";
import { verifyToken } from "../../middlewares/auth.middleware.js";
import {
  saveDeliveryAddress,
  getAllAddress,
  updateDeliveryAddress,
  deleteDeliveryAddress,
} from "./address.controller.js";

const router = express.Router();

router.get("/", verifyToken, getAllAddress);
router.post("/", verifyToken, saveDeliveryAddress);
router.put("/:addressId", verifyToken, updateDeliveryAddress);
router.patch("/:addressId", verifyToken, updateDeliveryAddress);
router.delete("/:addressId", verifyToken, deleteDeliveryAddress);

export default router;
