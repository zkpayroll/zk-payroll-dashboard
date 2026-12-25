import React from "react";
import {
  computeReserveReleaseAuthorizationSummary,
  type ReserveReleaseAuthorizationInput,
} from "@/lib/payroll/reserveReleaseAuthorizationFeedback";

export interface ReserveReleaseAuthorizationPanelProps {
  input: ReserveReleaseAuthorizationInput;
}

/**
 * Displays the authorization outcome for a treasury reserve release.
 * Renders aggregate treasury data only — no employee or salary information.
 */
export function ReserveReleaseAuthorizationPanel({
  input,
}: ReserveReleaseAuthorizationPanelProps) {
  const summary = computeReserveReleaseAuthorizationSummary(input);

  const toneClass =
    summary.tone === "positive"
      ? "border-emerald-300 bg-emerald-50 text-emerald-900"
      : summary.tone === "warning"
        ? "border-amber-300 bg-amber-50 text-amber-900"
        : "border-red-300 bg-red-50 text-red-900";

  return (
    <section
      role="region"
      aria-label="Reserve release authorization feedback"
      data-testid="reserve-release-authorization-panel"
      data-status={summary.status}
      className={`rounded-lg border p-4 ${toneClass}`}
    >
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold">{summary.displayLabel}</h3>
        <span className="text-xs font-medium uppercase">{summary.status}</span>
      </div>
      <p className="mt-1 text-xs">{summary.guidance}</p>
    </section>
  );
}
