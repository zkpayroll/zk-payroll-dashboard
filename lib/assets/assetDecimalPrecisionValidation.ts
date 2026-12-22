/**
 * Asset decimal precision validation and feedback (#667, #544, #1143, #1144).
 *
 * Validates that asset amounts conform to Stellar's 7-decimal precision limit.
 * Provides privacy-safe feedback about amounts exceeding supported precision,
 * rounding behavior, and the financial impact of rounding (dust).
 *
 * Two entry points share one exact decimal parser:
 * - `validateAssetAmountPrecision` / `validateAssetBatchPrecision` describe
 *   how computed amounts will be rounded (rounding impact and drift).
 * - `validateAssetDecimalPrecision` / `validateStellarAmountPrecision` check
 *   an amount an operator typed and return a status for inline feedback.
 *
 * Privacy guarantee:
 * Never echoes raw salary values, employee identities, or unvalidated input
 * strings in error messages. Only safe asset codes, normalized counts, and
 * calculated rounding amounts are surfaced.
 */

import {
  STELLAR_ASSET_DECIMALS,
  STELLAR_MIN_UNIT,
} from "@/lib/payroll/multiAsset";
import { normalizePayoutTokenCode } from "./payoutTokenValidation";

/** Result of validating decimal precision for a single asset amount. */
export interface AssetAmountPrecisionValidation {
  /** True if the amount conforms to 7-decimal precision or null/undefined. */
  isValid: boolean;
  /** Number of decimal places in the original amount (if parseable). */
  inputDecimals?: number;
  /** The maximum supported decimal places (7 for Stellar). */
  maxDecimals: number;
  /** True when the amount exceeds Stellar precision and will be rounded. */
  willRound: boolean;
  /** The amount that will be lost or gained due to rounding (can be positive or negative). */
  roundingImpact?: number;
  /** Human-readable feedback for the input amount. */
  feedback: string;
}

/** Feedback result for a batch of asset amounts. */
export interface AssetBatchPrecisionValidation {
  /** True when all amounts conform to 7-decimal precision. */
  isValid: boolean;
  /** Number of amounts that will be rounded. */
  roundingCount: number;
  /** Total rounding impact across all amounts (sum of individual impacts). */
  totalRoundingImpact: number;
  /** True when rounding impact exceeds safe bounds. */
  hasExcessiveDrift: boolean;
  /** Asset code for display (never echoed from untrusted input). */
  assetCode: string;
  /** Number of amounts validated. */
  totalCount: number;
  /** Human-readable summary for the batch. */
  summaryMessage: string;
  /** Actionable feedback for the operator. */
  feedback: string;
}

/**
 * Validates decimal precision of a single amount against Stellar's 7-decimal limit.
 * Computes rounding impact if the amount exceeds precision.
 *
 * @param amount - The amount to validate (number, null, or undefined).
 * @param assetCode - Asset code for feedback (safe, not echoed).
 * @returns Validation result with feedback.
 */
export function validateAssetAmountPrecision(
  amount: unknown,
  assetCode: string = "asset",
): AssetAmountPrecisionValidation {
  // Null/undefined is valid (no amount = no precision issue).
  if (amount === null || amount === undefined) {
    return {
      isValid: true,
      maxDecimals: STELLAR_ASSET_DECIMALS,
      willRound: false,
      feedback: "No amount specified.",
    };
  }

  // Coerce to number and validate finiteness.
  const num = Number(amount);
  if (!Number.isFinite(num)) {
    return {
      isValid: false,
      maxDecimals: STELLAR_ASSET_DECIMALS,
      willRound: false,
      feedback: `Invalid or non-numeric amount. Provide a finite number.`,
    };
  }

  // Negative amounts are not valid.
  if (num < 0) {
    return {
      isValid: false,
      maxDecimals: STELLAR_ASSET_DECIMALS,
      willRound: false,
      feedback: `Amount cannot be negative.`,
    };
  }

  // Count decimal places exactly from the number's shortest representation,
  // expanding exponent forms so 0.00000001 (String: "1e-8") counts as 8.
  const inputDecimals = countFractionDigits(num);

  // Check if the amount exceeds 7 decimals.
  const exceedsMaxDecimals = inputDecimals > STELLAR_ASSET_DECIMALS;

  if (!exceedsMaxDecimals) {
    // Within precision: valid, no rounding needed.
    return {
      isValid: true,
      inputDecimals,
      maxDecimals: STELLAR_ASSET_DECIMALS,
      willRound: false,
      feedback: `Amount is within ${STELLAR_ASSET_DECIMALS}-decimal precision. No rounding will occur.`,
    };
  }

  // Exceeds precision: will be rounded.
  const scale = 10 ** STELLAR_ASSET_DECIMALS;
  const rounded = Math.round(num * scale) / scale;
  const roundingImpact = rounded - num;

  return {
    isValid: false,
    inputDecimals,
    maxDecimals: STELLAR_ASSET_DECIMALS,
    willRound: true,
    roundingImpact,
    feedback: `Amount has ${inputDecimals} decimal places, which exceeds the ${STELLAR_ASSET_DECIMALS}-decimal Stellar limit. It will be rounded (impact: ${roundingImpact > 0 ? "+" : ""}${roundingImpact.toFixed(STELLAR_ASSET_DECIMALS)} ${assetCode}).`,
  };
}

/**
 * Validates decimal precision for a batch of amounts and aggregates feedback.
 * Checks for excessive drift when multiple amounts are rounded together.
 *
 * @param amounts - Array of amounts to validate.
 * @param assetCode - Normalized asset code (never from untrusted input).
 * @returns Batch validation result with summary and actionable feedback.
 */
export function validateAssetBatchPrecision(
  amounts: unknown[],
  assetCode: string,
): AssetBatchPrecisionValidation {
  if (!Array.isArray(amounts) || amounts.length === 0) {
    return {
      isValid: true,
      roundingCount: 0,
      totalRoundingImpact: 0,
      hasExcessiveDrift: false,
      assetCode,
      totalCount: 0,
      summaryMessage: "No amounts to validate.",
      feedback: "Provide amounts to validate decimal precision.",
    };
  }

  const validations = amounts.map((amount) =>
    validateAssetAmountPrecision(amount, assetCode),
  );

  const roundingCount = validations.filter((v) => v.willRound).length;

  // Calculate drift using the same logic as multiAsset.ts computeRoundingSafeguard:
  // drift = (rounded total) - (naive total)
  const naiveTotal = amounts.reduce((sum, amount) => {
    const num = Number(amount);
    return sum + (Number.isFinite(num) && num >= 0 ? num : 0);
  }, 0);

  const scale = 10 ** STELLAR_ASSET_DECIMALS;
  const roundedTotal = amounts.reduce((sum, amount) => {
    const num = Number(amount);
    if (!Number.isFinite(num) || num < 0) return sum;
    return sum + Math.round(num * scale) / scale;
  }, 0);

  const roundingDust = Math.round((roundedTotal - naiveTotal) * scale) / scale;
  const maxExpectedDrift = (amounts.length * STELLAR_MIN_UNIT) / 2;
  const hasExcessiveDrift =
    Math.abs(roundingDust) > maxExpectedDrift + STELLAR_MIN_UNIT;

  const totalRoundingImpact = roundingDust;
  const isValid = roundingCount === 0 && !hasExcessiveDrift;

  let summaryMessage: string;
  if (isValid) {
    summaryMessage = `All ${amounts.length} amount${amounts.length === 1 ? "" : "s"} conform to ${STELLAR_ASSET_DECIMALS}-decimal precision.`;
  } else if (hasExcessiveDrift) {
    summaryMessage = `${roundingCount} amount${roundingCount === 1 ? "" : "s"} will be rounded, with excessive total drift (${totalRoundingImpact.toFixed(STELLAR_ASSET_DECIMALS)} ${assetCode}).`;
  } else {
    summaryMessage = `${roundingCount} amount${roundingCount === 1 ? "" : "s"} out of ${amounts.length} will be rounded.`;
  }

  let feedback: string;
  if (isValid) {
    feedback =
      "No action required. Amounts are precise and will settle as entered.";
  } else if (hasExcessiveDrift) {
    feedback = `Rounding impact exceeds safe bounds. Review and adjust amounts to minimize drift, or escalate to an operator for approval before proceeding.`;
  } else {
    feedback = `${roundingCount} amount${roundingCount === 1 ? "" : "s"} will be rounded. Total rounding impact: ${totalRoundingImpact > 0 ? "+" : ""}${totalRoundingImpact.toFixed(STELLAR_ASSET_DECIMALS)} ${assetCode}. Review and confirm before submission.`;
  }

  return {
    isValid,
    roundingCount,
    totalRoundingImpact,
    hasExcessiveDrift,
    assetCode,
    totalCount: amounts.length,
    summaryMessage,
    feedback,
  };
}

// ---------------------------------------------------------------------------
// Exact decimal parsing shared by both validators
// ---------------------------------------------------------------------------

/**
 * Expands a finite number to a plain decimal string without rounding, using
 * its shortest round-trip representation: `1e-8` → `"0.00000001"`,
 * `1.5e21` → `"1500000000000000000000"`. Returns null for NaN and infinities.
 */
export function numberToPlainDecimal(value: number): string | null {
  if (!Number.isFinite(value)) return null;
  const text = String(value);
  const match = /^(-?)(\d+)(?:\.(\d+))?e([+-]\d+)$/i.exec(text);
  if (!match) return text;
  const [, sign, whole, fraction = "", exponentText] = match;
  const digits = `${whole}${fraction}`;
  const pointIndex = whole.length + Number(exponentText);
  let plain: string;
  if (pointIndex <= 0) {
    plain = `0.${"0".repeat(-pointIndex)}${digits}`;
  } else if (pointIndex >= digits.length) {
    plain = `${digits}${"0".repeat(pointIndex - digits.length)}`;
  } else {
    plain = `${digits.slice(0, pointIndex)}.${digits.slice(pointIndex)}`;
  }
  plain = plain.replace(/^0+(?=\d)/, "");
  if (plain.includes(".")) plain = plain.replace(/\.?0+$/, "");
  return `${sign}${plain}`;
}

/** Significant decimal places of a finite number (trailing zeros ignored). */
function countFractionDigits(value: number): number {
  const plain = numberToPlainDecimal(value) ?? "";
  const fraction = plain.split(".")[1] ?? "";
  return fraction.replace(/0+$/, "").length;
}

// ---------------------------------------------------------------------------
// Exact validation for entered amounts (#1143, #1144)
//
// `validateAssetAmountPrecision` above reports how a computed amount will be
// rounded. The functions below check an amount an operator typed: they work
// on strings and bigint base units, report a status per failure, enforce the
// signed 64-bit stroop maximum, and treat missing asset decimals as
// "precision unavailable" rather than assuming 7. Messages never contain
// the amount. See docs/ASSET_DECIMAL_PRECISION.md.
// ---------------------------------------------------------------------------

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

/**
 * Validates `amount` against an asset's decimal precision.
 *
 * Checks run in this order, and the first failure is returned:
 * empty → invalid format → negative → zero → precision unavailable →
 * too many decimals → exceeds maximum.
 *
 * Trailing zeros after the decimal point are not significant, so `1.50000000`
 * passes for a 7-decimal asset. Leading and trailing whitespace is ignored.
 * In strings, thousands separators, currency symbols, a leading `+`,
 * exponents and a bare leading or trailing dot (`.5`, `5.`) are rejected as
 * invalid format. Numbers are expanded exactly from their shortest
 * representation, so `1e-7` is checked as `0.0000001`.
 *
 * Pure: never throws and never mutates its inputs.
 *
 * @param amount   The amount as entered. Strings are preferred; finite
 *                 numbers are accepted.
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
  else if (typeof amount === "number") text = numberToPlainDecimal(amount);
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
