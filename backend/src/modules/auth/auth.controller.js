import bcryptjs from "bcryptjs";
import crypto from "node:crypto";
import { User } from "./user.model.js";
import { PendingUser } from "./pendingUser.model.js";
import { getFrontendBaseUrl } from "../../config/env.js";
import {
  generateTokenAndSetCookie,
  clearAuthCookie,
} from "../../utils/authCookies.js";
import { generateVerificationCode } from "../../utils/verificationCode.js";
import {
  sendVarificationEmail,
  sendWelcomeEmail,
  sendPasswordResetEmail,
  sendResetSuccessEmail,
  sendPasswordUpdatedEmail,
} from "../../services/email/email.service.js";

// Signup Controller
export const signup = async (req, res) => {
  try {
    const { name, email, phone, password } = req.body;

    if (!name || !email || !phone || !password) {
      return res.status(400).json({
        success: false,
        message: "Please fill all the fields",
      });
    }

    const userAlreadyExists = await User.findOne({
      $or: [{ email }, { phone }],
    });

    if (userAlreadyExists) {
      const isEmailExist = userAlreadyExists.email === email;
      return res.status(409).json({
        success: false,
        message: isEmailExist
          ? "User already exists with your entered email"
          : "User already exists with your entered phone number",
      });
    }

    await PendingUser.deleteMany({ $or: [{ email }, { phone }] });

    const hashPassword = await bcryptjs.hash(password, 10);
    const varificationOTP = generateVerificationCode();

    const pendingUser = new PendingUser({
      name,
      email,
      phone,
      password: hashPassword,
      varificationOTP,
      varificationOTPExpiresAt: Date.now() + 24 * 60 * 60 * 1000,
      role: "user",
    });

    await pendingUser.save();
    await sendVarificationEmail(email, varificationOTP);

    res.status(201).json({
      success: true,
      message:
        "Awesome! We just sent you a 6-digit code to verify your account.",
      email,
    });
  } catch (error) {
    console.log(error);
    res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// Login Controller
export const login = async (req, res) => {
  const { email, password } = req.body;
  try {
    const user = req.userFromDB || (await User.findOne({ email }));
    if (!user) {
      return res.status(401).json({
        success: false,
        message: "Invalid credentials",
      });
    }

    if (user.isDeleted) {
      return res.status(403).json({
        success: false,
        message:
          "Your account has been deleted. Please contact the administrator.",
      });
    }

    const isPasswordValid = await bcryptjs.compare(password, user.password);
    if (!isPasswordValid) {
      return res.status(401).json({
        success: false,
        message: "Invalid credentials",
      });
    }

    generateTokenAndSetCookie(res, user._id);
    user.lastLogin = new Date();
    await user.save();

    res.status(200).json({
      success: true,
      message: "Logged in successfully",
      user: {
        ...user._doc,
        password: undefined,
        isVerified: user.isVarified,
      },
    });
  } catch (error) {
    console.error("error in login:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Internal server error",
    });
  }
};

// Logout Controller
export const logout = async (req, res) => {
  try {
    clearAuthCookie(res);

    res.status(200).json({
      success: true,
      message: "Logged out successfully",
    });
  } catch (error) {
    console.error("error in logout:", error);
    return res.status(500).json({
      success: false,
      message: error.message || "Internal server error",
    });
  }
};

// Email Verification Controller
export const varifyEmail = async (req, res) => {
  const { code } = req.body;
  try {
    const pendingUser = await PendingUser.findOne({
      varificationOTP: code,
      varificationOTPExpiresAt: { $gt: Date.now() },
    });

    if (!pendingUser) {
      return res.status(400).json({
        success: false,
        message: "Invalid or expired verification code",
      });
    }

    const newUser = new User({
      name: pendingUser.name,
      email: pendingUser.email,
      phone: pendingUser.phone,
      password: pendingUser.password,
      isVarified: true,
      role: "user",
    });

    await newUser.save();
    await PendingUser.deleteOne({ _id: pendingUser._id });

    generateTokenAndSetCookie(res, newUser._id);
    await sendWelcomeEmail(newUser.email, newUser.name);

    res.set("Location", "/api/v1/auth/profile");
    return res.status(201).json({
      success: true,
      message: "Email verified successfully",
      user: {
        ...newUser._doc,
        password: undefined,
        isVerified: newUser.isVarified,
      },
    });
  } catch (error) {
    console.log("error in varifyEmail", error);
    res.status(500).json({
      success: false,
      message: "server error",
      error: error.message,
    });
  }
};

// Forgot Password Controller
export const forgotPassword = async (req, res) => {
  const { email } = req.body;
  try {
    const user = await User.findOne({ email });
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    const resetToken = crypto.randomBytes(20).toString("hex");
    const resetTokenExpiresAt = Date.now() + 60 * 60 * 1000;

    user.resetPasswordToken = resetToken;
    user.resetPasswordExpiresAt = resetTokenExpiresAt;
    await user.save();

    await sendPasswordResetEmail(
      user.email,
      `${getFrontendBaseUrl()}/reset-password/${resetToken}`,
    );

    res.status(200).json({
      success: true,
      message: "Password reset link sent to your email.",
    });
  } catch (error) {
    console.log("error in forgotPassword", error);
    res.status(400).json({ success: false, message: error.message });
  }
};

// Reset Password Controller
export const resetPassword = async (req, res) => {
  try {
    const { token } = req.params;
    const { password } = req.body;

    const user = await User.findOne({
      resetPasswordToken: token,
      resetPasswordExpiresAt: { $gt: Date.now() },
    });

    if (!user) {
      return res.status(400).json({
        success: false,
        message: "Invalid or expired reset token",
      });
    }

    const hashPassword = await bcryptjs.hash(password, 10);
    user.password = hashPassword;
    user.resetPasswordToken = undefined;
    user.resetPasswordExpiresAt = undefined;
    await user.save();

    await sendResetSuccessEmail(user.email);

    res.status(200).json({
      success: true,
      message: "Password reset successfully.",
    });
  } catch (error) {
    console.log("Error in resetPassword: ", error);
    res.status(400).json({ success: false, message: error.message });
  }
};

// Change Password Controller
export const changePassword = async (req, res) => {
  try {
    const { oldPassword, newPassword, confirmPassword } = req.body;
    const user = await User.findById(req.userId);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    const isPasswordValid = await bcryptjs.compare(oldPassword, user.password);
    if (!isPasswordValid) {
      return res.status(400).json({
        success: false,
        message: "Invalid old password",
      });
    }

    if (newPassword !== confirmPassword) {
      return res.status(400).json({
        success: false,
        message: "New password and confirm password do not match",
      });
    }

    user.password = await bcryptjs.hash(newPassword, 10);
    await user.save();
    await sendPasswordUpdatedEmail(user.email);

    res.status(200).json({
      success: true,
      message: "Password changed successfully",
    });
  } catch (error) {
    console.log("Error in changePassword: ", error);
    res.status(400).json({ success: false, message: error.message });
  }
};

// Check Auth Controller
export const checkAuth = async (req, res) => {
  try {
    const user = await User.findById(req.userId).select("-password");
    if (!user) {
      return res.status(401).json({
        success: false,
        message: "User not found",
      });
    }
    res.status(200).json({
      success: true,
      user: {
        ...user._doc,
        password: undefined,
        isVerified: user.isVarified,
      },
    });
  } catch (error) {
    console.log("Error in checkAuth: ", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

export const userProfile = async (req, res) => {
  try {
    const user = await User.findById(req.userId).select(
      "-password -resetPasswordExpiresAt -resetPasswordToken -__v",
    );
    if (!user) {
      return res.status(401).json({
        success: false,
        message: "User not found",
      });
    }
    res.status(200).json({
      success: true,
      user: {
        ...user._doc,
        password: undefined,
        isVerified: user.isVarified,
      },
    });
  } catch (error) {
    console.log("Error in userProfile: ", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// Delete user account
export const softDeleteUser = async (req, res) => {
  try {
    const user = await User.findById(req.userId);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }
    user.isDeleted = true;
    user.deletedAt = Date.now();
    await user.save();
    clearAuthCookie(res);
    res.status(200).json({
      success: true,
      message: "User account deleted successfully",
    });
  } catch (error) {
    console.log("Error in softDeleteUser: ", error);
    res.status(400).json({ success: false, message: error.message });
  }
};
