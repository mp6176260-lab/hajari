import crypto from "node:crypto";

export const APP_NAME = "Digital Hajari Card";
export const OTP_LENGTH = 6;
export const OTP_TTL_MINUTES = 3;
export const OTP_TTL_SECONDS = OTP_TTL_MINUTES * 60;
export const OTP_TTL_MS = OTP_TTL_SECONDS * 1000;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_RESEND_COOLDOWN_SECONDS = 30;
export const OTP_RESEND_COOLDOWN_MS = OTP_RESEND_COOLDOWN_SECONDS * 1000;

export const OTP_PATTERN = /^\d{6}$/;

/** Generates a cryptographically strong 6-digit numeric OTP (zero-padded). */
export function generateNumericOtp(): string {
  return crypto.randomInt(0, 1_000_000).toString().padStart(OTP_LENGTH, "0");
}

/** Computes an HMAC-SHA256 digest bound to the email address so OTPs are never stored in plaintext. */
export function hashOtp(email: string, otp: string, secret: string): string {
  const normalizedEmail = email.trim().toLowerCase();
  return crypto
    .createHmac("sha256", secret)
    .update(`password-reset:${normalizedEmail}:${otp}`)
    .digest("hex");
}

/** Constant-time verification of a 6-digit OTP against a stored HMAC-SHA256 hex digest. */
export function verifyOtpHash(
  email: string,
  otp: string,
  expectedHash: string,
  secret: string,
): boolean {
  if (!OTP_PATTERN.test(otp)) return false;
  const computed = Buffer.from(hashOtp(email, otp, secret), "hex");
  const expected = Buffer.from(expectedHash, "hex");
  if (computed.length !== expected.length) return false;
  return crypto.timingSafeEqual(computed, expected);
}

export function isOtpExpired(expiresAt: Date, now: Date = new Date()): boolean {
  return expiresAt.getTime() <= now.getTime();
}

export function computeOtpExpiry(now: Date = new Date()): Date {
  return new Date(now.getTime() + OTP_TTL_MS);
}

export function getResendWaitSeconds(createdAt: Date, now: Date = new Date()): number {
  const elapsedMs = now.getTime() - createdAt.getTime();
  if (elapsedMs >= OTP_RESEND_COOLDOWN_MS) return 0;
  return Math.ceil((OTP_RESEND_COOLDOWN_MS - elapsedMs) / 1000);
}
