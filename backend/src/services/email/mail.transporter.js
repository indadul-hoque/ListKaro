import nodemailer from "nodemailer";
import { OAuth2Client } from "google-auth-library";
import axios from "axios";
import { env } from "../../config/env.js";

const createOAuthClient = () => {
  const client = new OAuth2Client(
    env.googleClientId,
    env.googleClientSecret,
    "https://developers.google.com/oauthplayground",
  );
  client.setCredentials({
    refresh_token: env.googleRefreshToken,
  });
  return client;
};

const sendViaAppPasswordSmtp = async (mailOptions) => {
  const user = env.companyMail || env.senderEmail;
  const transporter = nodemailer.createTransport({
    service: "gmail",
    auth: {
      user,
      pass: env.gmailAppPassword,
    },
  });

  return transporter.sendMail({
    ...mailOptions,
    from: mailOptions.from || user,
  });
};

const sendViaGmailOAuthApi = async (mailOptions) => {
  if (!env.googleClientId || !env.googleClientSecret || !env.googleRefreshToken) {
    throw new Error(
      "Missing Google OAuth credentials (GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, or GOOGLE_REFRESH_TOKEN) in backend/.env.",
    );
  }

  const oauthClient = createOAuthClient();
  const { token } = await oauthClient.getAccessToken();
  if (!token) {
    throw new Error("Google returned an empty access token.");
  }

  const tempTransporter = nodemailer.createTransport({ streamTransport: true });
  const info = await tempTransporter.sendMail({
    ...mailOptions,
    from: mailOptions.from || env.senderEmail,
  });

  const chunks = [];
  for await (const chunk of info.message) {
    chunks.push(chunk);
  }
  const encodedMessage = Buffer.concat(chunks)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

  const response = await axios.post(
    "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
    { raw: encodedMessage },
    {
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
    },
  );

  return response.data;
};

export const mailTransporter = {
  sendMail: async (mailOptions) => {
    try {
      if (env.gmailAppPassword && (env.companyMail || env.senderEmail)) {
        return await sendViaAppPasswordSmtp(mailOptions);
      }
      return await sendViaGmailOAuthApi(mailOptions);
    } catch (error) {
      const oauthError = error?.response?.data?.error;
      const details = error?.response?.data || error.message;

      if (oauthError === "unauthorized_client") {
        console.error(
          "Email sending failed (unauthorized_client): GOOGLE_REFRESH_TOKEN does not match GOOGLE_CLIENT_ID/GOOGLE_CLIENT_SECRET. Regenerate in OAuth Playground with 'Use your own OAuth credentials' enabled or set GMAIL_APP_PASSWORD in backend/.env.",
          details,
        );
      } else if (oauthError === "invalid_grant") {
        console.error(
          "Email sending failed (invalid_grant): GOOGLE_REFRESH_TOKEN is expired or revoked. Regenerate it or set GMAIL_APP_PASSWORD in backend/.env.",
          details,
        );
      } else {
        console.error("Email sending using API failed:", details);
      }
      throw error;
    }
  },
};
