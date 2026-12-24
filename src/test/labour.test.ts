import { describe, expect, it } from "vitest";

import { computeBalance, loginEmailFor, signedAmount, wageFor } from "@/lib/labour";

describe("daily wage by attendance status", () => {
  it("pays the full wage for PRESENT, half for HALF_DAY and nothing for ABSENT", () => {
    expect(wageFor("PRESENT", 650)).toBe(650);
    expect(wageFor("HALF_DAY", 650)).toBe(325);
    expect(wageFor("ABSENT", 650)).toBe(0);
  });
});

describe("worker balance", () => {
  it("adds bonuses and subtracts payments, advances and deductions", () => {
    expect(signedAmount("BONUS", 200)).toBe(200);
    expect(signedAmount("PAYMENT", 200)).toBe(-200);
    expect(signedAmount("ADVANCE", 200)).toBe(-200);
    expect(signedAmount("DEDUCTION", 200)).toBe(-200);
  });

  it("is opening + carried forward + wages + bonus - payment - advance - deduction", () => {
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
});

describe("sign-in identifier", () => {
  it("keeps a contractor's email and maps a worker's username to a private address", () => {
    expect(loginEmailFor(" Owner@Example.com ")).toBe("owner@example.com");
    expect(loginEmailFor(" Ramesh.K ")).toBe("ramesh.k@workers.hajri.local");
  });
});
