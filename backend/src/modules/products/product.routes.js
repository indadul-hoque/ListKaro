import express from "express";
import { memoryImageUpload } from "../../middlewares/upload.middleware.js";
import {
  verifyToken,
  roleBasedAccess,
} from "../../middlewares/auth.middleware.js";
import {
  createProduct,
  searchProductsByKeyword,
  getAllProducts,
  updateProduct,
  deleteProduct,
  getSingleProduct,
  submitReview,
} from "./product.controller.js";

const router = express.Router();

router.post(
  "/createProduct",
  verifyToken,
  roleBasedAccess("admin"),
  memoryImageUpload.array("images"),
  createProduct,
);
router.get("/searchProductsByKeyword", searchProductsByKeyword);
router.get("/getAllProducts", getAllProducts);
router.get("/singleProduct/:id", getSingleProduct);
router.put(
  "/updateProduct/:id",
  verifyToken,
  memoryImageUpload.array("images"),
  updateProduct,
);
router.delete("/deleteProduct/:id", verifyToken, deleteProduct);
router.post("/submitReview/:id", verifyToken, submitReview);

export default router;
