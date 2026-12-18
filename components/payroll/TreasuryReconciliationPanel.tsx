import React from "react";
import {
  computeTreasuryReconciliationSummary,
  type TreasuryReconciliationSnapshot,
} from "@/lib/payroll/treasuryBalanceReconciliation";

export interface TreasuryReconciliationPanelProps {
  snapshot: TreasuryReconciliationSnapshot;
}

export function TreasuryReconciliationPanel({ snapshot }: TreasuryReconciliationPanelProps) {
  const summary = computeTreasuryReconciliationSummary(snapshot);

  const toneClass =
    summary.tone === "positive"
      ? "border-emerald-300 bg-emerald-50 text-emerald-900"
      : summary.tone === "warning"
        ? "border-amber-300 bg-amber-50 text-amber-900"
        : "border-red-300 bg-red-50 text-red-900";

  return (
    <section
      role="region"
      aria-label={`Treasury balance reconciliation for ${snapshot.assetCode}`}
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
