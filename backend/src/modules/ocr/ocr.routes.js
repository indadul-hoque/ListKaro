import express from "express";
import { verifyToken } from "../../middlewares/auth.middleware.js";
import { diskOcrUpload } from "../../middlewares/upload.middleware.js";
import { extractProductDataFromImage } from "./ocr.controller.js";
import { bulkUploadProducts } from "./bulkUpload.controller.js";

const router = express.Router();

router.post(
  "/upload-ocr",
  verifyToken,
  diskOcrUpload.single("image"),
  extractProductDataFromImage,
);
router.post("/bulk-upload", verifyToken, bulkUploadProducts);

export default router;
