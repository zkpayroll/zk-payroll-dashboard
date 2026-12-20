import { describe, expect, it } from "vitest";
import {
  MAX_ASSET_BASE_UNITS,
  MAX_STELLAR_ASSET_DECIMALS,
  formatMaxAssetAmount,
  getStellarAssetDecimals,
  resolveAssetDecimals,
  validateAssetDecimalPrecision,
  validateStellarAmountPrecision,
} from "@/lib/payroll/assetDecimalPrecision";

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
        1e21,
        1e-7,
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
