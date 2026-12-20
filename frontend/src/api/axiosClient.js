import axios from "axios";
import { currentConfig } from "../config/env";
import { normalizeApiError } from "./errorHandler";

let unauthorizedHandler = null;

export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = typeof handler === "function" ? handler : null;
}

const SILENT_401_PATHS = [
  "/auth/check-auth",
  "/auth/login",
  "/auth/signup",
  "/auth/verify-email",
];

const axiosClient = axios.create({
  baseURL: currentConfig.API_URL,

  // Send httpOnly authentication cookies on every request
  withCredentials: true,

  // Maximum waiting time: 30 seconds
  timeout: currentConfig.API_TIMEOUT || 30000,

  headers: {
    Accept: "application/json",
  },
});

// Request interceptor: ensure FormData lets browser set multipart boundary
axiosClient.interceptors.request.use(
  (config) => {
    if (config.data instanceof FormData && config.headers) {
      delete config.headers["Content-Type"];
      delete config.headers["content-type"];
    }
    return config;
  },
  (error) => Promise.reject(error),
);

// Response interceptor
axiosClient.interceptors.response.use(
  (response) => response,

  (error) => {
    const normalized = normalizeApiError(error);
    error.normalized = normalized;
    error.userMessage = normalized.message;

    const status = error.response?.status;
    const requestUrl = error.config?.url || "";
    const isSilentAuthRoute = SILENT_401_PATHS.some((path) =>
      requestUrl.includes(path),
    );

    if (status === 401 && !isSilentAuthRoute && unauthorizedHandler) {
      unauthorizedHandler(normalized);
    }

    return Promise.reject(error);
  },
);

export default axiosClient;
