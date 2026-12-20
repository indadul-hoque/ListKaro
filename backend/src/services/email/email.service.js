import { env } from "../../config/env.js";
import { mailTransporter } from "./mail.transporter.js";
import {
  VERIFICATION_EMAIL_TEMPLATE,
  WELCOME_TEMPLATE,
  PASSWORD_RESET_REQUEST_TEMPLATE,
  PASSWORD_RESET_SUCCESS_TEMPLATE,
  PASSWORD_UPDATED_TEMPLATE,
} from "./email.templates.js";

export const sendVarificationEmail = async (email, varificationOTP) => {
  try {
    await mailTransporter.sendMail({
      from: env.senderEmail,
      to: email,
      subject: "Verify your email",
      html: VERIFICATION_EMAIL_TEMPLATE.replace(
        "{verificationCode}",
        varificationOTP,
      ),
      category: "Email Verification",
    });
  } catch (error) {
    throw new Error(`Error sending varification email: ${error.message || error}`);
  }
};

export const sendWelcomeEmail = async (email, name) => {
  try {
    await mailTransporter.sendMail({
      from: env.senderEmail,
      to: email,
      subject: "Welcome to ListKaro",
      html: WELCOME_TEMPLATE.replace("{name}", name),
      text: `Welcome ${name}, we are glad to have you on board`,
      category: "Welcome",
    });
  } catch (error) {
    console.error("Welcome email error:", error.message);
  }
};

export const sendPasswordResetEmail = async (email, resetURL) => {
  try {
    await mailTransporter.sendMail({
      from: env.senderEmail,
      to: email,
      subject: "Reset your password",
      html: PASSWORD_RESET_REQUEST_TEMPLATE.replace("{resetURL}", resetURL),
      category: "Password reset",
    });
  } catch (error) {
    console.error(error);
    throw new Error(`Error sending password reset email: ${error.message || error}`);
  }
};

export const sendResetSuccessEmail = async (email) => {
  try {
    await mailTransporter.sendMail({
      from: env.senderEmail,
      to: email,
      subject: "Password reset successful",
      html: PASSWORD_RESET_SUCCESS_TEMPLATE,
      category: "Password reset",
    });
  } catch (error) {
    console.error(error);
    throw new Error(
      `Error sending password reset successful email: ${error.message || error}`,
    );
  }
};

export const sendPasswordUpdatedEmail = async (email) => {
  try {
    await mailTransporter.sendMail({
      from: env.senderEmail,
      to: email,
      subject: "Password updated successfully",
      html: PASSWORD_UPDATED_TEMPLATE,
      category: "Password reset",
    });
  } catch (error) {
    console.error(error);
    throw new Error(`Error sending password updated email: ${error.message || error}`);
  }
};
