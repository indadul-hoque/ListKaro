import crypto from "node:crypto";

export const generateVerificationCode = () => {
  return crypto.randomInt(100000, 1000000).toString();
};
