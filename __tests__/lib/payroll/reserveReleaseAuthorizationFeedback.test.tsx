import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ReserveReleaseAuthorizationPanel } from "@/components/payroll/ReserveReleaseAuthorizationPanel";
import {
  canReleaseTreasuryReserve,
  computeReserveReleaseAuthorizationSummary,
  validateReserveReleaseAuthorization,
  type ReserveReleaseAuthorizationInput,
} from "@/lib/payroll/reserveReleaseAuthorizationFeedback";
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

const validInput: ReserveReleaseAuthorizationInput = {
  role: "admin",
  balance: BALANCE,
  releaseAmount: 5_000,
  obligation: OBLIGATION,
};

describe("reserveReleaseAuthorizationFeedback (#1215, #1216)", () => {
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

  describe("validateReserveReleaseAuthorization — success", () => {
    it("authorizes an admin release within reserved and obligation bounds", () => {
      const result = validateReserveReleaseAuthorization(validInput);
      expect(result.isValid).toBe(true);
      expect(result.decision).toBe("authorized");
      expect(result.errors).toEqual([]);
      expect(result.validation?.riskLevel).toBe("safe");
    });

    it("authorizes a release exactly equal to the reserved balance", () => {
      const result = validateReserveReleaseAuthorization({
        role: "admin",
        balance: BALANCE,
        releaseAmount: BALANCE.reserved,
      });
      expect(result.isValid).toBe(true);
    });
  });

  describe("validateReserveReleaseAuthorization — failures", () => {
    it("rejects missing or malformed input", () => {
      const missing = validateReserveReleaseAuthorization({});
      expect(missing.isValid).toBe(false);
      expect(missing.decision).toBe("invalid_input");
      expect(missing.errors.length).toBeGreaterThan(0);
    });

    it("rejects a missing treasury balance", () => {
      const result = validateReserveReleaseAuthorization({
        role: "admin",
        releaseAmount: 100,
      });
      expect(result.decision).toBe("invalid_input");
      expect(result.errors[0]).toMatch(/balance is required/i);
    });

    it("rejects a non-numeric release amount", () => {
      const result = validateReserveReleaseAuthorization({
        role: "admin",
        balance: BALANCE,
        releaseAmount: "lots" as never,
      });
      expect(result.decision).toBe("invalid_input");
      expect(result.errors[0]).toMatch(/must be a number/i);
    });

    it.each(["operator", "auditor", "viewer", "", null, undefined])(
      "denies role %s before amount validation runs",
      (role) => {
        const result = validateReserveReleaseAuthorization({
          ...validInput,
          role: role as never,
        });
        expect(result.isValid).toBe(false);
        expect(result.decision).toBe("denied_role");
        expect(result.errors[0]).toMatch(/admin/i);
        // Role denial happens before validation, so no validation detail leaks.
        expect(result.validation).toBeNull();
      },
    );

    it("denies non-admin actors even when the amount is also invalid", () => {
      const result = validateReserveReleaseAuthorization({
        role: "operator",
        balance: BALANCE,
        releaseAmount: 999_999,
      });
      expect(result.decision).toBe("denied_role");
      expect(result.validation).toBeNull();
    });

    it("denies admin releases exceeding the reserved balance", () => {
      const result = validateReserveReleaseAuthorization({
        ...validInput,
        releaseAmount: 20_000,
      });
      expect(result.decision).toBe("denied_validation");
      expect(result.errors[0]).toMatch(/exceeds the total reserved balance/i);
      expect(result.validation?.details.violatesReserved).toBe(true);
    });

    it("denies non-positive and non-finite amounts", () => {
      for (const amount of [0, -50, Number.NaN, Number.POSITIVE_INFINITY]) {
        const result = validateReserveReleaseAuthorization({
          ...validInput,
          releaseAmount: amount,
        });
        expect(result.decision).toBe("denied_validation");
        expect(result.isValid).toBe(false);
      }
    });

    it("denies releases exceeding the locked obligation amount", () => {
      const result = validateReserveReleaseAuthorization({
        ...validInput,
        releaseAmount: 12_000,
      });
      expect(result.decision).toBe("denied_validation");
      expect(result.validation?.details.violatesObligation).toBe(true);
    });

    it("denies cross-asset obligation releases", () => {
      const result = validateReserveReleaseAuthorization({
        ...validInput,
        obligation: { ...OBLIGATION, assetCode: "XLM" },
      });
      expect(result.decision).toBe("denied_validation");
      expect(result.validation?.details.violatesAsset).toBe(true);
    });
  });

  describe("computeReserveReleaseAuthorizationSummary", () => {
    it("summarizes an authorized release with positive tone", () => {
      const summary = computeReserveReleaseAuthorizationSummary(validInput);
      expect(summary.status).toBe("authorized");
      expect(summary.decision).toBe("authorized");
      expect(summary.tone).toBe("positive");
      expect(summary.displayLabel).toMatch(/authorized/i);
      expect(summary.authorized).toBe(true);
      expect(summary.guidance).toMatch(/USDC/);
    });

    it("summarizes role denial with critical tone", () => {
      const summary = computeReserveReleaseAuthorizationSummary({
        ...validInput,
        role: "auditor",
      });
      expect(summary.status).toBe("role_denied");
      expect(summary.tone).toBe("critical");
      expect(summary.authorized).toBe(false);
      expect(summary.guidance).toMatch(/admin/i);
    });

    it("summarizes validation blocks with warning tone", () => {
      const summary = computeReserveReleaseAuthorizationSummary({
        ...validInput,
        releaseAmount: 20_000,
      });
      expect(summary.status).toBe("validation_blocked");
      expect(summary.tone).toBe("warning");
      expect(summary.authorized).toBe(false);
      expect(summary.guidance).toMatch(/exceeds the total reserved balance/i);
    });

    it("summarizes malformed input without throwing", () => {
      const summary = computeReserveReleaseAuthorizationSummary({
        role: "admin",
      });
      expect(summary.status).toBe("invalid_input");
      expect(summary.tone).toBe("critical");
      expect(summary.authorized).toBe(false);
    });
  });

  describe("ReserveReleaseAuthorizationPanel", () => {
    it("renders authorized feedback", () => {
      render(<ReserveReleaseAuthorizationPanel input={validInput} />);
      expect(screen.getByText("Release Authorized")).toBeInTheDocument();
      expect(screen.getByTestId("reserve-release-authorization-panel")).toHaveAttribute(
        "data-status",
        "authorized",
      );
    });

    it("renders role-denied feedback for non-admin roles", () => {
      render(
        <ReserveReleaseAuthorizationPanel input={{ ...validInput, role: "operator" }} />,
      );
      expect(screen.getByText("Release Not Authorized")).toBeInTheDocument();
      expect(screen.getByTestId("reserve-release-authorization-panel")).toHaveAttribute(
        "data-status",
        "role_denied",
      );
    });

    it("renders validation-blocked feedback", () => {
      render(
        <ReserveReleaseAuthorizationPanel
          input={{ ...validInput, releaseAmount: 20_000 }}
        />,
      );
      expect(screen.getByText("Release Blocked")).toBeInTheDocument();
      expect(screen.getByTestId("reserve-release-authorization-panel")).toHaveAttribute(
        "data-status",
        "validation_blocked",
      );
    });

    it("renders invalid-input feedback for missing balance", () => {
      render(
        <ReserveReleaseAuthorizationPanel input={{ role: "admin", releaseAmount: 10 }} />,
      );
      expect(screen.getByText("Invalid Release Request")).toBeInTheDocument();
    });
  });

  describe("privacy", () => {
    it("feedback never contains employee or recipient identifiers", () => {
      const results = [
        validateReserveReleaseAuthorization(validInput),
        validateReserveReleaseAuthorization({ ...validInput, role: "operator" }),
        validateReserveReleaseAuthorization({ ...validInput, releaseAmount: -1 }),
        validateReserveReleaseAuthorization({}),
      ];

      for (const result of results) {
        const serialized = JSON.stringify(result.errors);
        expect(serialized).not.toContain("April Payroll");
        expect(serialized).not.toMatch(/employee|recipient|salary/i);
      }
    });
  });
});
