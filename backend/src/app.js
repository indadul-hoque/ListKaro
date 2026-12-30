import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import corsOptions from "./config/cors.config.js";
import { env } from "./config/env.js";
import apiRoutes from "./routes/index.js";
import errorMiddleware from "./middlewares/error.middleware.js";
import { handleRazorpayWebhook } from "./modules/orders/payment.controller.js";
import { apiMetrics } from "./middlewares/apiMatrices.middleware.js";
const app = express();

// Trust first proxy (Render, Railway, Nginx, etc.) so secure cookies work properly
if (env.isProduction) {
  app.set("trust proxy", 1);
}

app.use(cors(corsOptions));
app.options("*", cors(corsOptions));

if (process.env.NODE_ENV === "development") app.use(apiMetrics);

app.use(
  express.json({
    limit: "16kb",
    verify: (req, _res, buf) => {
      if (
        req.originalUrl?.startsWith("/api/v1/payments/webhook") ||
        req.originalUrl?.startsWith("/api/payment/webhook")
      ) {
        req.rawBody = buf;
      }
    },
  }),
);
app.use(express.urlencoded({ extended: true, limit: "16kb" }));
app.use(cookieParser());

// Health check route (before error handler)
app.get("/health", (req, res) => {
  res.status(200).json({
    status: "Ok",
    environment: env.nodeEnv,
    uptime: process.uptime(),
  });
});

// Backward-compatible webhook path for existing Razorpay dashboard configs
app.post("/api/payment/webhook", handleRazorpayWebhook);

// Versioned REST API entry point
app.use("/api/v1", apiRoutes);

// JSON 404 fallback for unmatched routes
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: `Route not found: ${req.method} ${req.originalUrl}`,
  });
});

// Global error handler (always last)
app.use(errorMiddleware);

export default app;
