import React from "react";
import {
  computeBatchProgressSummary,
  type BatchExecutionProgressSnapshot,
} from "@/lib/payroll/batchExecutionProgress";

export interface BatchExecutionProgressBarProps {
  snapshot: BatchExecutionProgressSnapshot;
}

export function BatchExecutionProgressBar({ snapshot }: BatchExecutionProgressBarProps) {
  const summary = computeBatchProgressSummary(snapshot);

  return (
    <div className="space-y-2 rounded-lg border p-3" aria-label="Batch execution progress">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium">{summary.statusLabel}</span>
        <span>
          {snapshot.processedItems}/{snapshot.totalItems} ({summary.percentComplete}%) ·{" "}
          {summary.etaLabel}
        </span>
      </div>
      <div
        role="progressbar"
        aria-valuenow={summary.percentComplete}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={summary.statusLabel}
        className="h-2 w-full overflow-hidden rounded-full bg-slate-200"
      >
        <div
          className={
            summary.hasFailures
              ? "h-full bg-amber-500 transition-all"
              : "h-full bg-emerald-600 transition-all"
          }
          style={{ width: `${summary.percentComplete}%` }}
        />
      </div>
      {summary.hasFailures && (
        <p className="text-xs text-amber-700" role="status">
          {snapshot.failedItems} item(s) failed; {summary.remainingItems} remaining.
        </p>
      )}
    </div>
  );
}
