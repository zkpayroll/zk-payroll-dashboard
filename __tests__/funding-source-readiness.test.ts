import { describe, expect, it } from "vitest";
import {
  computeFundingSourceReadiness,
  validateFundingSourceInputs,
  type FundingSourceReadinessInputs,
} from "@/lib/treasury/fundingSourceReadiness";

const baseInputs: FundingSourceReadinessInputs = {
  treasuryBalance: 100_000,
  projectedPayroll: 50_000,
  walletBalance: 50,
  pendingFundingAmount: null,
  treasuryAddress: "GTREASURYADDRESS1234567890",
  isWalletConnected: true,
  walletPublicKey: "GWALLETADDRESS1234567890",
  companyAdmin: "GWALLETADDRESS1234567890",
  expectedNetwork: "TESTNET",
  currentNetwork: "TESTNET",
  bufferReserve: 25_000,
};

describe("computeFundingSourceReadiness", () => {
  it("returns ready when all sources are healthy", () => {
    const result = computeFundingSourceReadiness(baseInputs);

    expect(result.overall).toBe("ready");
    expect(result.canProceed).toBe(true);
    expect(result.shortfall).toBe(0);
    expect(result.totalAvailable).toBe(100_000);
    expect(result.totalRequired).toBe(50_000);
    expect(result.inputErrors).toEqual([]);
    expect(result.sources).toHaveLength(3);
    expect(result.sources[0].status).toBe("ready");
    expect(result.sources[1].status).toBe("ready");
  });

  it("returns blocked when treasury balance is insufficient", () => {
    const result = computeFundingSourceReadiness({
      ...baseInputs,
      treasuryBalance: 30_000,
    });

    expect(result.overall).toBe("blocked");
    expect(result.canProceed).toBe(false);
    expect(result.shortfall).toBe(20_000);
    expect(result.sources[0].status).toBe("blocked");
    expect(result.sources[0].message).toMatch(/below the projected payroll/i);
  });

  it("returns blocked when no treasury address is configured", () => {
    const result = computeFundingSourceReadiness({
      ...baseInputs,
      treasuryAddress: null,
    });

    expect(result.overall).toBe("blocked");
    expect(result.canProceed).toBe(false);
    expect(result.sources[0].status).toBe("blocked");
    expect(result.sources[0].message).toMatch(/no treasury address/i);
  });

  it("returns warning when treasury is below safety buffer", () => {
    const result = computeFundingSourceReadiness({
      ...baseInputs,
      treasuryBalance: 70_000,
    });

    expect(result.overall).toBe("warning");
    expect(result.canProceed).toBe(true);
    expect(result.sources[0].status).toBe("warning");
    expect(result.sources[0].message).toMatch(/safety buffer/i);
  });

  it("returns blocked when wallet is not connected", () => {
    const result = computeFundingSourceReadiness({
      ...baseInputs,
      isWalletConnected: false,
    });

    expect(result.overall).toBe("blocked");
    expect(result.canProceed).toBe(false);
    expect(result.sources[1].status).toBe("blocked");
    expect(result.sources[1].message).toMatch(/no wallet is connected/i);
  });

  it("returns blocked when wallet is on the wrong network", () => {
    const result = computeFundingSourceReadiness({
      ...baseInputs,
      currentNetwork: "PUBLIC",
    });

    expect(result.overall).toBe("blocked");
    expect(result.canProceed).toBe(false);
    expect(result.sources[1].status).toBe("blocked");
    expect(result.sources[1].message).toMatch(/switch networks/i);
  });

  it("returns blocked when wallet does not match admin", () => {
    const result = computeFundingSourceReadiness({
      ...baseInputs,
      walletPublicKey: "GOTHERWALLETADDRESS1234567890",
    });

    expect(result.overall).toBe("blocked");
    expect(result.canProceed).toBe(false);
    expect(result.sources[1].status).toBe("blocked");
    expect(result.sources[1].message).toMatch(/does not match/i);
  });

  it("returns warning when wallet has low XLM balance", () => {
    const result = computeFundingSourceReadiness({
      ...baseInputs,
      walletBalance: 0.5,
    });

    expect(result.sources[1].status).toBe("warning");
    expect(result.sources[1].message).toMatch(/low XLM balance/i);
  });

  it("returns warning for pending funding transactions", () => {
    const result = computeFundingSourceReadiness({
      ...baseInputs,
      pendingFundingAmount: 10_000,
    });

    expect(result.sources[2].status).toBe("warning");
    expect(result.sources[2].message).toMatch(/pending funding/i);
  });

  it("returns unknown for pending funding when none exists", () => {
    const result = computeFundingSourceReadiness({
      ...baseInputs,
      pendingFundingAmount: null,
    });

    expect(result.sources[2].status).toBe("unknown");
  });

  it("returns blocked when multiple sources are blocked", () => {
    const result = computeFundingSourceReadiness({
      ...baseInputs,
      treasuryBalance: 10_000,
      isWalletConnected: false,
    });

    expect(result.overall).toBe("blocked");
    expect(result.canProceed).toBe(false);
    expect(result.sources[0].status).toBe("blocked");
    expect(result.sources[1].status).toBe("blocked");
  });

  it("calculates shortfall from treasury balance only", () => {
    const result = computeFundingSourceReadiness({
      ...baseInputs,
      treasuryBalance: 30_000,
      walletBalance: 5_000,
    });

    expect(result.shortfall).toBe(20_000);
    expect(result.totalAvailable).toBe(30_000);
    expect(result.totalRequired).toBe(50_000);
  });

  it("handles zero projected payroll", () => {
    const result = computeFundingSourceReadiness({
      ...baseInputs,
      projectedPayroll: 0,
    });

    expect(result.overall).toBe("ready");
    expect(result.canProceed).toBe(true);
    expect(result.shortfall).toBe(0);
  });

  // Issue #1048: wallet XLM and unconfirmed pending funding are not payroll coverage.
  it("does not count wallet XLM or pending funding toward available funds", () => {
    const result = computeFundingSourceReadiness({
      ...baseInputs,
      walletBalance: 9_000,
      pendingFundingAmount: 10_000,
    });

    expect(result.totalAvailable).toBe(100_000);
    expect(result.sources[1].available).toBe(9_000);
    expect(result.sources[2].available).toBe(10_000);
  });

  it("does not let pending funding close a treasury shortfall", () => {
    const result = computeFundingSourceReadiness({
      ...baseInputs,
      treasuryBalance: 30_000,
      pendingFundingAmount: 50_000,
    });

    expect(result.shortfall).toBe(20_000);
    expect(result.canProceed).toBe(false);
  });

  // Issue #1050: boundary coverage.
  it("treats a treasury remainder exactly equal to the buffer as ready", () => {
    const result = computeFundingSourceReadiness({
      ...baseInputs,
      treasuryBalance: 75_000,
    });

    expect(result.sources[0].status).toBe("ready");
    expect(result.overall).toBe("ready");
  });

  it("warns when the treasury exactly covers payroll with no remainder", () => {
    const result = computeFundingSourceReadiness({
      ...baseInputs,
      treasuryBalance: 50_000,
    });

    expect(result.sources[0].status).toBe("warning");
    expect(result.canProceed).toBe(true);
    expect(result.shortfall).toBe(0);
  });

  it("treats a zero buffer as ready when the remainder is zero", () => {
    const result = computeFundingSourceReadiness({
      ...baseInputs,
      treasuryBalance: 50_000,
      bufferReserve: 0,
    });

    expect(result.sources[0].status).toBe("ready");
  });

  it("uses the default buffer when bufferReserve is omitted", () => {
    const { bufferReserve: _omitted, ...withoutBuffer } = baseInputs;
    const result = computeFundingSourceReadiness({
      ...withoutBuffer,
      treasuryBalance: 70_000,
    });

    expect(result.sources[0].status).toBe("warning");
  });

  it("treats wallet balance of exactly 1 XLM as ready", () => {
    const result = computeFundingSourceReadiness({ ...baseInputs, walletBalance: 1 });

    expect(result.sources[1].status).toBe("ready");
  });

  it("treats a missing wallet balance as a low balance warning", () => {
    const result = computeFundingSourceReadiness({ ...baseInputs, walletBalance: null });

    expect(result.sources[1].status).toBe("warning");
  });

  // Issue #1049: validation.
  it("blocks with input errors and no sources for a non-finite treasury balance", () => {
    const result = computeFundingSourceReadiness({
      ...baseInputs,
      treasuryBalance: Number.NaN,
    });

    expect(result.overall).toBe("blocked");
    expect(result.canProceed).toBe(false);
    expect(result.sources).toEqual([]);
    expect(result.inputErrors).toEqual([
      "treasuryBalance must be a finite, non-negative number.",
    ]);
  });

  it("names fields but never the offending values in input errors", () => {
    const result = computeFundingSourceReadiness({
      ...baseInputs,
      treasuryBalance: -123_456.789,
      projectedPayroll: -987_654.321,
    });

    expect(result.inputErrors).toHaveLength(2);
    for (const message of result.inputErrors) {
      expect(message).not.toMatch(/123|987|456|654/);
    }
  });

  it("rejects negative and infinite optional amounts", () => {
    expect(
      validateFundingSourceInputs({ ...baseInputs, bufferReserve: -1 }),
    ).toEqual(["bufferReserve must be a finite, non-negative number."]);
    expect(
      validateFundingSourceInputs({ ...baseInputs, walletBalance: Number.POSITIVE_INFINITY }),
    ).toEqual(["walletBalance must be a finite, non-negative number."]);
    expect(
      validateFundingSourceInputs({ ...baseInputs, pendingFundingAmount: -5 }),
    ).toEqual(["pendingFundingAmount must be a finite, non-negative number."]);
  });

  it("accepts zero amounts and missing optional amounts as valid", () => {
    expect(
      validateFundingSourceInputs({
        ...baseInputs,
        treasuryBalance: 0,
        projectedPayroll: 0,
        walletBalance: null,
        pendingFundingAmount: undefined,
      }),
    ).toEqual([]);
  });
});
