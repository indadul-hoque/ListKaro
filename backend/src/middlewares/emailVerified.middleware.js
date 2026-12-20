import { User } from "../modules/auth/user.model.js";

export const checkEmailVerification = async (req, res, next) => {
  try {
    const { email } = req.body;

    if (typeof email !== "string" || !email.trim()) {
      return res.status(400).json({
        success: false,
        message: "Valid email is required",
      });
    }

    const user = await User.findOne({ email: email.trim() });

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    if (!user.isVarified) {
      return res.status(403).json({
        success: false,
        message:
          "Email is not verified. Please verify your email before logging in.",
      });
    }

    req.userFromDB = user;
    next();
  } catch (error) {
    console.error("Error in checkEmailVerification middleware:", error);
    res.status(500).json({
      success: false,
      message: "Server error",
    });
  }
};
