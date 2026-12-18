"use client";

import { AlertTriangle, ShieldAlert } from "lucide-react";
import {
  evaluateTreasuryRollbackFailure,
  type TreasuryRollbackAfterProofRejection,
} from "@/lib/treasury/rollbackFailure";

export interface TreasuryRollbackFailureAlertProps {
  rollbackFailure?: TreasuryRollbackAfterProofRejection | null;
  className?: string;
}

/**
 * Displays an actionable, privacy-safe alert when a treasury rollback fails
 * after a ZK proof rejection (#788).
 * Never renders raw error payloads, salary amounts, or employee identities.
 */
export function TreasuryRollbackFailureAlert({
  rollbackFailure,
  className = "",
}: TreasuryRollbackFailureAlertProps) {
  const summary = evaluateTreasuryRollbackFailure(rollbackFailure);
  if (!summary || !summary.shouldAlert) return null;

  return (
    <div
      role="alert"
      data-testid="treasury-rollback-failure-alert"
      data-severity={summary.severity}
      className={`flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-4 ${className}`}
    >
      {summary.requiresManualIntervention ? (
        <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-600" aria-hidden="true" />
      ) : (
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" aria-hidden="true" />
      )}

      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm font-semibold text-red-900">{summary.headline}</p>
          {summary.requiresManualIntervention && (
            <span
              data-testid="rollback-manual-intervention-badge"
              className="inline-flex items-center rounded-full bg-red-100 border border-red-300 px-2 py-0.5 text-[11px] font-semibold text-red-800"
            >
              Manual intervention required
            </span>
          )}
        </div>

        <p className="text-sm text-red-800" data-testid="rollback-failure-guidance">
          {summary.guidance}
        </p>

        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2 rounded-md bg-white/80 border border-red-100 p-2.5 text-xs">
          <div>
            <dt className="text-red-600 font-medium">Proof rejection</dt>
            <dd className="text-red-900 mt-0.5">{summary.proofRejectionLabel}</dd>
          </div>
          <div>
            <dt className="text-red-600 font-medium">Rollback failure</dt>
            <dd className="text-red-900 mt-0.5">{summary.rollbackFailureLabel}</dd>
          </div>
        </dl>

        <div>
          <p className="text-xs font-semibold text-red-900">Recommended next steps</p>
          <ul className="mt-1 list-disc pl-4 space-y-1 text-xs text-red-800">
            {summary.nextSteps.map((step, index) => (
              <li key={index}>{step}</li>
            ))}
          </ul>
        </div>

        <p className="text-[11px] text-red-700 pt-1 border-t border-red-200/70">
          Run {summary.payrollRunId}
          {summary.reservationId ? ` · Reservation ${summary.reservationId}` : ""}. Individual
          salaries, employee identities, and commitment values are never shown here.
        </p>
      </div>
    </div>
  );
}

export default TreasuryRollbackFailureAlert;
