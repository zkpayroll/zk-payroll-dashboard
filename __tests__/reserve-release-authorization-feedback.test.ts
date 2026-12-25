import { describe, expect, it } from "vitest";
import {
  canReleaseTreasuryReserve,
  evaluateReserveReleaseAuthorization,
} from "@/lib/treasury/reserveReleaseAuthorization";
import type { PayrollObligation, TreasuryBalance } from "@/stores/treasury";

const BALANCE: TreasuryBalance = {
  assetCode: "USDC",
  available: 45_000,
  reserved: 15_000,
  projected: 19_500,
};

const OBLIGATION: PayrollObligation = {
  id: "obl_1",
  name: "April Payroll",
  amount: 10_000,
  assetCode: "USDC",
  scheduledDate: "2025-04-30T00:00:00Z",
  lockedAt: "2025-04-15T10:00:00Z",
};

describe("canReleaseTreasuryReserve", () => {
  it("allows only the admin role", () => {
    expect(canReleaseTreasuryReserve("admin")).toBe(true);
    expect(canReleaseTreasuryReserve("operator")).toBe(false);
    expect(canReleaseTreasuryReserve("auditor")).toBe(false);
    expect(canReleaseTreasuryReserve(null)).toBe(false);
    expect(canReleaseTreasuryReserve(undefined)).toBe(false);
    expect(canReleaseTreasuryReserve("")).toBe(false);
  });
});

describe("evaluateReserveReleaseAuthorization", () => {
  describe("success feedback", () => {
    it("authorizes an admin release within reserved and obligation bounds", () => {
      const result = evaluateReserveReleaseAuthorization({
        role: "admin",
        balance: BALANCE,
        releaseAmount: 5_000,
        obligation: OBLIGATION,
      });

      expect(result.decision).toBe("authorized");
      expect(result.authorized).toBe(true);
      expect(result.tone).toBe("success");
      expect(result.title).toMatch(/authorized/i);
      expect(result.validation?.riskLevel).toBe("safe");
    });

    it("authorizes a release exactly equal to the reserved balance", () => {
      const result = evaluateReserveReleaseAuthorization({
        role: "admin",
        balance: BALANCE,
        releaseAmount: BALANCE.reserved,
      });

      expect(result.authorized).toBe(true);
      expect(result.decision).toBe("authorized");
    });
  });

  describe("role denial feedback", () => {
    it.each(["operator", "auditor", "viewer", "", null, undefined])(
      "denies role %s before amount validation runs",
      (role) => {
        const result = evaluateReserveReleaseAuthorization({
          role: role as never,
          balance: BALANCE,
          releaseAmount: 5_000,
          obligation: OBLIGATION,
        });

        expect(result.decision).toBe("denied_role");
        expect(result.authorized).toBe(false);
        expect(result.tone).toBe("danger");
        expect(result.title).toMatch(/not authorized/i);
        expect(result.message).toMatch(/admin/i);
        // Role denial happens before validation, so no validation detail leaks.
        expect(result.validation).toBeNull();
      },
    );

    it("includes the denied role label in the message when known", () => {
      const result = evaluateReserveReleaseAuthorization({
        role: "auditor",
        balance: BALANCE,
        releaseAmount: 1,
      });

      expect(result.message).toContain("auditor");
      expect(result.role).toBe("auditor");
    });

    it("non-admin denial wins even when the amount would also be blocked", () => {
      const result = evaluateReserveReleaseAuthorization({
        role: "operator",
        balance: BALANCE,
        releaseAmount: 999_999,
      });

      expect(result.decision).toBe("denied_role");
      expect(result.validation).toBeNull();
    });
  });

  describe("validation denial feedback", () => {
    it("denies an admin release exceeding the reserved balance", () => {
      const result = evaluateReserveReleaseAuthorization({
        role: "admin",
        balance: BALANCE,
        releaseAmount: 20_000,
      });

      expect(result.decision).toBe("denied_validation");
      expect(result.authorized).toBe(false);
      expect(result.tone).toBe("danger");
      expect(result.title).toMatch(/blocked/i);
      expect(result.message).toMatch(/exceeds the total reserved balance/i);
      expect(result.validation?.details.violatesReserved).toBe(true);
    });

    it("denies non-positive release amounts", () => {
      for (const amount of [0, -50]) {
        const result = evaluateReserveReleaseAuthorization({
          role: "admin",
          balance: BALANCE,
          releaseAmount: amount,
        });
        expect(result.decision).toBe("denied_validation");
        expect(result.message).toMatch(/greater than zero/i);
      }
    });

    it("denies non-finite release amounts", () => {
      for (const amount of [Number.NaN, Number.POSITIVE_INFINITY]) {
        const result = evaluateReserveReleaseAuthorization({
          role: "admin",
          balance: BALANCE,
          releaseAmount: amount,
        });
        expect(result.decision).toBe("denied_validation");
        expect(result.message).toMatch(/finite/i);
      }
    });

    it("denies releases exceeding the locked obligation amount", () => {
      const result = evaluateReserveReleaseAuthorization({
        role: "admin",
        balance: BALANCE,
        releaseAmount: 12_000,
        obligation: OBLIGATION,
      });

      expect(result.decision).toBe("denied_validation");
      expect(result.validation?.details.violatesObligation).toBe(true);
    });

    it("denies cross-asset obligation releases", () => {
      const result = evaluateReserveReleaseAuthorization({
        role: "admin",
        balance: BALANCE,
        releaseAmount: 1_000,
        obligation: { ...OBLIGATION, assetCode: "XLM" },
      });

      expect(result.decision).toBe("denied_validation");
      expect(result.validation?.details.violatesAsset).toBe(true);
    });
  });

  describe("feedback shape and privacy", () => {
    it("always returns a complete feedback object", () => {
      const results = [
        evaluateReserveReleaseAuthorization({ role: "admin", balance: BALANCE, releaseAmount: 1 }),
        evaluateReserveReleaseAuthorization({ role: "operator", balance: BALANCE, releaseAmount: 1 }),
        evaluateReserveReleaseAuthorization({ role: "admin", balance: BALANCE, releaseAmount: -1 }),
      ];

      for (const result of results) {
        expect(result).toMatchObject({
          decision: expect.any(String),
          authorized: expect.any(Boolean),
          tone: expect.any(String),
          title: expect.any(String),
          message: expect.any(String),
        });
        expect(result.message.length).toBeGreaterThan(0);
      }
    });

    it("feedback never contains employee or recipient identifiers", () => {
      const result = evaluateReserveReleaseAuthorization({
        role: "admin",
        balance: BALANCE,
        releaseAmount: 5_000,
        obligation: { ...OBLIGATION, name: "April Payroll" },
      });

      const serialized = JSON.stringify({
        title: result.title,
        message: result.message,
        decision: result.decision,
      });
      // Obligation name is payroll metadata; feedback must not echo it.
      expect(serialized).not.toContain("April Payroll");
      expect(serialized).not.toMatch(/employee|recipient|salary/i);
    });
  });
});
