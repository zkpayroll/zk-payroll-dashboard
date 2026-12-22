"use client";

import { AlertCircle, AlertTriangle, CheckCircle2, Info } from "lucide-react";
import type {
  AssetDecimalPrecisionResult,
  AssetDecimalPrecisionSeverity,
  AssetDecimalPrecisionStatus,
} from "@/lib/assets/assetDecimalPrecisionValidation";

export interface AssetDecimalPrecisionFeedbackProps {
  /**
   * Id of the feedback element. Pass the same id to the amount input's
   * `aria-describedby` (see `getAssetDecimalPrecisionInputProps`).
   */
  id: string;
  /** Result from `validateAssetDecimalPrecision` or `validateStellarAmountPrecision`. */
  result: AssetDecimalPrecisionResult;
  /** Render nothing visible while the amount is empty. Defaults to true. */
  hideWhenEmpty?: boolean;
  className?: string;
}

const STATUS_LABELS: Record<AssetDecimalPrecisionStatus, string> = {
  valid: "Precision OK",
  empty: "No amount yet",
  invalid_format: "Invalid amount",
  negative: "Negative amount",
  zero: "Zero amount",
  too_many_decimals: "Too many decimal places",
  exceeds_maximum: "Amount too large",
  precision_unavailable: "Precision unavailable",
};

const SEVERITY_STYLES: Record<
  AssetDecimalPrecisionSeverity,
  { text: string; Icon: typeof CheckCircle2 }
> = {
  success: { text: "text-green-700", Icon: CheckCircle2 },
  info: { text: "text-gray-500", Icon: Info },
  warning: { text: "text-amber-700", Icon: AlertTriangle },
  error: { text: "text-red-600", Icon: AlertCircle },
};

/**
 * Props to spread on the amount input so assistive technology reads the
 * feedback and knows when the value is invalid. Only error severities mark
 * the field invalid: an unavailable precision is a warning about the asset,
 * not about what the operator typed.
 */
export function getAssetDecimalPrecisionInputProps(
  result: AssetDecimalPrecisionResult,
  feedbackId: string,
): { "aria-invalid": true | undefined; "aria-describedby": string } {
  return {
    "aria-invalid": result.severity === "error" ? true : undefined,
    "aria-describedby": feedbackId,
  };
}

/**
 * Inline feedback on whether an amount fits its asset's decimal precision
 * (#1144).
 *
 * The element is always rendered as a polite live region so screen readers
 * announce changes as the operator types; it stays empty while there is no
 * amount. Status is conveyed by an icon and a text label, not colour alone.
 *
 * Privacy: renders only the result message, which never contains the amount.
 */
export function AssetDecimalPrecisionFeedback({
  id,
  result,
  hideWhenEmpty = true,
  className = "",
}: AssetDecimalPrecisionFeedbackProps) {
  const hidden = hideWhenEmpty && result.status === "empty";
  const { text, Icon } = SEVERITY_STYLES[result.severity];

  return (
    <p
      id={id}
      role="status"
      aria-live="polite"
      aria-atomic="true"
      data-testid="asset-decimal-precision-feedback"
      data-status={result.status}
      data-severity={result.severity}
      className={`text-xs ${hidden ? "" : `flex items-start gap-1.5 ${text}`} ${className}`.trim()}
    >
      {hidden ? null : (
        <>
          <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            <span className="font-semibold">{STATUS_LABELS[result.status]}:</span>{" "}
            {result.message}
          </span>
        </>
      )}
    </p>
  );
}

export default AssetDecimalPrecisionFeedback;
