"use client";

import { useId } from "react";
import { AlertCircle, AlertTriangle, CheckCircle2, ShieldAlert } from "lucide-react";
import {
  summarizeRecipientPaymentPreferenceStatuses,
  validateRecipientPaymentPreferences,
  type RecipientPaymentPreference,
  type RecipientPaymentPreferenceStatus,
  type RecipientPaymentPreferenceValidation,
} from "@/lib/payroll/recipientPaymentPreferenceWarnings";

export interface RecipientPaymentPreferenceStatusPanelProps {
  /** Pre-validated recipient preference results, if already computed. */
  validations?: RecipientPaymentPreferenceValidation[];
  /**
   * Raw recipient payment preferences to validate when validations are not
   * provided. Pass `null` when they could not be loaded: the panel then shows
   * an unavailable state instead of an empty, "all clear" list (#1136).
   */
  preferences?: RecipientPaymentPreference[] | null;
  /** Company default asset used for mismatch checks. */
  companyDefaultAsset?: string;
  className?: string;
}

const STATUS_LABELS: Record<RecipientPaymentPreferenceStatus, string> = {
  active: "Active",
  pending_verification: "Pending verification",
  inactive: "Inactive",
  suspended: "Suspended",
  revoked: "Revoked",
  invalid: "Invalid",
};

const STATUS_BADGE_STYLES: Record<RecipientPaymentPreferenceStatus, string> = {
  active: "bg-emerald-100 text-emerald-800 border-emerald-200",
  pending_verification: "bg-amber-100 text-amber-800 border-amber-200",
  inactive: "bg-red-100 text-red-800 border-red-200",
  suspended: "bg-red-100 text-red-800 border-red-200",
  revoked: "bg-red-100 text-red-800 border-red-200",
  invalid: "bg-red-100 text-red-800 border-red-200",
};

/**
 * Displays recipient payment preference status validation results (#1135,
 * #1136). Recipients that block payment are listed before those with
 * warnings. Only renders privacy-safe operational status and guidance.
 */
export function RecipientPaymentPreferenceStatusPanel({
  validations,
  preferences,
  companyDefaultAsset,
  className = "",
}: RecipientPaymentPreferenceStatusPanelProps) {
  const headingId = useId();
  const unavailable = !validations && preferences === null;
  const results =
    validations ??
    validateRecipientPaymentPreferences(preferences ?? [], companyDefaultAsset);
  const summary = summarizeRecipientPaymentPreferenceStatuses(results);
  // Blocked recipients first, then warnings; stable within each group.
  const findings = results
    .filter((entry) => entry.warnings.length > 0)
    .sort((a, b) => Number(a.isValid) - Number(b.isValid));

  const hasBlocked = unavailable || summary.blockedCount > 0;
  const hasWarnings = summary.warningCount > 0;

  const containerStyle = hasBlocked
    ? "border-red-200 bg-red-50"
    : hasWarnings
      ? "border-amber-200 bg-amber-50"
      : "border-emerald-200 bg-emerald-50";

  return (
    <section
      role={hasBlocked ? "alert" : "status"}
      aria-labelledby={headingId}
      data-testid="recipient-payment-preference-status-panel"
      data-unavailable={unavailable ? "true" : undefined}
      data-blocked-count={summary.blockedCount}
      data-warning-count={summary.warningCount}
      className={`rounded-lg border p-4 space-y-3 ${containerStyle} ${className}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          {hasBlocked ? (
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-700" aria-hidden="true" />
          ) : hasWarnings ? (
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />
          )}
          <div>
            <h2
              id={headingId}
              className="text-sm font-semibold text-gray-900"
            >
              Recipient Payment Preference Status
            </h2>
            <p
              data-testid="recipient-preference-summary"
              className="mt-1 text-xs text-gray-700"
            >
              {unavailable
                ? "Recipient payment preferences could not be loaded. Reload the page before approving this payroll run."
                : summary.summaryMessage}
            </p>
          </div>
        </div>
        {!unavailable && (
          <span className="text-xs font-medium text-gray-600">
            {summary.validCount}/{summary.total} ready
          </span>
        )}
      </div>

      {findings.length > 0 && (
        <ul className="space-y-2" aria-label="Payment preference validation findings">
          {findings.map((entry, idx) => {
            const status: RecipientPaymentPreferenceStatus =
              entry.status ?? (entry.isValid ? "active" : "invalid");
            return (
              <li
                key={`${entry.recipientId}-${idx}`}
                data-testid={`preference-validation-item-${idx}`}
                className="rounded-md border border-current/10 bg-white/80 p-3 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${STATUS_BADGE_STYLES[status]}`}
                  >
                    {STATUS_LABELS[status]}
                  </span>
                </div>
                {entry.warnings.map((warning) => (
                  <div key={`${warning.code}-${warning.message}`} className="text-xs space-y-0.5">
                    <p className="font-medium text-gray-900">{warning.message}</p>
                    {warning.suggestedAction && (
                      <p className="text-gray-600">{warning.suggestedAction}</p>
                    )}
                  </div>
                ))}
              </li>
            );
          })}
        </ul>
      )}

      <div className="flex items-center gap-2 text-xs text-gray-500 border-t border-current/10 pt-2">
        <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Privacy safe: no salary, balance, or wallet address data exposed</span>
      </div>
    </section>
  );
}

export default RecipientPaymentPreferenceStatusPanel;
