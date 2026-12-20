/**
 * Recipient payment preference warnings (#1077).
 *
 * When recipients have unusual or risky payment preferences configured, the
 * dashboard must surface warnings to prevent misconfiguration, unintended
 * asset disbursements, or operational errors.
 *
 * This module validates payment preference status and generates contextual warnings:
 * - Preferred asset/token mismatches with company defaults (`ASSET_MISMATCH`, info)
 * - Unverified payment preferences (`UNVERIFIED_PREFERENCE`, warning)
 * - Inactive payment preferences (`INACTIVE_PREFERENCE`, error — sets `isValid: false`)
 * - Missing fallback preferences (`MISSING_FALLBACK`, info)
 * - Non-standard settlement schedules (`NON_STANDARD_SCHEDULE`, info)
 *
 * Privacy: warnings sanitize recipient labels and identifiers (`privacySafeRecipientLabel`)
 * so emails, amounts, long keys, and wallet contents are never exposed.
 */

export interface RecipientPaymentPreference {
  /** Recipient identifier or address. */
  id: string;
  /** Display label for the recipient. */
  label?: string;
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
  | "UNVERIFIED_PREFERENCE"
  | "INACTIVE_PREFERENCE"
  | "MISSING_FALLBACK"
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
  /** Whether the preferences pass validation. */
  isValid: boolean;
  /** List of warnings or errors found. */
  warnings: PaymentPreferenceWarning[];
  /** Timestamp of the validation. */
  validatedAt: string;
}

function privacySafeRecipientLabel(preference: RecipientPaymentPreference): string {
  const label = preference.label?.trim();
  if (label && !/[@$]/.test(label) && !/\d{4,}/.test(label) && label.length <= 64) {
    return label;
  }
  const id = preference.id?.trim();
  if (id && id.length <= 64 && !/^[A-Z][A-Z0-9]{39,}$/.test(id) && !/^[a-zA-Z0-9_-]{24,}$/.test(id)) {
    return id;
  }
  return "Recipient";
}

/**
 * Validates a recipient's payment preferences and surfaces contextual warnings.
 * Returns `isValid: false` when any warning has `level: "error"` (e.g. `INACTIVE_PREFERENCE`).
 *
 * @param preference The recipient's payment preference configuration.
 * @param companyDefaultAsset The company's default or primary asset for comparison.
 * @returns Validation result with warnings and an ISO `validatedAt` timestamp.
 */
export function validateRecipientPaymentPreference(
  preference: RecipientPaymentPreference,
  companyDefaultAsset?: string,
): RecipientPaymentPreferenceValidation {
  const warnings: PaymentPreferenceWarning[] = [];
  const recipientLabel = privacySafeRecipientLabel(preference);

  // Check if preference is verified
  if (preference.preferredAsset && preference.isVerified === false) {
    warnings.push({
      code: "UNVERIFIED_PREFERENCE",
      level: "warning",
      message: `${recipientLabel}'s payment preference has not been verified. Verification ensures the asset or account is correct.`,
      suggestedAction: "Verify the payment preference in recipient settings.",
    });
  }

  // Check if preference is active
  if (preference.preferredAsset && preference.isActive === false) {
    warnings.push({
      code: "INACTIVE_PREFERENCE",
      level: "error",
      message: `${recipientLabel}'s payment preference is inactive. Payments will not be processed.`,
      suggestedAction: "Activate the payment preference or select a different one.",
    });
  }

  // Check for missing fallback
  if (preference.preferredAsset && !preference.fallbackAsset) {
    warnings.push({
      code: "MISSING_FALLBACK",
      level: "info",
      message: `${recipientLabel} has no fallback payment preference configured.`,
      suggestedAction: "Add a fallback preference to handle primary asset failures.",
    });
  }

  // Check for non-standard schedule
  if (preference.settlementSchedule && preference.settlementSchedule !== "standard") {
    warnings.push({
      code: "NON_STANDARD_SCHEDULE",
      level: "info",
      message: `${recipientLabel} has a non-standard settlement schedule: ${preference.settlementSchedule}.`,
      suggestedAction:
        "Verify the custom schedule aligns with payroll policy and recipient needs.",
    });
  }

  // Check for asset mismatch with company default
  if (
    companyDefaultAsset &&
    preference.preferredAsset &&
    preference.preferredAsset !== companyDefaultAsset
  ) {
    warnings.push({
      code: "ASSET_MISMATCH",
      level: "info",
      message: `${recipientLabel}'s preferred asset (${preference.preferredAsset}) differs from the company default (${companyDefaultAsset}).`,
      suggestedAction:
        "Confirm this is intentional, or update to use the company default asset.",
    });
  }

  return {
    recipientId: preference.id,
    isValid: warnings.every((w) => w.level !== "error"),
    warnings,
    validatedAt: new Date().toISOString(),
  };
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
): RecipientPaymentPreferenceValidation[] {
  return preferences.map((pref) =>
    validateRecipientPaymentPreference(pref, companyDefaultAsset),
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
