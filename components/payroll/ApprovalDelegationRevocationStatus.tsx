"use client";

import { AlertTriangle, Clock } from "lucide-react";
import {
  checkPendingRevocation,
  evaluateApprovalDelegationRevocation,
  type RevocationRecord,
} from "@/lib/payroll/approvalDelegationRevocationStatus";

export interface ApprovalDelegationRevocationStatusProps {
  revocation?: RevocationRecord | null;
  pendingRevocation?: boolean;
  pendingRevocationAt?: string;
  delegateName?: string;
  className?: string;
}

export function ApprovalDelegationRevocationStatus({
  revocation,
  pendingRevocation,
  pendingRevocationAt,
  delegateName,
  className = "",
}: ApprovalDelegationRevocationStatusProps) {
  const pending = checkPendingRevocation(
    pendingRevocation
      ? { pendingRevocation: true, pendingRevocationAt }
      : null,
  );
  const revoked = evaluateApprovalDelegationRevocation(revocation, delegateName);
  const status =
    revoked.status !== "active"
      ? revoked
      : pending.status !== "active"
        ? pending
        : null;

  if (!status) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="approval-delegation-revocation-status"
      className={`flex items-start gap-2 rounded-lg border p-3 ${
        status.status === "revoked"
          ? "border-red-200 bg-red-50 text-red-800"
          : "border-amber-200 bg-amber-50 text-amber-800"
      } ${className}`}
    >
      {status.status === "revoked" ? (
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      ) : (
        <Clock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      )}
      <p className="text-sm font-medium">{status.message}</p>
    </div>
  );
}

export default ApprovalDelegationRevocationStatus;
