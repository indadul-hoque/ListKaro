import express from "express";
import { memoryImageUpload } from "../../middlewares/upload.middleware.js";
import {
  verifyToken,
  roleBasedAccess,
} from "../../middlewares/auth.middleware.js";
import { addCategory, getAllCategories } from "./category.contoller.js";

const router = express.Router();

router.get("/", getAllCategories);
router.post(
  "/",
  verifyToken,
  roleBasedAccess("admin"),
  memoryImageUpload.single("image"),
  addCategory,
);

export default router;
