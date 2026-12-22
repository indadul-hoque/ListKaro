import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, "../../.env") });

const NODE_ENV = process.env.NODE_ENV || "development";
const isProduction = NODE_ENV === "production";

export const env = {
  nodeEnv: NODE_ENV,
  isProduction,
  port: Number(process.env.PORT) || 5000,
  mongoUri: process.env.MONGO_URI || "",
  jwtSecret: process.env.JWT_SECRET || "",

  clientUrl: (process.env.CLIENT_URL || "http://localhost:5173").trim(),
  deploymentClientUrl: (process.env.DEPLOYMENT_CLIENT_URL || "").trim(),

  // Scaling / Clustering: single process in dev by default, configurable in prod
  enableCluster:
    process.env.ENABLE_CLUSTER === "true" ||
    (isProduction && process.env.ENABLE_CLUSTER !== "false"),
  webConcurrency: Number(process.env.WEB_CONCURRENCY) || (isProduction ? 2 : 1),

  // Azure OCR
  azureKey: (process.env.AZURE_KEY || "").trim(),
  azureEndpoint: (process.env.AZURE_ENDPOINT || "").trim(),

  // Razorpay
  razorpayKeyId: (process.env.Razor_Key_Id || "").trim(),
  razorpayKeySecret: (process.env.Razor_Sec_Key || "").trim(),
  razorpayWebhookSecret: (
    process.env.RAZORPAY_WEBHOOK_SECRET ||
    process.env.Razor_Webhook_Secret ||
    ""
  ).trim(),

  // Cloudinary
  cloudinaryCloudName: (process.env.CLOUDINARY_CLOUD_NAME || "").trim(),
  cloudinaryApiKey: (process.env.CLOUDINARY_API_KEY || "").trim(),
  cloudinaryApiSecret: (process.env.CLOUDINARY_API_SECRET || "").trim(),

  // Email (OAuth2 + optional App Password SMTP)
  googleClientId: (process.env.GOOGLE_CLIENT_ID || "").trim(),
  googleClientSecret: (process.env.GOOGLE_CLIENT_SECRET || "").trim(),
  googleRefreshToken: (process.env.GOOGLE_REFRESH_TOKEN || "").trim(),
  senderEmail: (process.env.SENDER_EMAIL || "").trim(),
  gmailAppPassword: (
    process.env.GMAIL_APP_PASSWORD ||
    process.env.Company_Pass ||
    ""
  ).trim(),
  companyMail: (process.env.Company_Mail || "").trim(),
  companyPass: (process.env.Company_Pass || "").trim(),
};

export const getFrontendBaseUrl = () => {
  if (env.isProduction && env.deploymentClientUrl) {
    return env.deploymentClientUrl.replace(/\/+$/, "");
  }
  return env.clientUrl.replace(/\/+$/, "");
};
