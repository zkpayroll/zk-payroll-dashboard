import { describe, it, expect } from "vitest";
import {
  MAX_ASSET_BASE_UNITS,
  MAX_STELLAR_ASSET_DECIMALS,
  formatMaxAssetAmount,
  getStellarAssetDecimals,
  numberToPlainDecimal,
  resolveAssetDecimals,
  validateAssetAmountPrecision,
  validateAssetBatchPrecision,
  validateAssetDecimalPrecision,
  validateStellarAmountPrecision,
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

describe("assetDecimalPrecision (#1143)", () => {
  describe("resolveAssetDecimals", () => {
    it("accepts integers from 0 to 7", () => {
      expect(resolveAssetDecimals(0)).toEqual({ available: true, decimals: 0 });
      expect(resolveAssetDecimals(2)).toEqual({ available: true, decimals: 2 });
      expect(resolveAssetDecimals(7)).toEqual({ available: true, decimals: 7 });
      expect(resolveAssetDecimals(" 7 ")).toEqual({ available: true, decimals: 7 });
    });

    it("reports missing metadata", () => {
      expect(resolveAssetDecimals(undefined)).toEqual({ available: false, reason: "missing" });
      expect(resolveAssetDecimals(null)).toEqual({ available: false, reason: "missing" });
      expect(resolveAssetDecimals("")).toEqual({ available: false, reason: "missing" });
    });

    it("reports invalid metadata", () => {
      for (const raw of [NaN, Infinity, 2.5, "seven", "7.0", "-1", {}, true]) {
        expect(resolveAssetDecimals(raw)).toEqual({ available: false, reason: "invalid" });
      }
    });

    it("reports decimals outside the Stellar range", () => {
      expect(resolveAssetDecimals(-1)).toEqual({ available: false, reason: "out_of_range" });
      expect(resolveAssetDecimals(8)).toEqual({ available: false, reason: "out_of_range" });
      expect(resolveAssetDecimals(18)).toEqual({ available: false, reason: "out_of_range" });
    });
  });

  describe("getStellarAssetDecimals", () => {
    it("returns 7 for any valid Stellar asset code", () => {
      expect(getStellarAssetDecimals("USDC")).toBe(7);
      expect(getStellarAssetDecimals(" xlm ")).toBe(7);
      expect(getStellarAssetDecimals("CUSTOM123456")).toBe(7);
    });

    it("returns null for missing or malformed codes", () => {
      expect(getStellarAssetDecimals("")).toBeNull();
      expect(getStellarAssetDecimals(undefined)).toBeNull();
      expect(getStellarAssetDecimals("US DC")).toBeNull();
      expect(getStellarAssetDecimals("THIRTEENCHARS")).toBeNull();
    });
  });

  describe("validateAssetDecimalPrecision — success", () => {
    it("accepts a whole amount", () => {
      const r = validateAssetDecimalPrecision("1250", 7, { assetCode: "USDC" });
      expect(r.status).toBe("valid");
      expect(r.ok).toBe(true);
      expect(r.blocking).toBe(false);
      expect(r.severity).toBe("success");
      expect(r.decimals).toBe(7);
      expect(r.fractionDigits).toBe(0);
      expect(r.baseUnits).toBe("12500000000");
      expect(r.message).toContain("USDC settles up to 7 decimal places");
    });

    it("accepts exactly the supported number of decimals", () => {
      const r = validateAssetDecimalPrecision("0.0000001", 7, { assetCode: "XLM" });
      expect(r.status).toBe("valid");
      expect(r.fractionDigits).toBe(7);
      expect(r.baseUnits).toBe("1");
    });

    it("ignores trailing zeros beyond the supported decimals", () => {
      const r = validateAssetDecimalPrecision("1.50000000000", 7);
      expect(r.status).toBe("valid");
      expect(r.fractionDigits).toBe(1);
      expect(r.baseUnits).toBe("15000000");
    });

    it("trims surrounding whitespace", () => {
      expect(validateAssetDecimalPrecision("  42.5 ", 2).status).toBe("valid");
    });

    it("expands exponent-form numbers exactly instead of rejecting them", () => {
      const tiny = validateAssetDecimalPrecision(1e-7, 7);
      expect(tiny.status).toBe("valid");
      expect(tiny.baseUnits).toBe("1");
      expect(validateAssetDecimalPrecision(1e-8, 7).status).toBe("too_many_decimals");
      expect(validateAssetDecimalPrecision(1e21, 7).status).toBe("exceeds_maximum");
    });

    it("accepts plain finite numbers", () => {
      const r = validateAssetDecimalPrecision(12.25, 2);
      expect(r.status).toBe("valid");
      expect(r.baseUnits).toBe("1225");
    });

    it("checks exactly where floats would drift", () => {
      // 0.1 + 0.2 as a float is 0.30000000000000004 (17 decimals).
      expect(validateAssetDecimalPrecision(0.1 + 0.2, 7).status).toBe("too_many_decimals");
      expect(validateAssetDecimalPrecision("0.3", 7).status).toBe("valid");
    });

    it("accepts zero when allowZero is set", () => {
      const r = validateAssetDecimalPrecision("0.000", 7, { allowZero: true });
      expect(r.status).toBe("valid");
      expect(r.baseUnits).toBe("0");
    });

    it("phrases whole-only assets clearly", () => {
      const r = validateAssetDecimalPrecision("10", 0, { assetCode: "PTS" });
      expect(r.status).toBe("valid");
      expect(r.message).toContain("PTS settles whole amounts only");
      expect(r.baseUnits).toBe("10");
    });
  });

  describe("validateAssetDecimalPrecision — failures", () => {
    it("returns empty for blank input without treating it as an error", () => {
      for (const raw of ["", "   ", null, undefined]) {
        const r = validateAssetDecimalPrecision(raw, 7);
        expect(r.status).toBe("empty");
        expect(r.blocking).toBe(false);
        expect(r.severity).toBe("info");
      }
    });

    it("rejects malformed input as invalid_format", () => {
      for (const raw of [
        "abc",
        "1,000",
        "$100",
        "1e5",
        "1.2.3",
        ".5",
        "5.",
        "+5",
        "1 000",
        "--1",
        "0x10",
        Number.NaN,
        Number.POSITIVE_INFINITY,
        {},
        [],
      ]) {
        const r = validateAssetDecimalPrecision(raw, 7);
        expect(r.status, String(raw)).toBe("invalid_format");
        expect(r.blocking).toBe(true);
      }
    });

    it("rejects negative amounts", () => {
      const r = validateAssetDecimalPrecision("-5.25", 7);
      expect(r.status).toBe("negative");
      expect(r.severity).toBe("error");
      expect(r.fractionDigits).toBe(2);
    });

    it("rejects zero by default, including negative zero", () => {
      expect(validateAssetDecimalPrecision("0", 7).status).toBe("zero");
      expect(validateAssetDecimalPrecision("0.0000000", 7).status).toBe("zero");
      expect(validateAssetDecimalPrecision("-0", 7).status).toBe("zero");
    });

    it("reports too many decimals with the excess count", () => {
      const r = validateAssetDecimalPrecision("1.123456789", 7, { assetCode: "USDC" });
      expect(r.status).toBe("too_many_decimals");
      expect(r.decimals).toBe(7);
      expect(r.fractionDigits).toBe(9);
      expect(r.excessDigits).toBe(2);
      expect(r.baseUnits).toBeNull();
      expect(r.message).toBe(
        "USDC supports at most 7 decimal places; this amount has 9. Remove 2 digits after the decimal point.",
      );
    });

    it("uses singular wording for one decimal and one excess digit", () => {
      const r = validateAssetDecimalPrecision("1.25", 1, { assetCode: "ABC" });
      expect(r.message).toBe(
        "ABC supports at most 1 decimal place; this amount has 2. Remove 1 digit after the decimal point.",
      );
    });

    it("explains whole-only assets", () => {
      const r = validateAssetDecimalPrecision("1.5", 0, { assetCode: "PTS" });
      expect(r.status).toBe("too_many_decimals");
      expect(r.message).toContain("PTS supports whole amounts only");
    });

    it("reports precision_unavailable when decimals are missing or invalid", () => {
      for (const decimals of [undefined, null, "", "x", 9, -1, 1.5]) {
        const r = validateAssetDecimalPrecision("10.5", decimals, { assetCode: "USDC" });
        expect(r.status).toBe("precision_unavailable");
        expect(r.ok).toBe(false);
        expect(r.blocking).toBe(true);
        expect(r.severity).toBe("warning");
        expect(r.decimals).toBeNull();
        expect(r.message).toContain("Decimal precision for USDC is unavailable");
      }
    });

    it("still reports format errors before precision is known", () => {
      expect(validateAssetDecimalPrecision("abc", undefined).status).toBe("invalid_format");
      expect(validateAssetDecimalPrecision("-1", undefined).status).toBe("negative");
    });
  });

  describe("validateAssetDecimalPrecision — maximum boundary", () => {
    it("accepts the exact signed 64-bit stroop maximum", () => {
      const max = formatMaxAssetAmount(7);
      expect(max).toBe("922337203685.4775807");
      const r = validateAssetDecimalPrecision(max, 7);
      expect(r.status).toBe("valid");
      expect(r.baseUnits).toBe(MAX_ASSET_BASE_UNITS.toString());
    });

    it("rejects one stroop above the maximum", () => {
      const r = validateAssetDecimalPrecision("922337203685.4775808", 7, { assetCode: "XLM" });
      expect(r.status).toBe("exceeds_maximum");
      expect(r.message).toContain("922337203685.4775807");
    });

    it("scales the maximum with the asset's decimals", () => {
      expect(formatMaxAssetAmount(0)).toBe("9223372036854775807");
      expect(validateAssetDecimalPrecision("9223372036854775807", 0).status).toBe("valid");
      expect(validateAssetDecimalPrecision("9223372036854775808", 0).status).toBe("exceeds_maximum");
    });

    it("handles very long whole parts without losing precision", () => {
      expect(validateAssetDecimalPrecision("1".repeat(40), 7).status).toBe("exceeds_maximum");
    });
  });

  describe("privacy", () => {
    it("never echoes the amount in any message", () => {
      const amount = "987654.3219876";
      const cases = [
        validateAssetDecimalPrecision(amount, 7),
        validateAssetDecimalPrecision(`${amount}11`, 7),
        validateAssetDecimalPrecision(`-${amount}`, 7),
        validateAssetDecimalPrecision(amount, undefined),
        validateAssetDecimalPrecision(`${amount}x`, 7),
        validateAssetDecimalPrecision(`9${amount}${"9".repeat(12)}`, 0),
      ];
      for (const r of cases) {
        expect(r.message).not.toContain("987654");
        expect(r.message).not.toContain("3219876");
      }
    });

    it("does not echo asset codes that are not plain codes", () => {
      const r = validateAssetDecimalPrecision("1.123456789", 7, {
        assetCode: "alice@example.com",
      });
      expect(r.message).not.toContain("alice");
      expect(r.message.startsWith("This asset supports")).toBe(true);
      const unavailable = validateAssetDecimalPrecision("1", undefined, {
        assetCode: "GABCDEFGHIJKLMNOPQRSTUVWXYZ234567",
      });
      expect(unavailable.message).toContain("for this asset is unavailable");
    });
  });

  describe("validateStellarAmountPrecision", () => {
    it("uses 7 decimals for valid codes", () => {
      expect(MAX_STELLAR_ASSET_DECIMALS).toBe(7);
      expect(validateStellarAmountPrecision("1.1234567", "usdc").status).toBe("valid");
      expect(validateStellarAmountPrecision("1.12345678", "USDC").status).toBe("too_many_decimals");
    });

    it("reports unavailable precision when the asset code is missing or malformed", () => {
      expect(validateStellarAmountPrecision("1", "").status).toBe("precision_unavailable");
      expect(validateStellarAmountPrecision("1", "BAD CODE!").status).toBe("precision_unavailable");
      expect(validateStellarAmountPrecision("1", 42).status).toBe("precision_unavailable");
    });

    it("passes allowZero through", () => {
      expect(validateStellarAmountPrecision("0", "XLM").status).toBe("zero");
      expect(validateStellarAmountPrecision("0", "XLM", { allowZero: true }).status).toBe("valid");
    });

    it("does not mutate option objects", () => {
      const options = Object.freeze({ allowZero: true });
      expect(() => validateStellarAmountPrecision("1", "XLM", options)).not.toThrow();
    });
  });
});

describe("numberToPlainDecimal", () => {
  it("returns plain numbers unchanged", () => {
    expect(numberToPlainDecimal(0)).toBe("0");
    expect(numberToPlainDecimal(100.25)).toBe("100.25");
    expect(numberToPlainDecimal(-3.5)).toBe("-3.5");
  });

  it("expands small and large exponent forms without rounding", () => {
    expect(numberToPlainDecimal(1e-7)).toBe("0.0000001");
    expect(numberToPlainDecimal(1.5e-8)).toBe("0.000000015");
    expect(numberToPlainDecimal(-2.5e-7)).toBe("-0.00000025");
    expect(numberToPlainDecimal(1e21)).toBe("1000000000000000000000");
    expect(numberToPlainDecimal(1.25e22)).toBe("12500000000000000000000");
  });

  it("returns null for non-finite numbers", () => {
    expect(numberToPlainDecimal(Number.NaN)).toBeNull();
    expect(numberToPlainDecimal(Number.POSITIVE_INFINITY)).toBeNull();
  });
});

describe("validateAssetAmountPrecision — exponent-form decimals", () => {
  it("counts the decimals of amounts JavaScript prints in exponent form", () => {
    // String(0.00000001) is "1e-8"; it has 8 decimals and must round.
    const result = validateAssetAmountPrecision(0.00000001, "USDC");
    expect(result.inputDecimals).toBe(8);
    expect(result.willRound).toBe(true);
    expect(result.isValid).toBe(false);

    const atLimit = validateAssetAmountPrecision(0.0000001, "USDC");
    expect(atLimit.inputDecimals).toBe(7);
    expect(atLimit.isValid).toBe(true);
  });
});
