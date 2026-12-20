import { env } from "./env.js";

const devLocalOrigins = env.isProduction
  ? []
  : ["http://localhost:5173", "http://localhost:7800", "http://127.0.0.1:5173", "http://127.0.0.1:7800"];

export const allowedOrigins = Array.from(
  new Set(
    [env.clientUrl, env.deploymentClientUrl, ...devLocalOrigins].filter(Boolean),
  ),
);

export const corsOptions = {
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      console.warn("🚫 CORS Blocked Origin:", origin);
      callback(new Error("Not allowed by CORS"));
    }
  },
  credentials: true,
  methods: ["GET", "POST", "PUT", "DELETE", "PATCH"],
  allowedHeaders: ["Content-Type"],
};

export default corsOptions;
