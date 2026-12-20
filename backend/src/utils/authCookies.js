import jwt from "jsonwebtoken";
import { env } from "../config/env.js";

export const getCookieOptions = () => ({
  httpOnly: true,
  secure: env.isProduction,
  sameSite: env.isProduction ? "none" : "lax",
  path: "/",
});

export const generateTokenAndSetCookie = (res, userId) => {
  const token = jwt.sign({ userId }, env.jwtSecret, {
    expiresIn: "7d",
  });

  res.cookie("token", token, {
    ...getCookieOptions(),
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });

  return token;
};

export const clearAuthCookie = (res) => {
  res.clearCookie("token", getCookieOptions());
};
