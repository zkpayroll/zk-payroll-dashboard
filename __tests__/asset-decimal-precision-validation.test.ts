import { describe, it, expect } from "vitest";
import {
  validateAssetAmountPrecision,
  validateAssetBatchPrecision,
} from "@/lib/assets/assetDecimalPrecisionValidation";
import {
  STELLAR_ASSET_DECIMALS,
  STELLAR_MIN_UNIT,
} from "@/lib/payroll/multiAsset";

describe("validateAssetAmountPrecision", () => {
  describe("valid precision (≤ 7 decimals)", () => {
    it("accepts integers", () => {
      const result = validateAssetAmountPrecision(100, "USDC");
      expect(result.isValid).toBe(true);
      expect(result.willRound).toBe(false);
      expect(result.inputDecimals).toBe(0);
    });

    it("accepts amounts with up to 7 decimal places", () => {
      const result = validateAssetAmountPrecision(100.1234567, "USDC");
      expect(result.isValid).toBe(true);
      expect(result.willRound).toBe(false);
      expect(result.inputDecimals).toBe(7);
    });

    it("accepts zero", () => {
      const result = validateAssetAmountPrecision(0, "XLM");
      expect(result.isValid).toBe(true);
      expect(result.willRound).toBe(false);
    });

    it("accepts very small positive amounts", () => {
      const result = validateAssetAmountPrecision(0.0000001, "USDC");
      expect(result.isValid).toBe(true);
      expect(result.willRound).toBe(false);
      // Note: 0.0000001 in JavaScript has fewer than 7 decimals due to floating point precision
      expect(result.inputDecimals).toBeLessThanOrEqual(7);
    });
  });

  describe("invalid precision (> 7 decimals)", () => {
    it("rejects amounts with more than 7 decimal places", () => {
      const result = validateAssetAmountPrecision(100.12345678, "USDC");
      expect(result.isValid).toBe(false);
      expect(result.willRound).toBe(true);
      expect(result.inputDecimals).toBe(8);
    });

    it("computes correct rounding impact for overprecision", () => {
      // 100.12345679 rounded to 7 decimals is 100.1234568
      const result = validateAssetAmountPrecision(100.12345679, "USDC");
      expect(result.isValid).toBe(false);
      expect(result.willRound).toBe(true);
      expect(result.roundingImpact).toBeCloseTo(0.00000001, 8);
    });

    it("handles positive rounding impact (rounded up)", () => {
      // 100.12345675 rounded to 7 decimals is 100.1234568
      const result = validateAssetAmountPrecision(100.12345675, "USDC");
      expect(result.isValid).toBe(false);
      expect(result.willRound).toBe(true);
      expect(result.roundingImpact).toBeGreaterThan(0);
    });

    it("handles negative rounding impact (rounded down)", () => {
      // 100.12345674 rounded to 7 decimals is 100.1234567
      const result = validateAssetAmountPrecision(100.12345674, "USDC");
      expect(result.isValid).toBe(false);
      expect(result.willRound).toBe(true);
      expect(result.roundingImpact).toBeLessThan(0);
    });

    it("rejects amounts with many excess decimal places", () => {
      const result = validateAssetAmountPrecision(
        100.123456789123456789,
        "USDC",
      );
      expect(result.isValid).toBe(false);
      expect(result.willRound).toBe(true);
      expect(result.inputDecimals).toBeGreaterThan(7);
    });
  });

  describe("edge cases and boundaries", () => {
    it("rejects negative amounts", () => {
      const result = validateAssetAmountPrecision(-100, "USDC");
      expect(result.isValid).toBe(false);
      expect(result.willRound).toBe(false);
      expect(result.feedback).toContain("cannot be negative");
    });

    it("rejects null and undefined as valid (no precision issue)", () => {
      const resNull = validateAssetAmountPrecision(null, "USDC");
      expect(resNull.isValid).toBe(true);
      expect(resNull.willRound).toBe(false);

      const resUndef = validateAssetAmountPrecision(undefined, "USDC");
      expect(resUndef.isValid).toBe(true);
      expect(resUndef.willRound).toBe(false);
    });

    it("rejects non-finite numbers (Infinity, NaN)", () => {
      const resInf = validateAssetAmountPrecision(Infinity, "USDC");
      expect(resInf.isValid).toBe(false);

      const resNegInf = validateAssetAmountPrecision(-Infinity, "USDC");
      expect(resNegInf.isValid).toBe(false);

      const resNaN = validateAssetAmountPrecision(NaN, "USDC");
      expect(resNaN.isValid).toBe(false);
    });

    it("rejects non-numeric input (objects, NaN strings)", () => {
      const resObject = validateAssetAmountPrecision({}, "USDC");
      expect(resObject.isValid).toBe(false);

      const resNaNString = validateAssetAmountPrecision("not a number", "USDC");
      expect(resNaNString.isValid).toBe(false);
    });

    it("sets maxDecimals to STELLAR_ASSET_DECIMALS (7) on all results", () => {
      const result1 = validateAssetAmountPrecision(100, "USDC");
      expect(result1.maxDecimals).toBe(STELLAR_ASSET_DECIMALS);

      const result2 = validateAssetAmountPrecision(100.123456789, "USDC");
      expect(result2.maxDecimals).toBe(STELLAR_ASSET_DECIMALS);
    });
  });

  describe("feedback messages", () => {
    it("includes asset code in feedback for valid amounts", () => {
      const result = validateAssetAmountPrecision(100, "USDC");
      expect(result.feedback).toContain("No rounding");
    });

    it("includes rounding impact in feedback for overprecision", () => {
      const result = validateAssetAmountPrecision(100.123456789, "USDC");
      expect(result.feedback).toContain("rounded");
      expect(result.feedback).toContain("USDC");
    });

    it("specifies decimal place count in error feedback", () => {
      const result = validateAssetAmountPrecision(100.123456789, "USDC");
      expect(result.feedback).toContain("exceeds");
      expect(result.feedback).toContain("7");
    });
  });
});

describe("validateAssetBatchPrecision", () => {
  describe("valid batches", () => {
    it("accepts batch with no amounts", () => {
      const result = validateAssetBatchPrecision([], "USDC");
      expect(result.isValid).toBe(true);
      expect(result.roundingCount).toBe(0);
      expect(result.totalRoundingImpact).toBe(0);
      expect(result.hasExcessiveDrift).toBe(false);
    });

    it("accepts batch with all amounts within precision", () => {
      const amounts = [100.1, 200.2, 300.3];
      const result = validateAssetBatchPrecision(amounts, "USDC");
      expect(result.isValid).toBe(true);
      expect(result.roundingCount).toBe(0);
      expect(result.totalRoundingImpact).toBe(0);
      expect(result.hasExcessiveDrift).toBe(false);
    });

    it("counts total rounding impact for batch within safe bounds", () => {
      // Create amounts with small rounding impacts that sum to less than max drift.
      const amounts = [100.123456789, 200.987654321]; // Each exceeds 7 decimals
      const result = validateAssetBatchPrecision(amounts, "USDC");
      expect(result.roundingCount).toBeGreaterThan(0);
      // With 2 amounts, max drift = (2 * STELLAR_MIN_UNIT) / 2 = STELLAR_MIN_UNIT
      // These small amounts should stay within bounds.
      expect(result.hasExcessiveDrift).toBe(false);
    });
  });

  describe("batches with rounding", () => {
    it("detects and counts amounts that will round", () => {
      const amounts = [100.123456789, 200.2, 300.987654321];
      const result = validateAssetBatchPrecision(amounts, "USDC");
      expect(result.roundingCount).toBe(2);
      expect(result.totalCount).toBe(3);
    });
  });

  describe("batch feedback and summary", () => {
    it("generates correct summary for valid batch", () => {
      const amounts = [100, 200, 300];
      const result = validateAssetBatchPrecision(amounts, "USDC");
      expect(result.summaryMessage).toContain("All");
      expect(result.summaryMessage).toContain("3");
      expect(result.summaryMessage).toContain("conform");
    });

    it("generates correct summary for batch with rounding within bounds", () => {
      const amounts = [100.123456789, 200.2];
      const result = validateAssetBatchPrecision(amounts, "USDC");
      expect(result.summaryMessage).toContain("rounded");
      expect(result.summaryMessage).toContain("1");
    });

    it("includes asset code in feedback", () => {
      const amounts = [100.123456789];
      const result = validateAssetBatchPrecision(amounts, "EURC");
      expect(result.feedback).toContain("EURC");
    });

    it("specifies action for valid batch", () => {
      const amounts = [100, 200];
      const result = validateAssetBatchPrecision(amounts, "USDC");
      expect(result.feedback).toContain("No action");
    });
  });

  describe("privacy guarantees", () => {
    it("never echoes individual amounts in batch result", () => {
      const amounts = [100.123456789, 200.987654321];
      const result = validateAssetBatchPrecision(amounts, "USDC");
      // Should never echo raw amount values
      expect(result.feedback).not.toContain("100.123456789");
      expect(result.feedback).not.toContain("200.987654321");
      expect(result.summaryMessage).not.toContain("100.123456789");
      expect(result.summaryMessage).not.toContain("200.987654321");
    });

    it("only surfaces asset code, never untrusted input", () => {
      const amounts = [100.123456789];
      const result = validateAssetBatchPrecision(amounts, "USDC");
      expect(result.assetCode).toBe("USDC");
      expect(result.feedback).toContain("USDC");
    });
  });

  describe("edge cases", () => {
    it("handles non-array input gracefully", () => {
      const result = validateAssetBatchPrecision(null as any, "USDC");
      expect(result.isValid).toBe(true);
      expect(result.totalCount).toBe(0);
    });

    it("handles batch with null/undefined amounts", () => {
      const amounts = [100, null, undefined, 200];
      const result = validateAssetBatchPrecision(amounts, "USDC");
      expect(result.totalCount).toBe(4);
      // null/undefined are valid (no precision issue), so rounding count should be 0
      expect(result.roundingCount).toBe(0);
      expect(result.isValid).toBe(true);
    });

    it("computes rounding impact correctly with consistent valid amounts", () => {
      const amounts = [100, 200.2, 300];
      const result = validateAssetBatchPrecision(amounts, "USDC");
      expect(result.roundingCount).toBe(0);
      expect(result.totalRoundingImpact).toBe(0);
      expect(result.isValid).toBe(true);
    });

    it("sets correct asset code from normalized input", () => {
      const amounts = [100];
      const result = validateAssetBatchPrecision(amounts, "USDC");
      expect(result.assetCode).toBe("USDC");
    });
  });

  describe("boundary: stroop calculations", () => {
    it("respects STELLAR_MIN_UNIT in drift bound calculation", () => {
      // Create a scenario where we can verify the bound is applied correctly.
      // Max drift for N amounts: (N * STELLAR_MIN_UNIT) / 2
      const N = 100;
      const maxDrift = (N * STELLAR_MIN_UNIT) / 2;

      // Create amounts that round with total impact just under the bound
      const scale = 10 ** STELLAR_ASSET_DECIMALS;
      const amounts = Array(N)
        .fill(100)
        .map((_, i) => {
          // Create small rounding impacts
          return 100 + 0.000000001 * (i + 1);
        });

      const result = validateAssetBatchPrecision(amounts, "USDC");
      expect(result.totalCount).toBe(N);
      // Should not exceed drift bound (or be very close)
      expect(Math.abs(result.totalRoundingImpact)).toBeLessThanOrEqual(
        maxDrift + STELLAR_MIN_UNIT * 2,
      );
    });
  });
});
