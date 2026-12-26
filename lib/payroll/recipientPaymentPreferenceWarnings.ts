/**
 * Recipient payment preference status validation and warnings (#1077, #1135, #1136).
 *
 * Validates recipient payment preference status and configuration to prevent
 * misconfiguration, unintended asset disbursements, or operational errors.
 *
 * This module validates payment preference status and generates contextual warnings:
 * - Preferred asset/token mismatches with company defaults (`ASSET_MISMATCH`, info)
 * - Unverified payment preferences (`UNVERIFIED_PREFERENCE`, warning)
 * - Inactive payment preferences (`INACTIVE_PREFERENCE`, error — sets `isValid: false`)
 * - Missing fallback preferences (`MISSING_FALLBACK`, info)
 * - Non-standard settlement schedules (`NON_STANDARD_SCHEDULE`, info)
 * - Invalid input/status, missing or unsupported preferred assets, duplicate fallback
 *   assets, and invalid verification timestamps or settlement schedules
 *
 * Privacy: warnings sanitize recipient labels and identifiers (`privacySafeRecipientLabel`)
 * so emails, amounts, salary data, long keys, and wallet contents are never exposed.
 */

export type RecipientPaymentPreferenceStatus =
  | "active"
  | "pending_verification"
  | "inactive"
  | "suspended"
  | "revoked"
  | "invalid";

import { formatSupportedAssetsList, isSupportedAssetCode } from "@/lib/assets/supportedAssets";

export interface RecipientPaymentPreference {
  /** Recipient identifier or address. */
  id: string;
  /** Display label for the recipient. */
  label?: string;
  /** Explicit operational status of the payment preference. */
  status?: RecipientPaymentPreferenceStatus | string | null;
  /** Preferred asset or token for disbursement. */
  preferredAsset?: string;
  /** Whether this preference has been verified. */
  isVerified?: boolean;
  /** True if this preference is currently active/enabled. */
  isActive?: boolean;
  /** Fallback preference if primary fails. */
  fallbackAsset?: string;
  /** Custom settlement schedule preference, if any. */
  settlementSchedule?: "standard" | "accelerated" | "deferred" | "custom";
  /** Last verified timestamp. */
  verifiedAt?: string;
}

export type PaymentPreferenceWarningCode =
  | "INVALID_PREFERENCE_INPUT"
  | "INVALID_PREFERENCE_STATUS"
  | "MISSING_PREFERRED_ASSET"
  | "UNSUPPORTED_PREFERRED_ASSET"
  | "UNVERIFIED_PREFERENCE"
  | "INACTIVE_PREFERENCE"
  | "MISSING_FALLBACK"
  | "DUPLICATE_FALLBACK_ASSET"
  | "INVALID_VERIFICATION_TIMESTAMP"
  | "INVALID_SETTLEMENT_SCHEDULE"
  | "NON_STANDARD_SCHEDULE"
  | "ASSET_MISMATCH";

export interface PaymentPreferenceWarning {
  code: PaymentPreferenceWarningCode;
  level: "warning" | "error" | "info";
  /** Human-readable warning message, privacy-safe. */
  message: string;
  /** Suggested action to resolve the warning. */
  suggestedAction?: string;
}

export interface RecipientPaymentPreferenceValidation {
  /** Recipient identifier. */
  recipientId: string;
  /** Evaluated status of the payment preference. */
  status?: RecipientPaymentPreferenceStatus;
  /** Whether the preferences pass validation. */
  isValid: boolean;
  /** List of warnings or errors found. */
  warnings: PaymentPreferenceWarning[];
  /** Timestamp of the validation. */
  validatedAt: string;
}

export interface RecipientPaymentPreferenceStatusSummary {
  total: number;
  validCount: number;
  warningCount: number;
  blockedCount: number;
  byStatus: Record<RecipientPaymentPreferenceStatus, number>;
  summaryMessage: string;
}

const VALID_PREFERENCE_STATUSES = new Set<string>([
  "active",
  "pending_verification",
  "inactive",
  "suspended",
  "revoked",
]);

const VALID_SETTLEMENT_SCHEDULES = new Set<string>([
  "standard",
  "accelerated",
  "deferred",
  "custom",
]);

function privacySafeRecipientLabel(
  preference: Partial<RecipientPaymentPreference> | null | undefined,
): string {
  const label = typeof preference?.label === "string" ? preference.label.trim() : "";
  if (label && !/[@$]/.test(label) && !/\d{4,}/.test(label) && label.length <= 64) {
    return label;
  }
  const id = typeof preference?.id === "string" ? preference.id.trim() : "";
  if (id && id.length <= 64 && !/^[A-Z][A-Z0-9]{39,}$/.test(id) && !/^[a-zA-Z0-9_-]{24,}$/.test(id)) {
    return id;
  }
  return "Recipient";
}

function privacySafeAssetCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (/^[A-Za-z0-9._-]{1,16}$/.test(trimmed) && !/[@$]/.test(trimmed)) {
    return trimmed;
  }
  return "configured asset";
}

function resolveEvaluatedStatus(
  explicitStatus: string | null,
  hasValidExplicitStatus: boolean,
  hasStructuralError: boolean,
  isActive: boolean | undefined,
  isVerified: boolean | undefined,
): RecipientPaymentPreferenceStatus {
  if (hasStructuralError || (explicitStatus !== null && !hasValidExplicitStatus)) {
    return "invalid";
  }
  if (explicitStatus === "suspended" || explicitStatus === "revoked") {
    return explicitStatus;
  }
  if (explicitStatus === "inactive" || isActive === false) {
    return "inactive";
  }
  if (explicitStatus === "pending_verification" || isVerified === false) {
    return "pending_verification";
  }
  return "active";
}

/**
 * Validates a recipient's payment preferences and status, surfacing contextual warnings.
 * Returns `isValid: false` when any warning has `level: "error"` (e.g. `INACTIVE_PREFERENCE`).
 *
 * @param preference The recipient's payment preference configuration.
 * @param companyDefaultAsset The company's default or primary asset for comparison.
 * @param now Reference epoch ms timestamp for verification timestamp validation.
 * @returns Validation result with evaluated status, warnings, and an ISO `validatedAt` timestamp.
 */
export function validateRecipientPaymentPreference(
  preference: RecipientPaymentPreference,
  companyDefaultAsset?: string,
  now: number = Date.now(),
): RecipientPaymentPreferenceValidation {
  const validatedAt = new Date(now).toISOString();

  if (!preference || typeof preference !== "object" || typeof preference.id !== "string" || !preference.id.trim()) {
    return {
      recipientId:
        preference && typeof preference.id === "string" && preference.id.trim()
          ? preference.id.trim()
          : "unknown",
      status: "invalid",
      isValid: false,
      warnings: [
        {
          code: "INVALID_PREFERENCE_INPUT",
          level: "error",
          message: "Recipient payment preference record is missing required identification.",
          suggestedAction: "Provide a valid recipient payment preference entry before running payroll.",
        },
      ],
      validatedAt,
    };
  }

  const warnings: PaymentPreferenceWarning[] = [];
  const recipientLabel = privacySafeRecipientLabel(preference);
  const rawPreferredAsset =
    typeof preference.preferredAsset === "string" ? preference.preferredAsset.trim() : "";
  const safePreferredAsset = privacySafeAssetCode(rawPreferredAsset);
  const rawFallbackAsset =
    typeof preference.fallbackAsset === "string" ? preference.fallbackAsset.trim() : "";
  const safeFallbackAsset = privacySafeAssetCode(rawFallbackAsset);
  const safeCompanyDefault = privacySafeAssetCode(companyDefaultAsset);

  const hasExplicitStatus =
    preference.status !== undefined && preference.status !== null;
  const normalizedExplicitStatus =
    typeof preference.status === "string" ? preference.status.trim().toLowerCase() : null;
  const hasValidExplicitStatus =
    normalizedExplicitStatus !== null && VALID_PREFERENCE_STATUSES.has(normalizedExplicitStatus);

  let hasStructuralError = false;

  if (hasExplicitStatus) {
    if (!hasValidExplicitStatus) {
      hasStructuralError = true;
      warnings.push({
        code: "INVALID_PREFERENCE_STATUS",
        level: "error",
        message: `${recipientLabel}'s payment preference has an unrecognized status.`,
        suggestedAction: "Set the payment preference status to a supported lifecycle state.",
      });
    } else if (
      normalizedExplicitStatus === "suspended" ||
      normalizedExplicitStatus === "revoked"
    ) {
      warnings.push({
        code: "INVALID_PREFERENCE_STATUS",
        level: "error",
        message: `${recipientLabel}'s payment preference is ${normalizedExplicitStatus} and cannot receive payouts.`,
        suggestedAction: "Restore or replace the recipient's payment preference before disbursement.",
      });
    } else if (
      normalizedExplicitStatus === "active" &&
      (preference.isActive === false || preference.isVerified === false)
    ) {
      hasStructuralError = true;
      warnings.push({
        code: "INVALID_PREFERENCE_STATUS",
        level: "error",
        message: `${recipientLabel}'s active payment preference status conflicts with its verification or active state.`,
        suggestedAction: "Reconcile the preference status flags and verify the configuration.",
      });
    } else if (
      normalizedExplicitStatus === "inactive" &&
      preference.isActive !== false
    ) {
      warnings.push({
        code: "INACTIVE_PREFERENCE",
        level: "error",
        message: `${recipientLabel}'s payment preference is inactive. Payments will not be processed.`,
        suggestedAction: "Activate the payment preference or select a different one.",
      });
    } else if (
      normalizedExplicitStatus === "pending_verification" &&
      preference.isVerified !== false
    ) {
      warnings.push({
        code: "UNVERIFIED_PREFERENCE",
        level: "warning",
        message: `${recipientLabel}'s payment preference is awaiting verification. Verification ensures the asset or account is correct.`,
        suggestedAction: "Verify the payment preference in recipient settings.",
      });
    }
  }

  const hasBlankPreferredAsset =
    preference.preferredAsset !== undefined && rawPreferredAsset.length === 0;
  const requiresPreferredAsset =
    normalizedExplicitStatus === "active" || preference.isActive === true;

  if (hasBlankPreferredAsset || (requiresPreferredAsset && !rawPreferredAsset)) {
    hasStructuralError = true;
    warnings.push({
      code: "MISSING_PREFERRED_ASSET",
      level: "error",
      message: `${recipientLabel} does not have a valid preferred payout asset configured.`,
      suggestedAction: "Configure a supported preferred payout asset for this recipient.",
    });
  }

  // #1136: a preferred asset outside the supported payroll allowlist cannot
  // be disbursed. The entered code is not echoed; the supported list is.
  if (rawPreferredAsset && !isSupportedAssetCode(rawPreferredAsset)) {
    hasStructuralError = true;
    warnings.push({
      code: "UNSUPPORTED_PREFERRED_ASSET",
      level: "error",
      message: `${recipientLabel}'s preferred payout asset is not a supported payroll asset (${formatSupportedAssetsList()}).`,
      suggestedAction: "Update the preference to a supported asset before running payroll.",
    });
  }

  if (rawPreferredAsset && preference.isVerified === false) {
    warnings.push({
      code: "UNVERIFIED_PREFERENCE",
      level: "warning",
      message: `${recipientLabel}'s payment preference has not been verified. Verification ensures the asset or account is correct.`,
      suggestedAction: "Verify the payment preference in recipient settings.",
    });
  }

  if (rawPreferredAsset && preference.isActive === false) {
    warnings.push({
      code: "INACTIVE_PREFERENCE",
      level: "error",
      message: `${recipientLabel}'s payment preference is inactive. Payments will not be processed.`,
      suggestedAction: "Activate the payment preference or select a different one.",
    });
  }

  if (rawPreferredAsset && !rawFallbackAsset) {
    warnings.push({
      code: "MISSING_FALLBACK",
      level: "info",
      message: `${recipientLabel} has no fallback payment preference configured.`,
      suggestedAction: "Add a fallback preference to handle primary asset failures.",
    });
  }

  if (
    rawPreferredAsset &&
    rawFallbackAsset &&
    rawPreferredAsset.toUpperCase() === rawFallbackAsset.toUpperCase()
  ) {
    warnings.push({
      code: "DUPLICATE_FALLBACK_ASSET",
      level: "warning",
      message: `${recipientLabel}'s fallback asset (${safeFallbackAsset}) matches the primary preferred asset.`,
      suggestedAction: "Choose a distinct fallback asset or remove the redundant fallback.",
    });
  }

  if (preference.verifiedAt !== undefined) {
    const parsedVerifiedAt =
      typeof preference.verifiedAt === "string" ? Date.parse(preference.verifiedAt) : Number.NaN;
    if (
      typeof preference.verifiedAt !== "string" ||
      !preference.verifiedAt.trim() ||
      !Number.isFinite(parsedVerifiedAt) ||
      parsedVerifiedAt > now
    ) {
      hasStructuralError = true;
      warnings.push({
        code: "INVALID_VERIFICATION_TIMESTAMP",
        level: "error",
        message: `${recipientLabel}'s payment preference verification timestamp is invalid.`,
        suggestedAction: "Re-verify the recipient's payment preference to record a valid timestamp.",
      });
    }
  }

  if (preference.settlementSchedule !== undefined) {
    const schedule =
      typeof preference.settlementSchedule === "string"
        ? preference.settlementSchedule.trim()
        : "";
    if (!VALID_SETTLEMENT_SCHEDULES.has(schedule)) {
      hasStructuralError = true;
      warnings.push({
        code: "INVALID_SETTLEMENT_SCHEDULE",
        level: "error",
        message: `${recipientLabel}'s settlement schedule is not recognized.`,
        suggestedAction: "Select standard, accelerated, deferred, or custom settlement schedule.",
      });
    } else if (schedule !== "standard") {
      warnings.push({
        code: "NON_STANDARD_SCHEDULE",
        level: "info",
        message: `${recipientLabel} has a non-standard settlement schedule: ${schedule}.`,
        suggestedAction:
          "Verify the custom schedule aligns with payroll policy and recipient needs.",
      });
    }
  }

  if (
    safeCompanyDefault &&
    safePreferredAsset &&
    rawPreferredAsset.toUpperCase() !== (companyDefaultAsset?.trim().toUpperCase() ?? "")
  ) {
    warnings.push({
      code: "ASSET_MISMATCH",
      level: "info",
      message: `${recipientLabel}'s preferred asset (${safePreferredAsset}) differs from the company default (${safeCompanyDefault}).`,
      suggestedAction:
        "Confirm this is intentional, or update to use the company default asset.",
    });
  }

  const status = resolveEvaluatedStatus(
    normalizedExplicitStatus,
    hasValidExplicitStatus,
    hasStructuralError,
    preference.isActive,
    preference.isVerified,
  );

  return {
    recipientId: preference.id,
    status,
    isValid: warnings.every((w) => w.level !== "error"),
    warnings,
    validatedAt,
  };
}

/**
 * Validates recipient payment preference status with optional reference time.
 */
export function validateRecipientPaymentPreferenceStatus(
  preference: RecipientPaymentPreference,
  companyDefaultAsset?: string,
  now: number = Date.now(),
): RecipientPaymentPreferenceValidation {
  return validateRecipientPaymentPreference(preference, companyDefaultAsset, now);
}

/**
 * Batch validates payment preferences for multiple recipients.
 *
 * @param preferences Array of recipient payment preferences.
 * @param companyDefaultAsset Company's default asset for comparison.
 * @returns Array of validation results.
 */
export function validateRecipientPaymentPreferences(
  preferences: RecipientPaymentPreference[],
  companyDefaultAsset?: string,
  now: number = Date.now(),
): RecipientPaymentPreferenceValidation[] {
  return preferences.map((pref) =>
    validateRecipientPaymentPreference(pref, companyDefaultAsset, now),
  );
}

/**
 * Filters validation results to show only entries with warnings.
 *
 * @param validations Array of validation results.
 * @returns Filtered array containing only validations with warnings.
 */
export function filterPreferencesWithWarnings(
  validations: RecipientPaymentPreferenceValidation[],
): RecipientPaymentPreferenceValidation[] {
  return validations.filter((v) => v.warnings.length > 0);
}

/**
 * Gets critical warnings (errors) from a list of validations.
 *
 * @param validations Array of validation results.
 * @returns Array of validations with error-level warnings only.
 */
export function getCriticalPreferenceWarnings(
  validations: RecipientPaymentPreferenceValidation[],
): RecipientPaymentPreferenceValidation[] {
  return validations.filter((v) => v.warnings.some((w) => w.level === "error"));
}

/**
 * Summarizes recipient payment preference validation statuses without exposing
 * individual identities, amounts, or addresses.
 */
export function summarizeRecipientPaymentPreferenceStatuses(
  validations: readonly RecipientPaymentPreferenceValidation[],
): RecipientPaymentPreferenceStatusSummary {
  const byStatus: Record<RecipientPaymentPreferenceStatus, number> = {
    active: 0,
    pending_verification: 0,
    inactive: 0,
    suspended: 0,
    revoked: 0,
    invalid: 0,
  };

  let validCount = 0;
  let warningCount = 0;
  let blockedCount = 0;

  for (const entry of validations) {
    const status: RecipientPaymentPreferenceStatus =
      entry.status ?? (entry.isValid ? "active" : "invalid");
    byStatus[status] = (byStatus[status] ?? 0) + 1;

    if (!entry.isValid) {
      blockedCount += 1;
    } else if (entry.warnings.some((w) => w.level === "warning")) {
      warningCount += 1;
    } else {
      validCount += 1;
    }
  }

  let summaryMessage = "No recipient payment preferences to validate.";
  if (validations.length > 0) {
    if (blockedCount > 0) {
      summaryMessage = `${blockedCount} recipient payment preference${blockedCount === 1 ? "" : "s"} blocked due to inactive, suspended, revoked, or invalid status.`;
    } else if (warningCount > 0) {
      summaryMessage = `${warningCount} recipient payment preference${warningCount === 1 ? "" : "s"} require verification or review.`;
    } else {
      summaryMessage = `All ${validations.length} recipient payment preference${validations.length === 1 ? "" : "s"} are valid.`;
    }
  }

  return {
    total: validations.length,
    validCount,
    warningCount,
    blockedCount,
    byStatus,
    summaryMessage,
  };
}

/**
 * Demo preferences for the payroll review page (#1136), keyed by mock
 * employee ids. No labels, so only the opaque ids can appear in messages.
 */
export const MOCK_RECIPIENT_PAYMENT_PREFERENCES: RecipientPaymentPreference[] = [
  { id: "emp_001", preferredAsset: "USDC", isVerified: true, isActive: true, fallbackAsset: "XLM" },
  { id: "emp_002", preferredAsset: "USDC", isVerified: false, isActive: true, fallbackAsset: "XLM" },
  { id: "emp_003", preferredAsset: "EURC", isVerified: true, isActive: true, fallbackAsset: "USDC" },
  { id: "emp_004", isActive: true },
  { id: "emp_005", preferredAsset: "USDC", isVerified: true, isActive: false, fallbackAsset: "XLM" },
];
