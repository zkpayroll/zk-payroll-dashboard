"use client";

import { useMemo } from "react";
import {
  RotateCcw,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Clock,
  ShieldAlert,
} from "lucide-react";
import {
  buildSettlementRetryHistory,
  DEFAULT_MAX_SETTLEMENT_RETRIES,
  SETTLEMENT_RETRY_OUTCOME_LABELS,
  type SettlementRetryAttempt,
  type SettlementRetryOutcome,
} from "@/lib/reconciliation/settlementRetryHistory";

export interface SettlementRetryHistoryPanelProps {
  attempts: readonly SettlementRetryAttempt[];
  maxAttempts?: number;
  className?: string;
}

const OUTCOME_BADGE_STYLES: Record<
  SettlementRetryOutcome,
  { badge: string; icon: React.ComponentType<{ className?: string }> }
> = {
  succeeded: {
    badge: "bg-emerald-100 text-emerald-800 border-emerald-200",
    icon: CheckCircle2,
  },
  failed: {
    badge: "bg-red-100 text-red-800 border-red-200",
    icon: XCircle,
  },
  rejected: {
    badge: "bg-amber-100 text-amber-800 border-amber-200",
    icon: ShieldAlert,
  },
  pending: {
    badge: "bg-blue-100 text-blue-800 border-blue-200",
    icon: Clock,
  },
};

/**
 * Displays chronological settlement retry attempt history in the reconciliation
 * dashboard (#789). Renders only sanitized operational metadata — never private
 * salary amounts, employee emails, or raw commitment values.
 */
export function SettlementRetryHistoryPanel({
  attempts,
  maxAttempts = DEFAULT_MAX_SETTLEMENT_RETRIES,
  className = "",
}: SettlementRetryHistoryPanelProps) {
  const summary = useMemo(
    () => buildSettlementRetryHistory(attempts, maxAttempts),
    [attempts, maxAttempts],
  );

  return (
    <section
      data-testid="settlement-retry-history-panel"
      aria-labelledby="settlement-retry-history-heading"
      className={`bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden ${className}`}
    >
      <div className="px-6 py-4 border-b border-gray-100 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <RotateCcw className="w-4 h-4 text-indigo-600" aria-hidden="true" />
          <h3
            id="settlement-retry-history-heading"
            className="text-sm font-semibold text-gray-900"
          >
            Settlement Retry Attempt History
          </h3>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <span className="px-2.5 py-0.5 rounded-full bg-gray-100 text-gray-700 font-medium">
            {summary.totalAttempts} attempt{summary.totalAttempts === 1 ? "" : "s"}
          </span>
          {summary.failedAttempts + summary.rejectedAttempts > 0 && (
            <span className="px-2.5 py-0.5 rounded-full bg-red-50 text-red-700 border border-red-200 font-medium">
              {summary.failedAttempts + summary.rejectedAttempts} unsuccessful
            </span>
          )}
        </div>
      </div>

      {summary.hasExhaustedRetries && (
        <div
          data-testid="settlement-retry-exhausted-banner"
          role="alert"
          className="px-6 py-3 bg-red-50 border-b border-red-200 flex items-start gap-2.5 text-xs text-red-800"
        >
          <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <p className="font-semibold">Settlement Retry Limit Reached</p>
            <p className="mt-0.5">{summary.guidance}</p>
          </div>
        </div>
      )}

      {!summary.hasExhaustedRetries && (
        <div
          data-testid="settlement-retry-guidance"
          className="px-6 py-2.5 bg-gray-50 border-b border-gray-100 text-xs text-gray-600"
        >
          {summary.guidance}
        </div>
      )}

      {summary.attempts.length === 0 ? (
        <div
          data-testid="settlement-retry-empty-state"
          className="px-6 py-8 text-center text-sm text-gray-500"
        >
          No settlement retry attempts recorded for the reviewed periods.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <caption className="sr-only">Settlement retry attempt history</caption>
            <thead className="bg-gray-50 border-b border-gray-100">
              <tr>
                <th scope="col" className="px-6 py-2.5 text-xs font-medium text-gray-600 uppercase">
                  Attempt
                </th>
                <th scope="col" className="px-6 py-2.5 text-xs font-medium text-gray-600 uppercase">
                  Run ID
                </th>
                <th scope="col" className="px-6 py-2.5 text-xs font-medium text-gray-600 uppercase">
                  Outcome
                </th>
                <th scope="col" className="px-6 py-2.5 text-xs font-medium text-gray-600 uppercase">
                  Details
                </th>
                <th scope="col" className="px-6 py-2.5 text-xs font-medium text-gray-600 uppercase">
                  Timestamp
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 text-xs">
              {summary.attempts.map((attempt) => {
                const outcomeStyle = OUTCOME_BADGE_STYLES[attempt.outcome];
                const OutcomeIcon = outcomeStyle.icon;
                return (
                  <tr key={attempt.id} data-testid={`settlement-retry-row-${attempt.id}`}>
                    <td className="px-6 py-3 font-semibold text-gray-900 whitespace-nowrap">
                      #{attempt.attemptNumber}
                    </td>
                    <td className="px-6 py-3 font-mono text-gray-800 whitespace-nowrap">
                      {attempt.payrollRunId}
                    </td>
                    <td className="px-6 py-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border font-medium ${outcomeStyle.badge}`}
                      >
                        <OutcomeIcon className="w-3 h-3" aria-hidden="true" />
                        {SETTLEMENT_RETRY_OUTCOME_LABELS[attempt.outcome]}
                      </span>
                    </td>
                    <td className="px-6 py-3 text-gray-700">
                      <p>{attempt.summary}</p>
                      <div className="flex flex-wrap gap-2 mt-1 text-[11px] text-gray-500">
                        {attempt.failureCode && (
                          <span className="font-mono bg-gray-100 px-1.5 py-0.5 rounded text-gray-700">
                            {attempt.failureCode}
                          </span>
                        )}
                        {attempt.txHash && (
                          <span className="font-mono">Tx: {attempt.txHash}</span>
                        )}
                      </div>
                    </td>
                    <td className="px-6 py-3 text-gray-500 whitespace-nowrap">
                      {new Date(attempt.timestamp).toLocaleString()}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="px-6 py-2.5 bg-gray-50 border-t border-gray-100 text-[11px] text-gray-500">
        Privacy note: settlement retry history records only operational status and redacted summaries — never individual salaries or recipient identities.
      </div>
    </section>
  );
}

export default SettlementRetryHistoryPanel;
