import Razorpay from "razorpay";
import { env } from "./env.js";

const razorpayInstance = new Razorpay({
  key_id: env.razorpayKeyId,
  key_secret: env.razorpayKeySecret,
});

export default razorpayInstance;
