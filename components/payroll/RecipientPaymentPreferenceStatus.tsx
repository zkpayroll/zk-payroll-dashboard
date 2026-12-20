"use client";

import { useId, useMemo } from "react";
import { AlertCircle, AlertTriangle, CheckCircle2, HelpCircle } from "lucide-react";
import {
  RECIPIENT_PAYMENT_PREFERENCE_NOTE_LABELS,
  deriveRecipientPaymentPreferenceStatuses,
  summarizeRecipientPaymentPreferenceStatuses,
  type RecipientPaymentPreferenceStatus,
  type RecipientPaymentPreferenceTone,
} from "@/lib/payroll/recipientPaymentPreferenceStatus";

const TONE_STYLES: Record<
  RecipientPaymentPreferenceTone,
  { badge: string; Icon: typeof CheckCircle2 }
> = {
  success: { badge: "bg-green-50 text-green-800 border-green-200", Icon: CheckCircle2 },
  warning: { badge: "bg-amber-50 text-amber-800 border-amber-200", Icon: AlertTriangle },
  error: { badge: "bg-red-50 text-red-800 border-red-200", Icon: AlertCircle },
  neutral: { badge: "bg-gray-100 text-gray-700 border-gray-200", Icon: HelpCircle },
};

export interface RecipientPaymentPreferenceStatusBadgeProps {
  status: RecipientPaymentPreferenceStatus;
  className?: string;
}

/**
 * Compact status badge (#1136). Icon plus text label, so the status never
 * depends on colour alone.
 */
export function RecipientPaymentPreferenceStatusBadge({
  status,
  className = "",
}: RecipientPaymentPreferenceStatusBadgeProps) {
  const { badge, Icon } = TONE_STYLES[status.tone];
  return (
    <span
      data-testid="recipient-payment-preference-badge"
      data-status={status.status}
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium ${badge} ${className}`.trim()}
    >
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      {status.label}
    </span>
  );
}

export interface RecipientPaymentPreferenceStatusPanelProps {
  /**
   * Raw preferences from the API or store. `null`/`undefined` means they could
   * not be loaded, which is shown as an unavailable state, not as an empty list.
   */
  preferences: unknown;
  companyDefaultAsset?: string | null;
  className?: string;
}

/**
 * Lists each recipient's payment preference status for payroll review
 * (#1136). Recipients that block payment are listed first.
 *
 * Privacy: shows only the privacy-safe recipient label, the status and static
 * copy. Never shows amounts, wallet addresses or the raw preferred asset.
 */
export function RecipientPaymentPreferenceStatusPanel({
  preferences,
  companyDefaultAsset,
  className = "",
}: RecipientPaymentPreferenceStatusPanelProps) {
  const headingId = useId();
  const loaded = Array.isArray(preferences);
  const statuses = useMemo(
    () =>
      deriveRecipientPaymentPreferenceStatuses(preferences, { companyDefaultAsset }).sort(
        (a, b) => Number(b.blocksPayment) - Number(a.blocksPayment),
      ),
    [preferences, companyDefaultAsset],
  );
  const summary = summarizeRecipientPaymentPreferenceStatuses(statuses);

  let summaryText: string;
  if (!loaded) {
    summaryText =
      "Payment preferences could not be loaded. Reload the page before approving this payroll run.";
  } else if (summary.total === 0) {
    summaryText = "No recipients to check.";
  } else if (summary.blockingCount > 0) {
    summaryText = `${summary.blockingCount} of ${summary.total} recipients need attention before they can be paid.`;
  } else {
    const warnings = summary.counts.unverified + summary.counts.missing;
    summaryText =
      warnings > 0
        ? `All ${summary.total} recipients can be paid; ${warnings} ${warnings === 1 ? "has a warning" : "have warnings"}.`
        : `All ${summary.total} recipients have a configured payment preference.`;
  }
  const isProblem = !loaded || summary.blockingCount > 0;

  return (
    <section
      aria-labelledby={headingId}
      data-testid="recipient-payment-preference-panel"
      data-ready={summary.readyForPayroll ? "true" : "false"}
      className={`rounded-lg border border-gray-200 bg-white p-4 space-y-3 ${className}`.trim()}
    >
      <h2 id={headingId} className="text-sm font-semibold text-gray-900">
        Recipient payment preferences
      </h2>
      <p
        role={isProblem ? "alert" : "status"}
        data-testid="recipient-payment-preference-summary"
        className={`text-sm ${isProblem ? "text-red-700" : "text-gray-700"}`}
      >
        {summaryText}
      </p>

      {statuses.length > 0 && (
        <ul className="divide-y divide-gray-100" aria-label="Payment preference status by recipient">
          {statuses.map((s, index) => (
            <li
              key={s.recipientId ?? `unavailable-${index}`}
              data-testid="recipient-payment-preference-row"
              data-status={s.status}
              className="flex flex-col gap-1 py-2 sm:flex-row sm:items-start sm:justify-between"
            >
              <div className="min-w-0">
                <p className="text-sm font-medium text-gray-900">{s.recipientLabel}</p>
                <p className="text-xs text-gray-600">{s.message}</p>
                {s.suggestedAction && (
                  <p className="text-xs text-gray-500">
                    <span className="font-semibold">Next step:</span> {s.suggestedAction}
                  </p>
                )}
                {s.notes.length > 0 && (
                  <ul className="mt-1 flex flex-wrap gap-1" aria-label="Notes">
                    {s.notes.map((code) => (
                      <li
                        key={code}
                        className="rounded bg-gray-50 px-1.5 py-0.5 text-[11px] text-gray-600"
                      >
                        {RECIPIENT_PAYMENT_PREFERENCE_NOTE_LABELS[code] ?? code}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <RecipientPaymentPreferenceStatusBadge status={s} className="shrink-0" />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default RecipientPaymentPreferenceStatusPanel;
