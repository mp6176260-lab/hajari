import { describe, expect, it } from "vitest";
import {
  USERNAME_PATTERN,
  computeBalance,
  computeWageAmount,
  formatDateOnly,
  monthDateBounds,
  normalizeUsername,
  parseDateOnly,
} from "./domain.js";

describe("backend domain rules", () => {
  it("computes attendance wages accurately with rounding", () => {
    expect(computeWageAmount("PRESENT", 650)).toBe(650);
    expect(computeWageAmount("HALF_DAY", 651)).toBe(325.5);
    expect(computeWageAmount("HALF_DAY", 333.33)).toBe(166.67);
    expect(computeWageAmount("ABSENT", 650)).toBe(0);
  });

  it("computes worker balance accurately", () => {
    expect(
      computeBalance({
        opening: 1000,
        carried: 500,
        earned: 6500,
        bonus: 300,
        payment: 4000,
        advance: 1000,
        deduction: 150,
      }),
    ).toBe(3150);
  });

  it("normalizes and validates worker usernames", () => {
    const clean = normalizeUsername("  Ramesh.K_01 ");
    expect(clean).toBe("ramesh.k_01");
    expect(USERNAME_PATTERN.test(clean)).toBe(true);
    expect(USERNAME_PATTERN.test("ab")).toBe(false);
    expect(USERNAME_PATTERN.test("bad space")).toBe(false);
  });

  it("handles UTC date-only bounds cleanly", () => {
    const d = parseDateOnly("2026-02-15");
    expect(formatDateOnly(d)).toBe("2026-02-15");
    const { from, to } = monthDateBounds("2026-02");
    expect(formatDateOnly(from)).toBe("2026-02-01");
    expect(formatDateOnly(to)).toBe("2026-02-28");
  });
});
