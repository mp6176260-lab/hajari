import { describe, expect, it } from "vitest";
import {
  OTP_LENGTH,
  OTP_PATTERN,
  OTP_RESEND_COOLDOWN_SECONDS,
  OTP_TTL_MINUTES,
  OTP_TTL_SECONDS,
  computeOtpExpiry,
  generateNumericOtp,
  getResendWaitSeconds,
  hashOtp,
  isOtpExpired,
  verifyOtpHash,
} from "./otp.js";

const TEST_SECRET = "unit-test-secret-at-least-32-characters-long";

describe("password reset OTP helpers", () => {
  it("generates zero-padded 6-digit numeric OTPs", () => {
    for (let i = 0; i < 50; i++) {
      const otp = generateNumericOtp();
      expect(otp).toHaveLength(OTP_LENGTH);
      expect(OTP_PATTERN.test(otp)).toBe(true);
    }
  });

  it("verifies valid OTP hash bound to normalized email", () => {
    const otp = "042819";
    const digest = hashOtp("User@Example.COM ", otp, TEST_SECRET);
    expect(verifyOtpHash("user@example.com", otp, digest, TEST_SECRET)).toBe(true);
    expect(verifyOtpHash("other@example.com", otp, digest, TEST_SECRET)).toBe(false);
    expect(verifyOtpHash("user@example.com", "042818", digest, TEST_SECRET)).toBe(false);
    expect(verifyOtpHash("user@example.com", "12345", digest, TEST_SECRET)).toBe(false);
    expect(verifyOtpHash("user@example.com", otp, digest, "different-secret-value-for-testing-123")).toBe(
      false,
    );
  });

  it("expires OTP exactly after 3 minutes", () => {
    expect(OTP_TTL_MINUTES).toBe(3);
    expect(OTP_TTL_SECONDS).toBe(180);

    const createdAt = new Date("2026-12-24T12:00:00.000Z");
    const expiresAt = computeOtpExpiry(createdAt);

    expect(isOtpExpired(expiresAt, new Date("2026-12-24T12:02:59.999Z"))).toBe(false);
    expect(isOtpExpired(expiresAt, new Date("2026-12-24T12:03:00.000Z"))).toBe(true);
    expect(isOtpExpired(expiresAt, new Date("2026-12-24T12:03:01.000Z"))).toBe(true);
  });

  it("computes resend cooldown wait seconds accurately", () => {
    const createdAt = new Date("2026-12-24T12:00:00.000Z");
    expect(getResendWaitSeconds(createdAt, new Date("2026-12-24T12:00:00.000Z"))).toBe(
      OTP_RESEND_COOLDOWN_SECONDS,
    );
    expect(getResendWaitSeconds(createdAt, new Date("2026-12-24T12:00:12.100Z"))).toBe(18);
    expect(getResendWaitSeconds(createdAt, new Date("2026-12-24T12:00:30.000Z"))).toBe(0);
  });
});
