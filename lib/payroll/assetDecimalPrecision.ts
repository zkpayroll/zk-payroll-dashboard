/**
 * Asset decimal precision validation (#1143).
 *
 * Checks a payroll amount, as typed by an operator, against the number of
 * decimal places its asset can settle. Every Stellar asset (native XLM and
 * issued assets) settles with 7 decimal places (1 stroop = 0.0000001), and
 * the network stores amounts as a signed 64-bit count of stroops. An amount
 * with more decimals than the asset supports cannot be paid as entered: the
 * network would reject or round it, so the dashboard flags it before
 * submission instead.
 *
 * Arithmetic runs on strings and `bigint` base units, never on floats, so
 * values such as `0.1 + 0.2` or 19-digit totals are checked exactly.
 *
 * Privacy: result messages never echo the amount. They mention only the asset
 * code (when it is a plain asset code), the supported number of decimals and
 * how many decimal places the amount has. The caller owns the amount and
 * decides whether to show it.
 */

import { STELLAR_ASSET_DECIMALS } from "./multiAsset";
import { normalizePayoutTokenCode } from "@/lib/assets/payoutTokenValidation";

/** Highest number of decimals any Stellar asset settles with. */
export const MAX_STELLAR_ASSET_DECIMALS = STELLAR_ASSET_DECIMALS;

/** Largest amount Stellar can hold, in base units (signed 64-bit max). */
export const MAX_ASSET_BASE_UNITS = BigInt("9223372036854775807");

/** Plain asset codes (1-12 uppercase letters/digits) may appear in messages. */
const ECHOABLE_ASSET_CODE = /^[A-Z0-9]{1,12}$/;

/** Unsigned plain decimal: digits, optionally followed by a dot and digits. */
const PLAIN_DECIMAL = /^(\d+)(?:\.(\d+))?$/;

export type AssetDecimalPrecisionStatus =
  /** Amount parses and fits the asset's precision and the network maximum. */
  | "valid"
  /** Nothing entered yet. Not an error; callers decide if a value is required. */
  | "empty"
  /** Not a plain decimal (letters, separators, exponents, several dots, ...). */
  | "invalid_format"
  /** A well-formed amount below zero. */
  | "negative"
  /** Exactly zero when zero is not allowed. */
  | "zero"
  /** More significant decimal places than the asset supports. */
  | "too_many_decimals"
  /** Larger than the network can represent for this asset. */
  | "exceeds_maximum"
  /** The asset's decimals are missing or invalid, so precision can't be checked. */
  | "precision_unavailable";

export type AssetDecimalPrecisionSeverity = "success" | "info" | "warning" | "error";

/** Why an asset's precision could not be resolved. */
export type AssetDecimalsUnavailableReason = "missing" | "invalid" | "out_of_range";

export type AssetDecimalsResolution =
  | { available: true; decimals: number }
  | { available: false; reason: AssetDecimalsUnavailableReason };

export interface AssetDecimalPrecisionOptions {
  /** Asset code used in messages. Only plain codes are echoed. */
  assetCode?: string | null;
  /**
   * Accept exactly zero as valid. Off by default because payroll payments
   * must be positive; limits such as an adjustment cap may allow zero.
   */
  allowZero?: boolean;
}

export interface AssetDecimalPrecisionResult {
  status: AssetDecimalPrecisionStatus;
  /** True only for `valid`. */
  ok: boolean;
  /** True when the status should block submission. */
  blocking: boolean;
  severity: AssetDecimalPrecisionSeverity;
  /** Privacy-safe, actionable message. Never contains the amount. */
  message: string;
  /** Decimals the asset supports, or null when unavailable. */
  decimals: number | null;
  /**
   * Significant decimal places in the amount (trailing zeros ignored), or
   * null when the amount could not be parsed.
   */
  fractionDigits: number | null;
  /** How many decimal places must be removed. 0 unless `too_many_decimals`. */
  excessDigits: number;
  /**
   * Amount in the asset's base units as a decimal string, set only for
   * `valid`. A string so results stay serializable.
   */
  baseUnits: string | null;
}

/**
 * Resolves an asset's decimals from untrusted metadata. Accepts integers from
 * 0 to 7; numeric strings such as `"7"` are accepted as well. Anything else is
 * reported as unavailable rather than guessed.
 */
export function resolveAssetDecimals(raw: unknown): AssetDecimalsResolution {
  if (raw === null || raw === undefined || raw === "") {
    return { available: false, reason: "missing" };
  }
  let value: number;
  if (typeof raw === "number") {
    value = raw;
  } else if (typeof raw === "string" && /^\s*\d+\s*$/.test(raw)) {
    value = Number(raw.trim());
  } else {
    return { available: false, reason: "invalid" };
  }
  if (!Number.isInteger(value)) {
    return { available: false, reason: "invalid" };
  }
  if (value < 0 || value > MAX_STELLAR_ASSET_DECIMALS) {
    return { available: false, reason: "out_of_range" };
  }
  return { available: true, decimals: value };
}

/**
 * Decimals for a Stellar asset code. Every syntactically valid Stellar asset
 * code (1-12 letters or digits) settles with 7 decimals; a missing or
 * malformed code returns null so callers can show the unavailable state.
 */
export function getStellarAssetDecimals(assetCode: unknown): number | null {
  const code = normalizePayoutTokenCode(assetCode);
  return ECHOABLE_ASSET_CODE.test(code) ? MAX_STELLAR_ASSET_DECIMALS : null;
}

/** Formats the largest amount for `decimals`, e.g. `922337203685.4775807`. */
export function formatMaxAssetAmount(decimals: number): string {
  const digits = MAX_ASSET_BASE_UNITS.toString();
  if (decimals <= 0) return digits;
  const whole = digits.slice(0, digits.length - decimals);
  const fraction = digits.slice(digits.length - decimals);
  return `${whole}.${fraction}`;
}

function assetSubject(assetCode: string | null | undefined): string {
  const code = normalizePayoutTokenCode(assetCode);
  return ECHOABLE_ASSET_CODE.test(code) ? code : "This asset";
}

/** Lower-cases the generic subject when it appears mid-sentence. */
function inSentence(subject: string): string {
  return subject === "This asset" ? "this asset" : subject;
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

function result(
  status: AssetDecimalPrecisionStatus,
  message: string,
  extra: Partial<AssetDecimalPrecisionResult> = {},
): AssetDecimalPrecisionResult {
  const severity: AssetDecimalPrecisionSeverity =
    status === "valid"
      ? "success"
      : status === "empty"
        ? "info"
        : status === "precision_unavailable"
          ? "warning"
          : "error";
  return {
    status,
    ok: status === "valid",
    blocking: severity === "error" || severity === "warning",
    severity,
    message,
    decimals: null,
    fractionDigits: null,
    excessDigits: 0,
    baseUnits: null,
    ...extra,
  };
}

/** Converts a finite number to a plain decimal string, or null if it can't. */
function numberToPlainString(value: number): string | null {
  if (!Number.isFinite(value)) return null;
  const text = String(value);
  // Exponent forms (1e21, 1e-7) are rejected rather than re-rounded: the
  // validator must not change the precision of what it was given.
  return /e/i.test(text) ? null : text;
}

/**
 * Validates `amount` against an asset's decimal precision.
 *
 * Checks run in this order, and the first failure is returned:
 * empty → invalid format → negative → zero → precision unavailable →
 * too many decimals → exceeds maximum.
 *
 * Trailing zeros after the decimal point are not significant, so `1.50000000`
 * passes for a 7-decimal asset. Leading and trailing whitespace is ignored.
 * Thousands separators, currency symbols, a leading `+`, exponents and a bare
 * leading or trailing dot (`.5`, `5.`) are rejected as invalid format.
 *
 * Pure: never throws and never mutates its inputs.
 *
 * @param amount   The amount as entered. Strings are preferred; finite numbers
 *                 without an exponent are accepted.
 * @param decimals The asset's decimals from metadata (see `resolveAssetDecimals`).
 * @param options  Asset code for messages and whether zero is allowed.
 */
export function validateAssetDecimalPrecision(
  amount: unknown,
  decimals: unknown,
  options: AssetDecimalPrecisionOptions = {},
): AssetDecimalPrecisionResult {
  const subject = assetSubject(options.assetCode);

  let text: string | null;
  if (typeof amount === "string") text = amount.trim();
  else if (typeof amount === "number") text = numberToPlainString(amount);
  else if (amount === null || amount === undefined) text = "";
  else text = null;

  if (text === "") {
    return result("empty", "Enter an amount to check it against the asset's decimal precision.");
  }

  const negative = text !== null && text.startsWith("-");
  const unsigned = text === null ? null : negative ? text.slice(1) : text;
  const match = unsigned === null ? null : PLAIN_DECIMAL.exec(unsigned);
  if (!match) {
    return result(
      "invalid_format",
      "Enter the amount as a plain number, such as 1250 or 1250.50, without commas, currency symbols, spaces or exponents.",
    );
  }

  const wholeDigits = match[1];
  const fraction = (match[2] ?? "").replace(/0+$/, "");
  const fractionDigits = fraction.length;
  const isZero = /^0+$/.test(wholeDigits) && fractionDigits === 0;

  if (negative && !isZero) {
    return result("negative", "Amount cannot be negative. Enter a value of zero or more.", {
      fractionDigits,
    });
  }
  if (isZero && !options.allowZero) {
    return result("zero", "Amount must be greater than zero.", { fractionDigits });
  }

  const resolution = resolveAssetDecimals(decimals);
  if (!resolution.available) {
    return result(
      "precision_unavailable",
      `Decimal precision for ${inSentence(subject)} is unavailable, so the amount can't be checked. Select a supported asset or reload the asset details before submitting.`,
      { fractionDigits },
    );
  }
  const supported = resolution.decimals;

  if (fractionDigits > supported) {
    const excessDigits = fractionDigits - supported;
    const allowed =
      supported === 0
        ? `${subject} supports whole amounts only`
        : `${subject} supports at most ${plural(supported, "decimal place")}`;
    return result(
      "too_many_decimals",
      `${allowed}; this amount has ${fractionDigits}. Remove ${plural(excessDigits, "digit")} after the decimal point.`,
      { decimals: supported, fractionDigits, excessDigits },
    );
  }

  // Built from a string: `**` on bigint needs an ES2016 target (tsconfig is ES5).
  const scale = BigInt(`1${"0".repeat(supported)}`);
  const baseUnits = BigInt(wholeDigits) * scale + BigInt(fraction.padEnd(supported, "0") || "0");
  if (baseUnits > MAX_ASSET_BASE_UNITS) {
    return result(
      "exceeds_maximum",
      `Amount is larger than the most ${inSentence(subject)} can settle on Stellar (${formatMaxAssetAmount(supported)}). Enter a smaller amount.`,
      { decimals: supported, fractionDigits },
    );
  }

  const precisionNote =
    supported === 0
      ? `${subject} settles whole amounts only.`
      : `${subject} settles up to ${plural(supported, "decimal place")}.`;
  return result("valid", `Amount fits the asset's precision. ${precisionNote}`, {
    decimals: supported,
    fractionDigits,
    baseUnits: baseUnits.toString(),
  });
}

/**
 * Convenience wrapper for a Stellar asset identified only by its code: uses
 * the 7-decimal Stellar precision for any valid code and reports
 * `precision_unavailable` when the code is missing or malformed.
 */
export function validateStellarAmountPrecision(
  amount: unknown,
  assetCode: unknown,
  options: Omit<AssetDecimalPrecisionOptions, "assetCode"> = {},
): AssetDecimalPrecisionResult {
  const code = typeof assetCode === "string" ? assetCode : null;
  return validateAssetDecimalPrecision(amount, getStellarAssetDecimals(assetCode), {
    ...options,
    assetCode: code,
  });
}
