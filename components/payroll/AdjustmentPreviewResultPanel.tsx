"use client";

import React from "react";
import { AlertCircle, AlertTriangle, CheckCircle2, EyeOff, Info, ShieldAlert } from "lucide-react";
import { validateAdjustmentPreviewResult } from "@/lib/payroll/adjustmentPreviewValidation";
import type {
  AdjustmentPreviewResult,
  AdjustmentPreviewSeverity,
  AdjustmentPreviewStatus,
} from "@/lib/payroll/adjustmentPreviewResult";

export interface AdjustmentPreviewResultPanelProps {
  /**
   * Treated as untrusted. It is validated before anything is rendered; a
   * result that fails validation shows a generic notice and none of its data.
   */
  result: unknown;
  /** Called when the operator submits a preview that is not blocked. */
  onSubmit?: (amendmentId: string) => void;
  className?: string;
}

const STATUS_COPY: Record<AdjustmentPreviewStatus, { label: string; tone: string; Icon: typeof Info }> = {
  ready: { label: "Ready to submit", tone: "border-green-200 bg-green-50 text-green-800", Icon: CheckCircle2 },
  needs_attention: {
    label: "Needs attention",
    tone: "border-amber-200 bg-amber-50 text-amber-800",
    Icon: AlertTriangle,
  },
  blocked: { label: "Blocked", tone: "border-red-200 bg-red-50 text-red-800", Icon: ShieldAlert },
};

const SEVERITY_COPY: Record<AdjustmentPreviewSeverity, { label: string; tone: string; Icon: typeof Info }> = {
  error: { label: "Error", tone: "text-red-700", Icon: AlertCircle },
  warning: { label: "Warning", tone: "text-amber-700", Icon: AlertTriangle },
  info: { label: "Note", tone: "text-gray-600", Icon: Info },
};

export function AdjustmentPreviewResultPanel({ result, onSubmit, className = "" }: AdjustmentPreviewResultPanelProps) {
  const validation = validateAdjustmentPreviewResult(result);

  if (!validation.valid) {
    // Deliberately generic: neither the result nor the validation errors are shown.
    return (
      <div
        role="alert"
        data-testid="adjustment-preview-unavailable"
        className={`rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800 ${className}`}
      >
        <p className="font-semibold">Preview unavailable</p>
        <p className="mt-0.5">
          This adjustment preview could not be verified, so it is not shown. Regenerate the preview and try again.
        </p>
      </div>
    );
  }

  const preview = result as AdjustmentPreviewResult;
  const status = STATUS_COPY[preview.status];
  const StatusIcon = status.Icon;

  return (
    <section
      aria-label="Payroll adjustment preview"
      data-testid="adjustment-preview-result"
      data-status={preview.status}
      className={`space-y-4 rounded-xl border border-gray-200 bg-white p-5 shadow-sm ${className}`}
    >
      <div className={`flex items-start gap-3 rounded-lg border p-3 ${status.tone}`}>
        <StatusIcon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
        <div>
          <p className="text-sm font-semibold" data-testid="adjustment-preview-status">
            {status.label}
          </p>
          <p className="text-sm" data-testid="adjustment-preview-summary">
            {preview.summary}
          </p>
        </div>
      </div>

      <dl className="grid grid-cols-1 gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
        <Row label="Employee" value={preview.employeeReference} />
        <Row label="Period" value={preview.period} />
        <Row label="Asset" value={preview.assetCode} />
        <Row
          label="Commitment version"
          value={`v${preview.versionTransition.from} → v${preview.versionTransition.to}`}
        />
        <Row label="Current hash" value={preview.commitments.previous} mono />
        <Row label="Proposed hash" value={preview.commitments.next} mono />
        {preview.escalation && preview.escalation.tier !== "none" && (
          <Row label="Review required" value={`${preview.escalation.label} (${preview.escalation.hoursLate}h late)`} />
        )}
      </dl>

      {preview.findings.length > 0 ? (
        <ul className="space-y-2" aria-label="Findings" data-testid="adjustment-preview-findings">
          {preview.findings.map((finding, index) => {
            const severity = SEVERITY_COPY[finding.severity];
            const SeverityIcon = severity.Icon;
            return (
              <li key={`${finding.code}-${index}`} className="flex gap-2 text-sm" data-severity={finding.severity}>
                <SeverityIcon className={`mt-0.5 h-4 w-4 shrink-0 ${severity.tone}`} aria-hidden="true" />
                <div>
                  <p className="text-gray-900">
                    <span className={`font-medium ${severity.tone}`}>{severity.label}:</span> {finding.message}
                  </p>
                  <p className="text-xs text-gray-600">Next step: {finding.action}</p>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-sm text-gray-600" data-testid="adjustment-preview-no-findings">
          No issues found.
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 pt-3">
        <p className="flex items-center gap-1.5 text-xs text-gray-500">
          <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
          Salary values stay encrypted. Only safe metadata is shown.
        </p>
        {onSubmit && (
          <button
            type="button"
            disabled={!preview.canSubmit}
            onClick={() => preview.canSubmit && onSubmit(preview.amendmentId)}
            className="rounded-md bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            Submit adjustment
          </button>
        )}
      </div>
    </section>
  );
}

function Row({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-gray-500">{label}</dt>
      <dd className={mono ? "font-mono text-xs text-gray-900" : "font-medium text-gray-900"}>{value}</dd>
    </div>
  );
}

export default AdjustmentPreviewResultPanel;
