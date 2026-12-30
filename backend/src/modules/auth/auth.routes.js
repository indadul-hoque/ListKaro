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

router.get("/me", verifyToken, checkAuth);
router.post("/signup", signup);
router.post("/login", checkEmailVerification, login);
router.post("/logout", logout);
router.get("/profile", verifyToken, userProfile);
router.patch("/password", verifyToken, changePassword);
router.post("/verify-email", varifyEmail);
router.delete("/account", verifyToken, softDeleteUser);
router.post("/forgot-password", forgotPassword);
router.post("/reset-password/:token", resetPassword);

export default router;
