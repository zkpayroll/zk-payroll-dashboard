"use client";

import { useEffect, useRef } from "react";
import {
  Clock,
  CheckCircle2,
  AlertCircle,
  Loader,
  XCircle,
} from "lucide-react";
import {
  evaluateSettlementConfirmationProgress,
  formatSettlementDuration,
  type SettlementConfirmationProgressInput,
  type SettlementConfirmationStage,
  type SettlementConfirmationSeverity,
} from "@/lib/payroll/settlementConfirmationProgress";

export interface SettlementConfirmationProgressPanelProps {
  /** Raw settlement confirmation progress inputs to evaluate. */
  input?: SettlementConfirmationProgressInput;
  /** Optional CSS class for styling. */
  className?: string;
  /**
   * Called with the current stage after the first render and again whenever
   * the evaluated stage changes. Not called on re-renders with the same stage.
   */
  onProgressChange?: (stage: SettlementConfirmationStage) => void;
}

const STAGE_ICONS: Record<
  SettlementConfirmationStage,
  React.ComponentType<{ className?: string }>
> = {
  pending_submission: Clock,
  submitted: Loader,
  in_flight: Loader,
  confirmed_on_chain: CheckCircle2,
  reconciling: Loader,
  reconciliation_complete: CheckCircle2,
  settlement_failed: XCircle,
};

const STAGE_COLORS: Record<
  SettlementConfirmationStage,
  {
    icon: string;
    text: string;
    bg: string;
    line: string;
  }
> = {
  pending_submission: {
    icon: "text-gray-600",
    text: "text-gray-700",
    bg: "bg-gray-50",
    line: "bg-gray-200",
  },
  submitted: {
    icon: "text-blue-600",
    text: "text-blue-700",
    bg: "bg-blue-50",
    line: "bg-blue-200",
  },
  in_flight: {
    icon: "text-blue-600",
    text: "text-blue-700",
    bg: "bg-blue-50",
    line: "bg-blue-200",
  },
  confirmed_on_chain: {
    icon: "text-green-600",
    text: "text-green-700",
    bg: "bg-green-50",
    line: "bg-green-200",
  },
  reconciling: {
    icon: "text-amber-600",
    text: "text-amber-700",
    bg: "bg-amber-50",
    line: "bg-amber-200",
  },
  reconciliation_complete: {
    icon: "text-emerald-600",
    text: "text-emerald-700",
    bg: "bg-emerald-50",
    line: "bg-emerald-200",
  },
  settlement_failed: {
    icon: "text-red-600",
    text: "text-red-700",
    bg: "bg-red-50",
    line: "bg-red-200",
  },
};

const SEVERITY_STYLES: Record<
  SettlementConfirmationSeverity,
  {
    container: string;
    badge: string;
    iconColor: string;
  }
> = {
  info: {
    container: "border-blue-200 bg-blue-50",
    badge: "bg-blue-100 text-blue-800",
    iconColor: "text-blue-600",
  },
  warning: {
    container: "border-amber-200 bg-amber-50",
    badge: "bg-amber-100 text-amber-800",
    iconColor: "text-amber-600",
  },
  error: {
    container: "border-red-200 bg-red-50",
    badge: "bg-red-100 text-red-800",
    iconColor: "text-red-600",
  },
  success: {
    container: "border-emerald-200 bg-emerald-50",
    badge: "bg-emerald-100 text-emerald-800",
    iconColor: "text-emerald-600",
  },
};

/**
 * Displays settlement confirmation progress through discrete stages (#1059).
 * Never renders employee identities, salary amounts, or proof data.
 *
 * Failed settlements render as `role="alert"`, reconciled ones as
 * `role="status"`, and everything else as a labelled region. When the
 * reported stage is not recognized the panel shows a warning that progress is
 * unavailable and tells the operator not to resubmit.
 * See docs/SETTLEMENT_CONFIRMATION_PROGRESS.md.
 */
export function SettlementConfirmationProgressPanel({
  input,
  className = "",
  onProgressChange,
}: SettlementConfirmationProgressPanelProps) {
  const progress = evaluateSettlementConfirmationProgress(input);
  const currentStage = progress.currentStage;

  // Report each stage once, even when the callback identity changes between renders.
  const lastReportedStage = useRef<SettlementConfirmationStage | null>(null);
  useEffect(() => {
    if (!onProgressChange || lastReportedStage.current === currentStage) return;
    lastReportedStage.current = currentStage;
    onProgressChange(currentStage);
  }, [currentStage, onProgressChange]);

  const severityStyle = SEVERITY_STYLES[progress.severity];

  const role =
    progress.severity === "error"
      ? "alert"
      : progress.severity === "success"
        ? "status"
        : "region";

  return (
    <section
      role={role}
      data-testid="settlement-confirmation-progress-panel"
      data-stage={progress.currentStage}
      data-stage-recognized={progress.stageRecognized ? "true" : "false"}
      data-severity={progress.severity}
      data-progress={progress.progressPercent}
      aria-labelledby="settlement-progress-heading"
      className={`rounded-lg border p-6 space-y-4 ${severityStyle.container} ${className}`}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2
            id="settlement-progress-heading"
            className="text-sm font-semibold text-gray-900 flex items-center gap-2"
          >
            Settlement Confirmation Progress
          </h2>
          <p className="text-xs text-gray-600 mt-1">
            Run {progress.batchId} — {progress.summary}
          </p>
        </div>
        <span
          data-testid="settlement-progress-badge"
          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${severityStyle.badge} border-current/20`}
        >
          {progress.progressPercent}%
        </span>
      </div>

      {/* Progress Bar */}
      <div className="space-y-2">
        <div className="w-full h-2 bg-white/50 rounded-full overflow-hidden border border-current/10">
          <div
            data-testid="settlement-progress-bar"
            className={`h-full transition-all duration-500 ${
              progress.severity === "success"
                ? "bg-emerald-500"
                : progress.severity === "error"
                  ? "bg-red-500"
                  : progress.severity === "warning"
                    ? "bg-amber-500"
                    : "bg-blue-500"
            }`}
            style={{ width: `${progress.progressPercent}%` }}
            role="progressbar"
            aria-valuenow={progress.progressPercent}
            aria-valuemin={0}
            aria-valuemax={100}
          />
        </div>
      </div>

      {/* Current Stage Message */}
      <div className="rounded-md border border-current/10 bg-white/75 p-3 space-y-2">
        <p
          data-testid="settlement-current-stage-message"
          className="text-xs font-medium leading-relaxed"
        >
          {progress.currentStageMessage}
        </p>

        {/* Time Information */}
        {progress.elapsedSeconds > 0 && (
          <div className="text-xs text-gray-600 space-y-1 mt-2 pt-2 border-t border-current/10">
            <p>
              <span className="font-semibold">Elapsed:</span>{" "}
              {formatSettlementDuration(progress.elapsedSeconds)}
            </p>
            {progress.estimatedRemainingSeconds !== null &&
              progress.estimatedRemainingSeconds > 0 && (
                <p>
                  <span className="font-semibold">Est. remaining:</span>{" "}
                  {formatSettlementDuration(progress.estimatedRemainingSeconds)}
                </p>
              )}
          </div>
        )}

        {/* Next Action */}
        {progress.nextAction && (
          <p data-testid="settlement-next-action" className="text-xs text-gray-600 mt-2">
            <span className="font-semibold">Next step:</span> {progress.nextAction}
          </p>
        )}
      </div>

      {/* Stage Timeline */}
      <div className="space-y-2">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-gray-600">
          Progress Timeline
        </h3>
        <div className="space-y-2">
          {progress.stages.map((entry, index) => {
            const Icon = STAGE_ICONS[entry.stage];
            const colors = STAGE_COLORS[entry.stage];
            const isLast = index === progress.stages.length - 1;

            return (
              <div key={entry.stage} className="flex gap-3">
                {/* Timeline Dot and Line */}
                <div className="flex flex-col items-center pt-0.5">
                  <div
                    className={`h-6 w-6 rounded-full border-2 flex items-center justify-center transition-colors ${
                      entry.reached
                        ? `${colors.bg} border-current ${colors.icon}`
                        : "bg-gray-100 border-gray-300 text-gray-400"
                    }`}
                    data-testid={`settlement-stage-dot-${entry.stage}`}
                  >
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  </div>
                  {!isLast && (
                    <div
                      className={`w-0.5 h-8 ${entry.reached ? colors.line : "bg-gray-200"} transition-colors`}
                      aria-hidden="true"
                    />
                  )}
                </div>

                {/* Stage Info */}
                <div className="flex-1 pt-0.5 pb-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`text-xs font-semibold ${entry.reached ? colors.text : "text-gray-500"}`}
                      data-testid={`settlement-stage-label-${entry.stage}`}
                    >
                      {entry.stage === "pending_submission"
                        ? "Awaiting submission"
                        : entry.stage === "submitted"
                          ? "Submitted"
                          : entry.stage === "in_flight"
                            ? "In flight"
                            : entry.stage === "confirmed_on_chain"
                              ? "Confirmed on-chain"
                              : entry.stage === "reconciling"
                                ? "Reconciling"
                                : entry.stage === "reconciliation_complete"
                                  ? "Complete"
                                  : entry.stage === "settlement_failed"
                                    ? "Settlement failed"
                                    : "Unknown"}
                    </span>
                    {entry.reached && entry.enteredAt && (
                      <span className="text-[10px] text-gray-500">
                        {new Date(entry.enteredAt).toLocaleTimeString()}
                      </span>
                    )}
                  </div>
                  {entry.status && (
                    <p className="text-xs text-gray-600 mt-0.5">{entry.status}</p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Privacy Notice */}
      <div className="flex items-center gap-2 text-xs text-gray-500 border-t border-current/10 pt-3">
        <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Privacy safe: no salary, employee, or proof data exposed</span>
      </div>
    </section>
  );
}

export default SettlementConfirmationProgressPanel;
