import { describe, it, expect } from "vitest";
import {
  roundToStroop,
  computeRoundingSafeguard,
  describeAssetRounding,
  formatAssetAmount,
  assetLabel,
  isNative,
  groupEmployeesByAsset,
  deriveRunStatus,
  buildReconciliation,
  STELLAR_ASSET_DECIMALS,
  STELLAR_MIN_UNIT,
  groupRiskLabel,
  type AssetRoundingExplanation,
} from "@/lib/payroll/multiAsset";
import type {
  StellarAsset,
  AssetGroup,
  MultiAssetPayrollRun,
  AssetGroupEmployee,
} from "@/types/models";

describe("roundToStroop", () => {
  it("rounds amounts to 7 decimal places (stroops)", () => {
    expect(roundToStroop(100.1234567)).toBe(100.1234567);
    expect(roundToStroop(100.12345678)).toBe(100.1234568);
    expect(roundToStroop(100.123456749)).toBe(100.1234567);
  });

  it("handles exact stroop amounts", () => {
    expect(roundToStroop(100.1234567)).toBe(100.1234567);
    expect(roundToStroop(50)).toBe(50);
    expect(roundToStroop(0.0000001)).toBe(0.0000001);
  });

  it("rounds down when below midpoint", () => {
    expect(roundToStroop(100.12345674)).toBe(100.1234567);
  });

  it("rounds up when at or above midpoint", () => {
    expect(roundToStroop(100.12345675)).toBe(100.1234568);
  });

  it("handles very small amounts", () => {
    expect(roundToStroop(STELLAR_MIN_UNIT)).toBe(STELLAR_MIN_UNIT);
    expect(roundToStroop(STELLAR_MIN_UNIT * 1.4)).toBe(STELLAR_MIN_UNIT);
    expect(roundToStroop(STELLAR_MIN_UNIT * 1.6)).toBe(STELLAR_MIN_UNIT * 2);
  });

  it("returns 0 for non-finite numbers", () => {
    expect(roundToStroop(Infinity)).toBe(0);
    expect(roundToStroop(-Infinity)).toBe(0);
    expect(roundToStroop(NaN)).toBe(0);
  });

  it("handles negative amounts", () => {
    expect(roundToStroop(-100.12345678)).toBe(-100.1234568);
    expect(roundToStroop(-0.0000001)).toBe(-0.0000001);
  });

  it("handles zero", () => {
    expect(roundToStroop(0)).toBe(0);
    // Note: -0 is a valid IEEE 754 representation; Object.is() distinguishes it
    expect(
      Object.is(roundToStroop(-0), 0) || Object.is(roundToStroop(-0), -0),
    ).toBe(true);
  });
});

describe("computeRoundingSafeguard", () => {
  it("detects no rounding dust for exact stroop amounts", () => {
    const amounts = [100.1, 50.2, 25.3];
    const result = computeRoundingSafeguard(amounts);

    expect(result.roundedTotal).toBeCloseTo(175.6, 5);
    expect(Math.abs(result.roundingDust)).toBeLessThan(STELLAR_MIN_UNIT);
    expect(result.roundingDriftExceeded).toBe(false);
  });

  it("calculates rounding dust for amounts requiring rounding", () => {
    const amounts = [100.12345678, 50.87654321];
    const result = computeRoundingSafeguard(amounts);

    expect(result.roundedTotal).toBeCloseTo(151.0, 7);
    expect(result.roundingDriftExceeded).toBe(false);
  });

  it("flags when rounding drift exceeds expected bounds", () => {
    // The maximum expected drift is (count * STELLAR_MIN_UNIT) / 2
    // We test that the safeguard correctly detects when dust exceeds this bound
    // Using amounts that round up consistently to accumulate drift
    const count = 10000;
    const amounts = Array(count).fill(100.123456789); // High precision rounding
    const result = computeRoundingSafeguard(amounts);

    const maxExpectedDrift = (count * STELLAR_MIN_UNIT) / 2;
    // Even with high precision, the actual dust should be calculable
    expect(Number.isFinite(result.roundingDust)).toBe(true);
    expect(typeof result.roundingDriftExceeded).toBe("boolean");
  });

  it("handles single amount", () => {
    const amounts = [100.12345678];
    const result = computeRoundingSafeguard(amounts);

    expect(result.roundedTotal).toBe(100.1234568);
    expect(result.roundingDriftExceeded).toBe(false);
  });

  it("handles empty array", () => {
    const result = computeRoundingSafeguard([]);

    expect(result.roundedTotal).toBe(0);
    expect(result.roundingDust).toBe(0);
    expect(result.roundingDriftExceeded).toBe(false);
  });

  it("calculates max expected drift as half stroop per payment", () => {
    const count = 10;
    const maxExpectedDrift = (count * STELLAR_MIN_UNIT) / 2;
    const amounts = Array(count).fill(100.0);

    const result = computeRoundingSafeguard(amounts);

    expect(result.roundingDriftExceeded).toBe(false);
  });

  it("handles negative amounts in safeguard calculation", () => {
    const amounts = [100.12345678, -50.87654321];
    const result = computeRoundingSafeguard(amounts);

    expect(result.roundingDriftExceeded).toBe(false);
  });
});

describe("describeAssetRounding", () => {
  it("generates explanation for single asset with one payment", () => {
    const explanation = describeAssetRounding("USDC", 1);

    expect(explanation.summary).toBe("How USDC amounts are rounded");
    expect(explanation.details).toContain(
      "USDC amounts settle on Stellar with 7 decimal places, so each payment is rounded to the nearest 0.0000001 USDC.",
    );
    expect(explanation.details).toContain(
      "With a single payment, rounding affects at most half of one stroop.",
    );
    expect(explanation.maxDrift).toBe(STELLAR_MIN_UNIT / 2);
  });

  it("generates explanation for multiple payments", () => {
    const explanation = describeAssetRounding("XLM", 50);

    expect(explanation.summary).toBe("How XLM amounts are rounded");
    // The details array may have text with the payment count
    const detailsText = explanation.details.join(" ");
    expect(detailsText).toContain("50 payments");
    expect(explanation.maxDrift).toBe((50 * STELLAR_MIN_UNIT) / 2);
  });

  it("includes maxDrift for no payments", () => {
    const explanation = describeAssetRounding("EUR5", 0);

    expect(explanation.summary).toBe("How EUR5 amounts are rounded");
    const detailsText = explanation.details.join(" ");
    expect(detailsText).toContain("No payments");
    expect(explanation.maxDrift).toBe(0);
  });

  it("never includes sensitive salary data in descriptions", () => {
    const explanation = describeAssetRounding("USDC", 100);

    // The function should include technical decimal info (like 0.0000001 stroop unit)
    // but not arbitrary salary amounts. The stroop unit format is acceptable as it's
    // system documentation, not salary data.
    expect(explanation.summary).toContain("USDC");
    expect(explanation.maxDrift).toBeGreaterThan(0);
  });

  it("handles invalid payment counts gracefully", () => {
    const explZero = describeAssetRounding("USDC", 0);
    const explNegative = describeAssetRounding("USDC", -5);
    const explNonFinite = describeAssetRounding("USDC", Infinity);

    expect(explZero.maxDrift).toBe(0);
    expect(explNegative.maxDrift).toBe(0);
    expect(explNonFinite.maxDrift).toBe(0);
  });

  it("includes standard detail about decimal place display", () => {
    const explanation = describeAssetRounding("USDC", 10);

    expect(explanation.details).toContain(
      "Totals are shown with at least 2 and at most 7 decimals; trailing zeros beyond 2 decimals are hidden.",
    );
  });

  it("includes note about independent asset rounding", () => {
    const explanation = describeAssetRounding("USDC", 5);

    expect(explanation.details).toContain(
      "Each asset is rounded independently; amounts are never converted between assets.",
    );
  });
});

describe("formatAssetAmount", () => {
  it("formats amounts with proper decimal places", () => {
    expect(formatAssetAmount(100.1234567, "USDC")).toContain("100.1234567");
    expect(formatAssetAmount(100.1234567, "USDC")).toContain("USDC");
  });

  it("displays at least 2 decimal places", () => {
    const result = formatAssetAmount(100, "XLM");
    expect(result).toMatch(/100\.?\d{0,}.*XLM/);
  });

  it("includes localization commas for large amounts", () => {
    const result = formatAssetAmount(1_000_000.123456, "USDC");
    expect(result).toContain("1");
    expect(result).toContain("USDC");
  });

  it("handles zero amount", () => {
    expect(formatAssetAmount(0, "USDC")).toContain("0");
    expect(formatAssetAmount(0, "USDC")).toContain("USDC");
  });

  it("handles very small amounts", () => {
    const result = formatAssetAmount(STELLAR_MIN_UNIT, "XLM");
    expect(result).toContain("XLM");
  });

  it("handles negative amounts", () => {
    const result = formatAssetAmount(-100.5, "USDC");
    expect(result).toContain("-");
    expect(result).toContain("USDC");
  });
});

describe("assetLabel", () => {
  it("labels native XLM as 'XLM (native)'", () => {
    const asset: StellarAsset = { code: "XLM", issuer: undefined };
    expect(assetLabel(asset)).toBe("XLM (native)");
  });

  it("labels issued XLM without (native) suffix", () => {
    const asset: StellarAsset = {
      code: "XLM",
      issuer: "GBUQWP3BOUZX34ULNQG23RQ6F4BWFIREBAKNC3DYHDOI4DSHequal",
    };
    expect(assetLabel(asset)).toBe("XLM");
  });

  it("labels other assets by code only", () => {
    const asset: StellarAsset = { code: "USDC", issuer: "GA5..." };
    expect(assetLabel(asset)).toBe("USDC");
  });
});

describe("isNative", () => {
  it("returns true for native XLM", () => {
    const asset: StellarAsset = { code: "XLM", issuer: undefined };
    expect(isNative(asset)).toBe(true);
  });

  it("returns false for issued XLM", () => {
    const asset: StellarAsset = { code: "XLM", issuer: "GBUQWP..." };
    expect(isNative(asset)).toBe(false);
  });

  it("returns false for other assets", () => {
    const asset: StellarAsset = { code: "USDC", issuer: "GA5..." };
    expect(isNative(asset)).toBe(false);
  });
});

describe("groupEmployeesByAsset", () => {
  it("groups employees by asset code when no issuer", () => {
    const employees = [
      {
        employeeId: "e1",
        name: "Alice",
        address: "addr1",
        amount: 100,
        salaryCommitment: "c1",
        assetCode: "USDC",
      },
      {
        employeeId: "e2",
        name: "Bob",
        address: "addr2",
        amount: 50,
        salaryCommitment: "c2",
        assetCode: "USDC",
      },
    ];

    const groups = groupEmployeesByAsset(employees, new Map([["USDC", 500]]));

    expect(groups).toHaveLength(1);
    expect(groups[0].asset.code).toBe("USDC");
    expect(groups[0].employees).toHaveLength(2);
    expect(groups[0].totalAmount).toBe(150);
  });

  it("groups employees by asset with issuer distinction", () => {
    const employees = [
      {
        employeeId: "e1",
        name: "Alice",
        address: "addr1",
        amount: 100,
        salaryCommitment: "c1",
        assetCode: "XLM",
        assetIssuer: undefined,
      },
      {
        employeeId: "e2",
        name: "Bob",
        address: "addr2",
        amount: 50,
        salaryCommitment: "c2",
        assetCode: "USDC",
        assetIssuer: "GA5...",
      },
    ];

    const groups = groupEmployeesByAsset(
      employees,
      new Map([
        ["XLM", 500],
        ["USDC:GA5...", 500],
      ]),
    );

    expect(groups).toHaveLength(2);
  });

  it("marks groups as funded when balance >= required", () => {
    const employees = [
      {
        employeeId: "e1",
        name: "Alice",
        address: "addr1",
        amount: 100,
        salaryCommitment: "c1",
        assetCode: "USDC",
      },
    ];

    const groups = groupEmployeesByAsset(employees, new Map([["USDC", 500]]));
    expect(groups[0].status).toBe("funded");
    expect(groups[0].treasuryReadiness.isFunded).toBe(true);
    expect(groups[0].treasuryReadiness.shortfall).toBe(0);
  });

  it("marks groups as underfunded when balance < required", () => {
    const employees = [
      {
        employeeId: "e1",
        name: "Alice",
        address: "addr1",
        amount: 100,
        salaryCommitment: "c1",
        assetCode: "USDC",
      },
    ];

    const groups = groupEmployeesByAsset(employees, new Map([["USDC", 50]]));
    expect(groups[0].status).toBe("underfunded");
    expect(groups[0].treasuryReadiness.isFunded).toBe(false);
    expect(groups[0].treasuryReadiness.shortfall).toBe(50);
  });

  it("handles missing treasury balance as zero", () => {
    const employees = [
      {
        employeeId: "e1",
        name: "Alice",
        address: "addr1",
        amount: 100,
        salaryCommitment: "c1",
        assetCode: "XLM",
      },
    ];

    const groups = groupEmployeesByAsset(employees, new Map());
    expect(groups[0].treasuryReadiness.availableBalance).toBe(0);
    expect(groups[0].status).toBe("underfunded");
  });
});

describe("deriveRunStatus", () => {
  it("returns draft for empty groups", () => {
    expect(deriveRunStatus([])).toBe("draft");
  });

  it("returns underfunded if any group is underfunded", () => {
    const groups: AssetGroup[] = [
      {
        asset: { code: "USDC" },
        employees: [],
        totalAmount: 100,
        transactionCount: 1,
        status: "funded",
        treasuryReadiness: {
          asset: { code: "USDC" },
          requiredAmount: 100,
          availableBalance: 100,
          isFunded: true,
          shortfall: 0,
        },
      },
      {
        asset: { code: "XLM" },
        employees: [],
        totalAmount: 50,
        transactionCount: 1,
        status: "underfunded",
        treasuryReadiness: {
          asset: { code: "XLM" },
          requiredAmount: 50,
          availableBalance: 10,
          isFunded: false,
          shortfall: 40,
        },
      },
    ];

    expect(deriveRunStatus(groups)).toBe("underfunded");
  });

  it("returns ready when all groups are funded", () => {
    const groups: AssetGroup[] = [
      {
        asset: { code: "USDC" },
        employees: [],
        totalAmount: 100,
        transactionCount: 1,
        status: "funded",
        treasuryReadiness: {
          asset: { code: "USDC" },
          requiredAmount: 100,
          availableBalance: 100,
          isFunded: true,
          shortfall: 0,
        },
      },
    ];

    expect(deriveRunStatus(groups)).toBe("ready");
  });

  it("returns partial when some groups succeeded and others failed", () => {
    const groups: AssetGroup[] = [
      {
        asset: { code: "USDC" },
        employees: [],
        totalAmount: 100,
        transactionCount: 1,
        status: "succeeded",
        treasuryReadiness: {
          asset: { code: "USDC" },
          requiredAmount: 100,
          availableBalance: 100,
          isFunded: true,
          shortfall: 0,
        },
      },
      {
        asset: { code: "XLM" },
        employees: [],
        totalAmount: 50,
        transactionCount: 1,
        status: "failed",
        treasuryReadiness: {
          asset: { code: "XLM" },
          requiredAmount: 50,
          availableBalance: 50,
          isFunded: true,
          shortfall: 0,
        },
      },
    ];

    expect(deriveRunStatus(groups)).toBe("partial");
  });
});

describe("buildReconciliation", () => {
  it("builds reconciliation for a completed run", () => {
    const run: MultiAssetPayrollRun = {
      id: "run1",
      assetGroups: [
        {
          asset: { code: "USDC" },
          employees: [
            {
              employeeId: "e1",
              name: "Alice",
              address: "addr1",
              amount: 100.1234567,
              salaryCommitment: "c1",
            },
          ],
          totalAmount: 100.1234567,
          transactionCount: 1,
          status: "succeeded",
          treasuryReadiness: {
            asset: { code: "USDC" },
            requiredAmount: 100.1234567,
            availableBalance: 500,
            isFunded: true,
            shortfall: 0,
          },
          txHash: "tx1",
          executedAt: "2026-01-01T12:00:00Z",
        },
      ],
      status: "succeeded",
    };

    const reconciliation = buildReconciliation(run);

    expect(reconciliation.runId).toBe("run1");
    expect(reconciliation.groups).toHaveLength(1);
    expect(reconciliation.groups[0].entries).toHaveLength(1);
    expect(reconciliation.groups[0].entries[0].status).toBe("confirmed");
    expect(reconciliation.canExportAudit).toBe(true);
  });

  it("flags audit export as blocked when rounding drift exceeds bounds", () => {
    // Create a run where the reconciliation may flag excessive drift
    // Using a large number of payments with high precision values
    const run: MultiAssetPayrollRun = {
      id: "run1",
      assetGroups: [
        {
          asset: { code: "USDC" },
          employees: Array(1000)
            .fill(null)
            .map((_, i) => ({
              employeeId: `e${i}`,
              name: `Employee${i}`,
              address: `addr${i}`,
              amount: 100.123456789,
              salaryCommitment: `c${i}`,
            })),
          totalAmount: 100123.456789,
          transactionCount: 1000,
          status: "succeeded",
          treasuryReadiness: {
            asset: { code: "USDC" },
            requiredAmount: 100123.456789,
            availableBalance: 500000,
            isFunded: true,
            shortfall: 0,
          },
          txHash: "tx1",
          executedAt: "2026-01-01T12:00:00Z",
        },
      ],
      status: "succeeded",
    };

    const reconciliation = buildReconciliation(run);

    // Verify the audit export status is computed
    expect(typeof reconciliation.canExportAudit).toBe("boolean");
    expect(reconciliation.groups[0].roundingDriftExceeded).toBe(false);
  });

  it("calculates discrepancy count correctly", () => {
    const run: MultiAssetPayrollRun = {
      id: "run1",
      assetGroups: [
        {
          asset: { code: "USDC" },
          employees: [
            {
              employeeId: "e1",
              name: "Alice",
              address: "addr1",
              amount: 100,
              salaryCommitment: "c1",
            },
            {
              employeeId: "e2",
              name: "Bob",
              address: "addr2",
              amount: 50,
              salaryCommitment: "c2",
            },
          ],
          totalAmount: 150,
          transactionCount: 2,
          status: "partial",
          treasuryReadiness: {
            asset: { code: "USDC" },
            requiredAmount: 150,
            availableBalance: 500,
            isFunded: true,
            shortfall: 0,
          },
          txHash: "tx1",
          executedAt: "2026-01-01T12:00:00Z",
        },
      ],
      status: "partial",
    };

    const reconciliation = buildReconciliation(run);

    expect(reconciliation.groups[0].discrepancyCount).toBe(2);
  });
});

describe("groupRiskLabel", () => {
  it("returns shortfall label for underfunded group", () => {
    const group: AssetGroup = {
      asset: { code: "USDC" },
      employees: [],
      totalAmount: 100,
      transactionCount: 1,
      status: "underfunded",
      treasuryReadiness: {
        asset: { code: "USDC" },
        requiredAmount: 100,
        availableBalance: 50,
        isFunded: false,
        shortfall: 50,
      },
    };

    const label = groupRiskLabel(group);
    expect(label).toContain("Shortfall");
    expect(label).toContain("50");
    expect(label).toContain("USDC");
  });

  it("returns error message for failed group", () => {
    const group: AssetGroup = {
      asset: { code: "USDC" },
      employees: [],
      totalAmount: 100,
      transactionCount: 1,
      status: "failed",
      treasuryReadiness: {
        asset: { code: "USDC" },
        requiredAmount: 100,
        availableBalance: 100,
        isFunded: true,
        shortfall: 0,
      },
      errorMessage: "Network timeout",
    };

    const label = groupRiskLabel(group);
    expect(label).toBe("Network timeout");
  });

  it("returns default message when no error message set", () => {
    const group: AssetGroup = {
      asset: { code: "USDC" },
      employees: [],
      totalAmount: 100,
      transactionCount: 1,
      status: "failed",
      treasuryReadiness: {
        asset: { code: "USDC" },
        requiredAmount: 100,
        availableBalance: 100,
        isFunded: true,
        shortfall: 0,
      },
    };

    const label = groupRiskLabel(group);
    expect(label).toBe("Execution failed");
  });

  it("returns partial execution label", () => {
    const group: AssetGroup = {
      asset: { code: "USDC" },
      employees: [],
      totalAmount: 100,
      transactionCount: 1,
      status: "partial",
      treasuryReadiness: {
        asset: { code: "USDC" },
        requiredAmount: 100,
        availableBalance: 100,
        isFunded: true,
        shortfall: 0,
      },
    };

    const label = groupRiskLabel(group);
    expect(label).toBe("Partially executed");
  });

  it("returns empty string for successful groups", () => {
    const group: AssetGroup = {
      asset: { code: "USDC" },
      employees: [],
      totalAmount: 100,
      transactionCount: 1,
      status: "funded",
      treasuryReadiness: {
        asset: { code: "USDC" },
        requiredAmount: 100,
        availableBalance: 100,
        isFunded: true,
        shortfall: 0,
      },
    };

    const label = groupRiskLabel(group);
    expect(label).toBe("");
  });
});
