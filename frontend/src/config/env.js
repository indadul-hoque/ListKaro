const ENVIRONMENT =
  import.meta.env.VITE_APP_ENV || import.meta.env.MODE || "development";

const fallbackConfig = {
  development: {
    API_URL: "http://localhost:5000/api/v1",
  },
  production: {
    API_URL: "https://listkaro-1.onrender.com/api/v1",
  },
};

const envConfig = fallbackConfig[ENVIRONMENT] || fallbackConfig.development;
const normalizedApiUrl = (import.meta.env.VITE_API_URL || envConfig.API_URL).replace(
  /\/+$/,
  "",
);

export const currentConfig = {
  ENV: ENVIRONMENT,
  IS_PROD: ENVIRONMENT === "production",
  API_URL: normalizedApiUrl.endsWith("/api")
    ? `${normalizedApiUrl}/v1`
    : normalizedApiUrl,
  API_TIMEOUT: Number(import.meta.env.VITE_API_TIMEOUT) || 30000,
  RAZORPAY_KEY_ID: import.meta.env.VITE_RAZORPAY_KEY_ID,
};

export default currentConfig;
