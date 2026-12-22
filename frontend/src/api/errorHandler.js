/**
 * Standardized API error shape returned across all service modules.
 */
export class ApiError extends Error {
  constructor({ message, status = null, code = null, data = null, originalError = null }) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.data = data;
    this.originalError = originalError;
  }
}

const STATUS_FALLBACK_MESSAGES = {
  400: "Invalid request. Please check the submitted details.",
  401: "Your session has expired. Please sign in again.",
  403: "You do not have permission to perform this action.",
  404: "The requested resource was not found.",
  409: "This record already exists.",
  413: "Uploaded file is too large.",
  422: "Validation failed. Please review your input.",
  429: "Too many requests. Please wait a moment and try again.",
  500: "Server error. Please try again later.",
  502: "Bad gateway. The server is temporarily unavailable.",
  503: "Service unavailable. Please try again shortly.",
};

/**
 * Extracts a clean, user-friendly error payload from any Axios/network error.
 */
export function normalizeApiError(error) {
  if (error instanceof ApiError) {
    return error;
  }

  if (error?.code === "ECONNABORTED") {
    return new ApiError({
      message: "Request timed out. Please check your connection and try again.",
      status: null,
      code: "TIMEOUT",
      originalError: error,
    });
  }

  if (!error?.response) {
    return new ApiError({
      message: "Network error. Unable to reach the server.",
      status: null,
      code: error?.code || "NETWORK_ERROR",
      originalError: error,
    });
  }

  const { status, data } = error.response;
  const isHtmlString =
    typeof data === "string" && /^\s*</.test(data);
  const serverMessage =
    (!isHtmlString && typeof data === "string" && data.trim()) ||
    data?.message ||
    data?.error ||
    null;

  const message =
    serverMessage ||
    STATUS_FALLBACK_MESSAGES[status] ||
    (status >= 500
      ? "Something went wrong on the server. Please try again later."
      : "Request failed. Please try again.");

  return new ApiError({
    message,
    status,
    code: data?.code || null,
    data: data || null,
    originalError: error,
  });
}

/**
 * Convenience helper for UI components and stores to extract a readable error string.
 */
export function getApiErrorMessage(error, fallback = "Something went wrong. Please try again.") {
  if (!error) return fallback;
  if (error.userMessage) return error.userMessage;
  if (error.normalized?.message) return error.normalized.message;
  return normalizeApiError(error).message || fallback;
}
