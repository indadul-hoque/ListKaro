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

router.get("/", getAllProducts);
router.get("/search", searchProductsByKeyword);
router.post(
  "/",
  verifyToken,
  roleBasedAccess("admin"),
  memoryImageUpload.array("images"),
  createProduct,
);
router.get("/:id", getSingleProduct);
router.put(
  "/:id",
  verifyToken,
  roleBasedAccess("admin"),
  memoryImageUpload.array("images"),
  updateProduct,
);
router.patch(
  "/:id",
  verifyToken,
  roleBasedAccess("admin"),
  memoryImageUpload.array("images"),
  updateProduct,
);
router.delete("/:id", verifyToken, roleBasedAccess("admin"), deleteProduct);
router.post("/:id/reviews", verifyToken, submitReview);

export default router;
