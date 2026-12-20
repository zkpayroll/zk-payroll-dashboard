/**
 * Recipient payment preference status (#1136).
 *
 * Derives a single display status per recipient from their payment
 * preference, so the payroll review flow can show at a glance whether each
 * recipient can be paid as configured. Builds on
 * `validateRecipientPaymentPreference` (#1077): the warnings module stays the
 * source of the informational notes (missing fallback, non-standard schedule,
 * asset mismatch); this module decides the headline status.
 *
 * Status priority (first match wins):
 * unavailable → missing → inactive → unsupported_asset → unverified → configured.
 *
 * Privacy: status messages never contain recipient labels, ids, amounts,
 * wallet addresses or the raw preferred asset. Only static copy and the
 * supported asset list are used. `recipientLabel` goes through the same
 * privacy-safe label rules as the warnings module.
 */

import {
  privacySafeRecipientLabel,
  validateRecipientPaymentPreference,
  type PaymentPreferenceWarningCode,
  type RecipientPaymentPreference,
} from "./recipientPaymentPreferenceWarnings";
import { formatSupportedAssetsList, isSupportedAssetCode } from "@/lib/assets/supportedAssets";

export type RecipientPaymentPreferenceStatusCode =
  /** Active, verified, supported preferred asset. */
  | "configured"
  /** Preferred asset set but verification is not confirmed. */
  | "unverified"
  /** Preference switched off; payments will not be processed. */
  | "inactive"
  /** No preferred asset on record. */
  | "missing"
  /** Preferred asset is not on the supported payroll allowlist. */
  | "unsupported_asset"
  /** Preference data could not be loaded or is malformed. */
  | "unavailable";

export type RecipientPaymentPreferenceTone = "success" | "warning" | "error" | "neutral";

export interface RecipientPaymentPreferenceStatus {
  /** Recipient id when the record had a usable one, otherwise null. */
  recipientId: string | null;
  /** Privacy-safe display label ("Recipient" when nothing safe is available). */
  recipientLabel: string;
  status: RecipientPaymentPreferenceStatusCode;
  /** Short badge text. */
  label: string;
  tone: RecipientPaymentPreferenceTone;
  /** Privacy-safe explanation. Never includes the recipient or the asset entered. */
  message: string;
  /** What the operator should do next, or null when nothing is needed. */
  suggestedAction: string | null;
  /** True when payroll should not pay this recipient until it is resolved. */
  blocksPayment: boolean;
  /**
   * Informational warning codes from `validateRecipientPaymentPreference`
   * (MISSING_FALLBACK, NON_STANDARD_SCHEDULE, ASSET_MISMATCH). Empty unless
   * a preferred asset is set.
   */
  notes: PaymentPreferenceWarningCode[];
}

export interface RecipientPaymentPreferenceStatusOptions {
  /** Company default asset; used for the asset-mismatch note and missing preferences. */
  companyDefaultAsset?: string | null;
}

export const RECIPIENT_PAYMENT_PREFERENCE_STATUS_LABELS: Record<
  RecipientPaymentPreferenceStatusCode,
  string
> = {
  configured: "Configured",
  unverified: "Unverified",
  inactive: "Inactive",
  missing: "Not set",
  unsupported_asset: "Unsupported asset",
  unavailable: "Unavailable",
};

/** Static, privacy-safe copy for each informational note. */
export const RECIPIENT_PAYMENT_PREFERENCE_NOTE_LABELS: Partial<
  Record<PaymentPreferenceWarningCode, string>
> = {
  MISSING_FALLBACK: "No fallback asset",
  NON_STANDARD_SCHEDULE: "Non-standard settlement schedule",
  ASSET_MISMATCH: "Differs from company default asset",
};

const INFO_NOTE_CODES = new Set<PaymentPreferenceWarningCode>([
  "MISSING_FALLBACK",
  "NON_STANDARD_SCHEDULE",
  "ASSET_MISMATCH",
]);

const SETTLEMENT_SCHEDULES = new Set(["standard", "accelerated", "deferred", "custom"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function optionalString(value: unknown): value is string | undefined {
  return value === undefined || typeof value === "string";
}

function optionalBoolean(value: unknown): value is boolean | undefined {
  return value === undefined || typeof value === "boolean";
}

/** Narrows untrusted data to a preference, or null when it is malformed. */
function toPreference(raw: unknown): RecipientPaymentPreference | null {
  if (!isRecord(raw)) return null;
  const { id, label, preferredAsset, isVerified, isActive, fallbackAsset, settlementSchedule, verifiedAt } =
    raw;
  if (typeof id !== "string" || id.trim() === "") return null;
  if (
    !optionalString(label) ||
    !optionalString(preferredAsset) ||
    !optionalString(fallbackAsset) ||
    !optionalString(verifiedAt) ||
    !optionalBoolean(isVerified) ||
    !optionalBoolean(isActive)
  ) {
    return null;
  }
  if (settlementSchedule !== undefined && !SETTLEMENT_SCHEDULES.has(settlementSchedule as string)) {
    return null;
  }
  return {
    id,
    label,
    preferredAsset,
    isVerified,
    isActive,
    fallbackAsset,
    settlementSchedule: settlementSchedule as RecipientPaymentPreference["settlementSchedule"],
    verifiedAt,
  };
}

function status(
  base: Pick<RecipientPaymentPreferenceStatus, "recipientId" | "recipientLabel" | "notes">,
  code: RecipientPaymentPreferenceStatusCode,
  tone: RecipientPaymentPreferenceTone,
  message: string,
  suggestedAction: string | null,
  blocksPayment: boolean,
): RecipientPaymentPreferenceStatus {
  return {
    ...base,
    status: code,
    label: RECIPIENT_PAYMENT_PREFERENCE_STATUS_LABELS[code],
    tone,
    message,
    suggestedAction,
    blocksPayment,
  };
}

/**
 * Derives the display status for one recipient's payment preference.
 *
 * Verification must be explicitly `true` to count as verified: a missing
 * `isVerified` is shown as unverified, because the dashboard should not claim
 * a check it has no record of. `isActive` is treated as active unless it is
 * explicitly `false`, matching the warnings module.
 *
 * A missing preference blocks payment only when there is no company default
 * asset to fall back to.
 *
 * Pure: never throws and never mutates its input.
 */
export function deriveRecipientPaymentPreferenceStatus(
  raw: unknown,
  options: RecipientPaymentPreferenceStatusOptions = {},
): RecipientPaymentPreferenceStatus {
  const preference = toPreference(raw);
  if (!preference) {
    return status(
      { recipientId: null, recipientLabel: "Recipient", notes: [] },
      "unavailable",
      "neutral",
      "Payment preference details are unavailable or incomplete, so this recipient's payout asset can't be confirmed.",
      "Reload recipient details. If this persists, review the recipient's payment settings.",
      true,
    );
  }

  const base = {
    recipientId: preference.id,
    recipientLabel: privacySafeRecipientLabel(preference),
    notes: [] as PaymentPreferenceWarningCode[],
  };
  const preferredAsset = preference.preferredAsset?.trim() ?? "";
  const defaultAsset = options.companyDefaultAsset?.trim() || undefined;

  if (!preferredAsset) {
    return defaultAsset
      ? status(
          base,
          "missing",
          "warning",
          "No payment preference is set. Payments will use the company default asset.",
          "Ask the recipient to confirm a preferred asset, or confirm the company default is intended.",
          false,
        )
      : status(
          base,
          "missing",
          "error",
          "No payment preference is set and there is no company default asset, so the payout asset is unknown.",
          "Set a preferred asset for this recipient or configure a company default asset.",
          true,
        );
  }

  base.notes = validateRecipientPaymentPreference(
    { ...preference, preferredAsset },
    defaultAsset,
  )
    .warnings.map((w) => w.code)
    .filter((code) => INFO_NOTE_CODES.has(code));

  if (preference.isActive === false) {
    return status(
      base,
      "inactive",
      "error",
      "The payment preference is inactive. Payments to this recipient will not be processed.",
      "Activate the payment preference or select a different one.",
      true,
    );
  }

  if (!isSupportedAssetCode(preferredAsset)) {
    return status(
      base,
      "unsupported_asset",
      "error",
      `The preferred asset is not a supported payroll asset. Supported assets: ${formatSupportedAssetsList()}.`,
      "Update the preference to a supported asset before running payroll.",
      true,
    );
  }

  if (preference.isVerified !== true) {
    return status(
      base,
      "unverified",
      "warning",
      "The payment preference has not been verified.",
      "Verify the payment preference in recipient settings.",
      false,
    );
  }

  return status(
    base,
    "configured",
    "success",
    "The payment preference is active, verified and uses a supported asset.",
    null,
    false,
  );
}

export interface RecipientPaymentPreferenceStatusSummary {
  total: number;
  counts: Record<RecipientPaymentPreferenceStatusCode, number>;
  /** Recipients whose status blocks payment. */
  blockingCount: number;
  /** True when there is at least one recipient and none is blocked. */
  readyForPayroll: boolean;
}

/** Derives statuses for a list. A non-array input yields an empty list. */
export function deriveRecipientPaymentPreferenceStatuses(
  raw: unknown,
  options: RecipientPaymentPreferenceStatusOptions = {},
): RecipientPaymentPreferenceStatus[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((entry) => deriveRecipientPaymentPreferenceStatus(entry, options));
}

/** Counts statuses for a summary line. */
export function summarizeRecipientPaymentPreferenceStatuses(
  statuses: readonly RecipientPaymentPreferenceStatus[],
): RecipientPaymentPreferenceStatusSummary {
  const counts: Record<RecipientPaymentPreferenceStatusCode, number> = {
    configured: 0,
    unverified: 0,
    inactive: 0,
    missing: 0,
    unsupported_asset: 0,
    unavailable: 0,
  };
  let blockingCount = 0;
  for (const s of statuses) {
    counts[s.status] += 1;
    if (s.blocksPayment) blockingCount += 1;
  }
  return {
    total: statuses.length,
    counts,
    blockingCount,
    readyForPayroll: statuses.length > 0 && blockingCount === 0,
  };
}

/**
 * Demo preferences for the payroll review page, keyed by mock employee ids.
 * No labels, so only the opaque ids are displayed.
 */
export const MOCK_RECIPIENT_PAYMENT_PREFERENCES: RecipientPaymentPreference[] = [
  { id: "emp_001", preferredAsset: "USDC", isVerified: true, isActive: true, fallbackAsset: "XLM" },
  { id: "emp_002", preferredAsset: "USDC", isVerified: false, isActive: true, fallbackAsset: "XLM" },
  { id: "emp_003", preferredAsset: "EURC", isVerified: true, isActive: true },
  { id: "emp_004", isActive: true },
  { id: "emp_005", preferredAsset: "USDC", isVerified: true, isActive: false, fallbackAsset: "XLM" },
];
