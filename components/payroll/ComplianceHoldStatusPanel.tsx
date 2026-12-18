import React from "react";
import {
  buildComplianceHoldDisplay,
  type ComplianceHoldDisplayInput,
} from "@/lib/payroll/complianceHoldDisplay";

export interface ComplianceHoldStatusPanelProps {
  hold: ComplianceHoldDisplayInput;
}

export function ComplianceHoldStatusPanel({ hold }: ComplianceHoldStatusPanelProps) {
  const model = buildComplianceHoldDisplay(hold);

  const borderClass =
    model.tone === "critical"
      ? "border-red-300 bg-red-50 text-red-900"
      : model.tone === "warning"
        ? "border-amber-300 bg-amber-50 text-amber-900"
        : model.tone === "positive"
          ? "border-emerald-300 bg-emerald-50 text-emerald-900"
          : "border-slate-300 bg-slate-50 text-slate-900";

  return (
    <section
      role="region"
      aria-label={model.ariaLabel}
      className={`rounded-lg border p-4 ${borderClass}`}
    >
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold">{model.label}</h3>
        {model.actionRequired && (
          <span className="rounded bg-white/80 px-2 py-0.5 text-xs font-medium">
            Action Required
          </span>
        )}
      </div>
      <p className="mt-1 text-xs">{model.guidance}</p>
    </section>
  );
}
