/**
 * Asset decimal precision validation and feedback (#667, #544).
 *
 * Validates that asset amounts conform to Stellar's 7-decimal precision limit.
 * Provides privacy-safe feedback about amounts exceeding supported precision,
 * rounding behavior, and the financial impact of rounding (dust).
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

  // Count decimal places in the input.
  // Use toFixed to avoid scientific notation (1e-7 problem).
  let inputDecimals = 0;
  if (num !== Math.floor(num)) {
    // Has decimals: find the precision
    const scale = 10 ** 20; // Arbitrary high precision for detection
    inputDecimals =
      (Math.round(num * scale) / scale).toString().split(".")[1]?.length ?? 0;
  }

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
