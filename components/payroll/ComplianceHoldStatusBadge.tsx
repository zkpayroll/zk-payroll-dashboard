import React from "react";
import {
  describeComplianceHoldStatus,
  isPayrollExecutionBlockedByHold,
  type ComplianceHoldRecord,
} from "@/lib/payroll/complianceHoldStatus";

export interface ComplianceHoldStatusBadgeProps {
  record: ComplianceHoldRecord;
}

export function ComplianceHoldStatusBadge({ record }: ComplianceHoldStatusBadgeProps) {
  const blocked = isPayrollExecutionBlockedByHold(record.status);
  const label = describeComplianceHoldStatus(record);

  const toneClass =
    record.status === "clear" || record.status === "released"
      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
      : record.status === "escalated"
        ? "bg-red-50 text-red-700 border-red-200"
        : "bg-amber-50 text-amber-800 border-amber-200";

  return (
    <span
      role="status"
      aria-label={`Compliance hold status: ${label}`}
      data-blocked={blocked ? "true" : "false"}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${toneClass}`}
    >
      <span>{label}</span>
    </span>
  );
}
