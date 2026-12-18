"use client";

import { AlertTriangle, Lock } from "lucide-react";
import {
  evaluatePayrollDraftLockState,
  formatPayrollDraftLockDescription,
  type PayrollDraftLockInput,
  type PayrollDraftLockState,
} from "@/lib/payroll/draftLockState";

export interface PayrollDraftLockBadgeProps {
  lock?: PayrollDraftLockInput;
  state?: PayrollDraftLockState;
  now?: number;
  className?: string;
}

export function PayrollDraftLockBadge({
  lock,
  state,
  now,
  className = "",
}: PayrollDraftLockBadgeProps) {
  const lockState = state ?? evaluatePayrollDraftLockState(lock ?? {}, now);
  if (lockState.status === "unlocked") return null;

  const label =
    formatPayrollDraftLockDescription(lock ?? lockState, now) ??
    (lockState.status === "invalid"
      ? "Draft lock needs attention"
      : "Draft lock state unavailable");

  return (
    <span
      role="status"
      aria-live="polite"
      data-testid="payroll-draft-lock-state"
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${
        lockState.status === "locked"
          ? "border-amber-200 bg-amber-50 text-amber-800"
          : "border-red-200 bg-red-50 text-red-800"
      } ${className}`}
    >
      {lockState.status === "invalid" || lockState.status === "expired" ? (
        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
      ) : (
        <Lock className="h-3.5 w-3.5" aria-hidden="true" />
      )}
      <span>{label}</span>
    </span>
  );
}

export default PayrollDraftLockBadge;
