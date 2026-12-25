import nodemailer, { type Transporter } from "nodemailer";
import { env } from "../config/env.js";
import { APP_NAME, OTP_TTL_MINUTES } from "./otp.js";

let cachedTransporter: Transporter | null = null;

export function isSmtpConfigured(): boolean {
  return Boolean(env.smtp.user && env.smtp.pass && env.smtp.fromEmail);
}

function getTransporter(): Transporter {
  if (!cachedTransporter) {
    cachedTransporter = nodemailer.createTransport({
      host: env.smtp.host,
      port: env.smtp.port,
      secure: env.smtp.secure,
      auth: {
        user: env.smtp.user,
        pass: env.smtp.pass,
      },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
    });
  }
  return cachedTransporter;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export async function sendPasswordResetOtpEmail(params: {
  to: string;
  recipientName: string;
  otp: string;
}): Promise<void> {
  if (!isSmtpConfigured()) {
    throw new Error("SMTP credentials are not configured.");
  }

  const { to, recipientName, otp } = params;
  const safeName = escapeHtml(recipientName || "Contractor");
  const safeOtp = escapeHtml(otp);
  const spacedOtp = safeOtp.split("").join(" ");

  const subject = `Your ${APP_NAME} Password Reset OTP`;

  const text = [
    `Hello ${recipientName || "Contractor"},`,
    "",
    `We received a request to reset the password for your ${APP_NAME} contractor account.`,
    "",
    `Your 6-digit OTP is: ${otp}`,
    "",
    `This OTP is valid for ${OTP_TTL_MINUTES} minutes. Do not share this code with anyone.`,
    "",
    "If you did not request a password reset, you can safely ignore this email.",
    "",
    `— ${APP_NAME}`,
  ].join("\n");

  const html = `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:24px;background-color:#f4f4f5;font-family:Arial,Helvetica,sans-serif;color:#18181b;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:10px;border:1px solid #e4e4e7;overflow:hidden;">
      <tr>
        <td style="padding:20px 24px;background:#18181b;color:#ffffff;">
          <h1 style="margin:0;font-size:18px;font-weight:700;letter-spacing:0.2px;">${APP_NAME}</h1>
          <p style="margin:4px 0 0;font-size:12px;color:#d4d4d8;">Password Reset Verification</p>
        </td>
      </tr>
      <tr>
        <td style="padding:24px;">
          <p style="margin:0 0 12px;font-size:14px;line-height:1.5;">Hello ${safeName},</p>
          <p style="margin:0 0 20px;font-size:14px;line-height:1.5;color:#3f3f46;">
            Use the 6-digit OTP below to reset your <strong>${APP_NAME}</strong> contractor account password:
          </p>
          <div style="margin:0 0 20px;padding:16px;text-align:center;background:#f4f4f5;border:1px solid #e4e4e7;border-radius:8px;">
            <span style="font-family:'Courier New',Courier,monospace;font-size:32px;font-weight:700;letter-spacing:6px;color:#09090b;">${spacedOtp}</span>
          </div>
          <p style="margin:0 0 12px;font-size:13px;line-height:1.5;color:#3f3f46;">
            This OTP is valid for <strong>${OTP_TTL_MINUTES} minutes</strong>. Please do not share it with anyone.
          </p>
          <p style="margin:0;font-size:12px;line-height:1.5;color:#71717a;">
            If you did not request a password reset, you can safely ignore this email and your password will remain unchanged.
          </p>
        </td>
      </tr>
      <tr>
        <td style="padding:14px 24px;border-top:1px solid #e4e4e7;font-size:11px;color:#71717a;">
          Sent by ${APP_NAME}
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const transporter = getTransporter();
  await transporter.sendMail({
    from: {
      name: env.smtp.fromName,
      address: env.smtp.fromEmail,
    },
    to,
    subject,
    text,
    html,
  });
}
