/**
 * Lightweight batch execution progress metrics & clamping utilities.
 * Keeps employee, salary, and proof details out of summaries.
 */

export type BatchStepPhase =
  | "queued"
  | "proving"
  | "submitting"
  | "confirming"
  | "completed"
  | "failed";

export interface BatchExecutionStep {
  stepId: string;
  phase: BatchStepPhase;
  completedCount: number;
  totalCount: number;
  failedCount: number;
}

export interface BatchProgressMetricSummary {
  ratio: number;
  percent: number;
  isComplete: boolean;
  hasError: boolean;
  summaryText: string;
}

export function summarizeBatchExecutionProgress(
  step: BatchExecutionStep,
): BatchProgressMetricSummary {
  const safeTotal = Math.max(0, Math.floor(step.totalCount));
  const safeCompleted = Math.min(safeTotal, Math.max(0, Math.floor(step.completedCount)));
  const safeFailed = Math.max(0, Math.floor(step.failedCount));

  const ratio =
    safeTotal === 0
      ? step.phase === "completed"
        ? 1
        : 0
      : Math.min(1, Math.max(0, safeCompleted / safeTotal));
  const percent = Math.round(ratio * 100);
  const isComplete = step.phase === "completed" || (safeTotal > 0 && safeCompleted === safeTotal);
  const hasError = step.phase === "failed" || safeFailed > 0;

  return {
    ratio,
    percent,
    isComplete,
    hasError,
    summaryText: `${step.phase}: ${safeCompleted}/${safeTotal} (${percent}%)`,
  };
}
