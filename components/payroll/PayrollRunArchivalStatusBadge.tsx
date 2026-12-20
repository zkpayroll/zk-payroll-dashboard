"use client";

import { Archive, AlertTriangle, Clock, HelpCircle } from "lucide-react";
import {
  evaluatePayrollRunArchivalStatus,
  type ArchivalBadgeVariant,
  type PayrollRunArchivalRecord,
  type PayrollRunArchivalStatusView,
} from "@/lib/payroll/payrollRunArchivalStatus";

export interface PayrollRunArchivalStatusBadgeProps {
  /** Payroll run record to evaluate. Null/undefined renders an "Unknown" badge. */
  run?: PayrollRunArchivalRecord | null;
  /** Pre-evaluated view; when provided it takes precedence over `run`. */
  view?: PayrollRunArchivalStatusView;
  /** Show the privacy-safe description under the badge. */
  showDescription?: boolean;
  size?: "sm" | "md" | "lg";
  className?: string;
}

const VARIANT_CLASSES: Record<ArchivalBadgeVariant, string> = {
  neutral: "bg-slate-100 text-slate-700 border-slate-300",
  info: "bg-indigo-50 text-indigo-700 border-indigo-200",
  success: "bg-emerald-50 text-emerald-700 border-emerald-200",
  warning: "bg-amber-50 text-amber-700 border-amber-200",
  danger: "bg-rose-50 text-rose-700 border-rose-300",
};

const SIZE_CLASSES = {
  sm: "px-2 py-0.5 text-xs",
  md: "px-2.5 py-1 text-xs",
  lg: "px-3 py-1.5 text-sm",
} as const;

function StatusIcon({ status, size }: { status: PayrollRunArchivalStatusView["status"]; size: "sm" | "md" | "lg" }) {
  const iconSize = size === "sm" ? 10 : size === "md" ? 12 : 14;
  switch (status) {
    case "disputed":
      return <AlertTriangle size={iconSize} aria-hidden="true" />;
    case "settlement_pending":
      return <Clock size={iconSize} aria-hidden="true" />;
    case "unknown":
      return <HelpCircle size={iconSize} aria-hidden="true" />;
    default:
      return <Archive size={iconSize} aria-hidden="true" />;
  }
}

/**
 * Displays the archival status of a payroll run as a badge with an optional
 * privacy-safe description. Renders no payroll amounts or employee data.
 */
export function PayrollRunArchivalStatusBadge({
  run,
  view,
  showDescription = false,
  size = "md",
  className = "",
}: PayrollRunArchivalStatusBadgeProps) {
  const resolved = view ?? evaluatePayrollRunArchivalStatus(run);

  return (
    <span className={`inline-flex flex-col gap-1 ${className}`}>
      <span
        data-testid="payroll-run-archival-status-badge"
        data-status={resolved.status}
        data-variant={resolved.badgeVariant}
        title={resolved.description}
        className={`inline-flex items-center gap-1.5 rounded-full border font-semibold ${VARIANT_CLASSES[resolved.badgeVariant]} ${SIZE_CLASSES[size]}`}
      >
        <StatusIcon status={resolved.status} size={size} />
        {resolved.label}
      </span>
      {showDescription && (
        <span
          data-testid="payroll-run-archival-status-description"
          className="text-[11px] leading-relaxed text-gray-600"
        >
          {resolved.description}
        </span>
      )}
    </span>
  );
}

export default PayrollRunArchivalStatusBadge;
