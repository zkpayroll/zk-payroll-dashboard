import { describe, expect, it } from "vitest";
import { validatePayoutMethodConfirmation } from "@/src/payroll/payoutMethodConfirmation";

const wallet = "G" + "A".repeat(55);
const otherWallet = "G" + "B".repeat(55);

describe("validatePayoutMethodConfirmation", () => {
  it("requires explicit confirmation for a new valid destination", () => {
    expect(validatePayoutMethodConfirmation({ employeeId: "emp-1", proposedWallet: wallet, confirmed: true })).toEqual({ isValid: true, error: null });
  });

  it("rejects an unchanged destination", () => {
    const result = validatePayoutMethodConfirmation({ employeeId: "emp-1", currentWallet: wallet, proposedWallet: wallet, confirmed: true });
    expect(result.isValid).toBe(false);
    expect(result.error).toContain("different");
  });

  it("rejects an unconfirmed destination change", () => {
    const result = validatePayoutMethodConfirmation({ employeeId: "emp-1", proposedWallet: wallet, confirmed: false });
    expect(result.isValid).toBe(false);
    expect(result.error).toContain("Confirm");
  });

  describe("employee identification", () => {
    it("rejects a missing employee id", () => {
      const result = validatePayoutMethodConfirmation({ employeeId: "", proposedWallet: wallet, confirmed: true });
      expect(result.isValid).toBe(false);
      expect(result.error).toMatch(/employee is required/i);
    });

    it("rejects a whitespace-only employee id", () => {
      const result = validatePayoutMethodConfirmation({ employeeId: "   ", proposedWallet: wallet, confirmed: true });
      expect(result.isValid).toBe(false);
      expect(result.error).toMatch(/employee is required/i);
    });
  });

  describe("destination address validation", () => {
    it("rejects an empty proposed wallet", () => {
      const result = validatePayoutMethodConfirmation({ employeeId: "emp-1", proposedWallet: "", confirmed: true });
      expect(result.isValid).toBe(false);
      expect(result.error).toMatch(/required/i);
    });

    it("rejects an address that does not start with G", () => {
      const result = validatePayoutMethodConfirmation({ employeeId: "emp-1", proposedWallet: "S" + "A".repeat(55), confirmed: true });
      expect(result.isValid).toBe(false);
      expect(result.error).toMatch(/must start with G/i);
    });

    it("rejects an address that is too short", () => {
      const result = validatePayoutMethodConfirmation({ employeeId: "emp-1", proposedWallet: "G" + "A".repeat(10), confirmed: true });
      expect(result.isValid).toBe(false);
      expect(result.error).toMatch(/invalid destination address/i);
    });

    it("rejects an address with invalid characters", () => {
      const result = validatePayoutMethodConfirmation({ employeeId: "emp-1", proposedWallet: "G" + "A".repeat(20) + "!" + "B".repeat(30), confirmed: true });
      expect(result.isValid).toBe(false);
      expect(result.error).toMatch(/invalid destination address/i);
    });

    it("accepts surrounding whitespace around a valid address", () => {
      const result = validatePayoutMethodConfirmation({ employeeId: "emp-1", proposedWallet: `  ${wallet}  `, confirmed: true });
      expect(result.isValid).toBe(true);
      expect(result.error).toBeNull();
    });
  });

  describe("change detection", () => {
    it("accepts a different valid destination", () => {
      const result = validatePayoutMethodConfirmation({ employeeId: "emp-1", currentWallet: wallet, proposedWallet: otherWallet, confirmed: true });
      expect(result.isValid).toBe(true);
      expect(result.error).toBeNull();
    });

    it("treats an absent current wallet as a new destination", () => {
      const result = validatePayoutMethodConfirmation({ employeeId: "emp-1", currentWallet: undefined, proposedWallet: wallet, confirmed: true });
      expect(result.isValid).toBe(true);
    });

    it("treats a blank current wallet as a new destination", () => {
      const result = validatePayoutMethodConfirmation({ employeeId: "emp-1", currentWallet: "   ", proposedWallet: wallet, confirmed: true });
      expect(result.isValid).toBe(true);
    });

    it("rejects the same destination even with surrounding whitespace", () => {
      const result = validatePayoutMethodConfirmation({ employeeId: "emp-1", currentWallet: ` ${wallet} `, proposedWallet: wallet, confirmed: true });
      expect(result.isValid).toBe(false);
      expect(result.error).toContain("different");
    });
  });

  describe("privacy", () => {
    it("error messages never echo the wallet address", () => {
      const invalid = validatePayoutMethodConfirmation({ employeeId: "emp-1", proposedWallet: "not-a-wallet", confirmed: true });
      const unconfirmed = validatePayoutMethodConfirmation({ employeeId: "emp-1", proposedWallet: wallet, confirmed: false });

      for (const result of [invalid, unconfirmed]) {
        expect(result.error).not.toContain(wallet);
        expect(result.error).not.toContain("not-a-wallet");
      }
    });
  });
});
