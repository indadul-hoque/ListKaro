import express from "express";
import { verifyToken } from "../../middlewares/auth.middleware.js";
import { checkEmailVerification } from "../../middlewares/emailVerified.middleware.js";
import {
  signup,
  login,
  logout,
  userProfile,
  varifyEmail,
  softDeleteUser,
  forgotPassword,
  resetPassword,
  checkAuth,
  changePassword,
} from "./auth.controller.js";

const router = express.Router();

router.get("/check-auth", verifyToken, checkAuth);
router.post("/signup", signup);
router.post("/login", checkEmailVerification, login);
router.post("/logout", logout);
router.get("/user-profile", verifyToken, userProfile);
router.post("/change-password", verifyToken, changePassword);
router.post("/verify-email", varifyEmail);
router.delete("/delete-user", verifyToken, softDeleteUser);
router.post("/forgot-password", forgotPassword);
router.post("/reset-password/:token", resetPassword);

export default router;
