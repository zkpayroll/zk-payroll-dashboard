import React from "react";
import {
  buildBatchExecutionDisplay,
  type BatchExecutionDisplayInput,
} from "@/lib/payroll/batchExecutionDisplay";

export interface BatchExecutionProgressCardProps {
  batch: BatchExecutionDisplayInput;
}

export function BatchExecutionProgressCard({ batch }: BatchExecutionProgressCardProps) {
  const model = buildBatchExecutionDisplay(batch);

  return (
    <section
      role="region"
      aria-label={model.ariaLabel}
      className="space-y-2 rounded-lg border p-4"
    >
      <div className="flex items-center justify-between text-sm">
        <span className="font-semibold">{model.heading}</span>
        <span className="text-xs text-slate-600">{model.sublabel}</span>
      </div>
      <div
        role="progressbar"
        aria-valuenow={model.percent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={model.heading}
        className="h-2 w-full overflow-hidden rounded-full bg-slate-200"
      >
        <div
          className={
            model.tone === "critical"
              ? "h-full bg-red-600"
              : model.tone === "warning"
                ? "h-full bg-amber-500"
                : "h-full bg-emerald-600"
          }
          style={{ width: `${model.percent}%` }}
        />
      </div>
    </section>
  );
}
