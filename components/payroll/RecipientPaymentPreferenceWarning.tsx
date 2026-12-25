"use client";

import { AlertTriangle, CheckCircle2, Info } from "lucide-react";
import {
  validateRecipientPaymentPreference,
  type RecipientPaymentPreference,
  type RecipientPaymentPreferenceValidation,
} from "@/lib/payroll/recipientPaymentPreferenceWarnings";

export interface RecipientPaymentPreferenceWarningProps {
  preference?: RecipientPaymentPreference;
  validation?: RecipientPaymentPreferenceValidation;
  companyDefaultAsset?: string;
  className?: string;
}

export function RecipientPaymentPreferenceWarning({
  preference,
  validation,
  companyDefaultAsset,
  className = "",
}: RecipientPaymentPreferenceWarningProps) {
  const result =
    validation ??
    (preference
      ? validateRecipientPaymentPreference(preference, companyDefaultAsset)
      : null);

  if (!result || result.warnings.length === 0) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="recipient-payment-preference-warning"
      className={`rounded-lg border border-amber-200 bg-amber-50 p-3 ${className}`}
    >
      <div className="flex items-start gap-2">
        {result.isValid ? (
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
        ) : (
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
        )}
        <div className="min-w-0 space-y-2">
          {result.warnings.map((warning) => (
            <div key={warning.code} data-testid={`payment-preference-${warning.code.toLowerCase()}`}>
              <p className={warning.level === "error" ? "text-sm font-medium text-red-800" : "text-sm font-medium text-amber-800"}>
                {warning.message}
              </p>
              {warning.suggestedAction && (
                <p className="mt-0.5 text-xs text-gray-700">{warning.suggestedAction}</p>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default RecipientPaymentPreferenceWarning;
