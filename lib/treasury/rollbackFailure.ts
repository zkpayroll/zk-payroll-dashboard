export type TreasuryRollbackStatus =
  | "rolled_back"
  | "rollback_failed"
  | "rollback_pending"
  | "not_required";

export type ProofRejectionReasonCode =
  | "INVALID_PROOF"
  | "STALE_VERIFICATION_KEY"
  | "COMMITMENT_MISMATCH"
  | "EXPIRED_PROOF"
  | "UNKNOWN";

export type RollbackFailureReasonCode =
  | "CONTRACT_PAUSED"
  | "INSUFFICIENT_GAS"
  | "RESERVATION_LOCKED"
  | "LEDGER_TIMEOUT"
  | "STATE_CONFLICT"
  | "UNKNOWN";

export interface TreasuryRollbackAfterProofRejection {
  payrollRunId: string;
  reservationId?: string;
  proofStatus: "rejected" | "verified" | "pending";
  proofRejectionCode?: ProofRejectionReasonCode | string;
  rollbackStatus: TreasuryRollbackStatus;
  rollbackFailureCode?: RollbackFailureReasonCode | string;
  occurredAt?: string;
  retryCount?: number;
}

export interface TreasuryRollbackFailureSummary {
  shouldAlert: boolean;
  severity: "critical" | "warning" | "none";
  payrollRunId: string;
  reservationId?: string;
  proofRejectionLabel: string;
  rollbackFailureLabel: string;
  headline: string;
  guidance: string;
  nextSteps: string[];
  requiresManualIntervention: boolean;
}

export const MANUAL_INTERVENTION_RETRY_THRESHOLD = 3;

const PROOF_REJECTION_LABELS: Record<ProofRejectionReasonCode, string> = {
  INVALID_PROOF: "ZK proof failed on-chain verification",
  STALE_VERIFICATION_KEY: "Proof generated with an outdated verification key",
  COMMITMENT_MISMATCH: "Batch commitment root did not match expected state",
  EXPIRED_PROOF: "ZK proof expired before ledger inclusion",
  UNKNOWN: "Proof was rejected during verification",
};

const ROLLBACK_FAILURE_GUIDANCE: Record<
  RollbackFailureReasonCode,
  { label: string; guidance: string; nextSteps: string[] }
> = {
  CONTRACT_PAUSED: {
    label: "Treasury contract is paused",
    guidance:
      "Funds reserved for the rejected payroll run could not be released because the treasury contract is currently paused.",
    nextSteps: [
      "Confirm the contract pause status with treasury administrators.",
      "Trigger a manual reservation release once the contract resumes.",
      "Do not submit a replacement payroll run until reserved funds are reconciled.",
    ],
  },
  INSUFFICIENT_GAS: {
    label: "Insufficient fee budget for rollback transaction",
    guidance:
      "The automatic rollback transaction failed due to insufficient network fee budget; reserved treasury liquidity remains locked.",
    nextSteps: [
      "Top up the operator fee account on the active network.",
      "Retry the treasury reservation rollback for this payroll run.",
      "Verify available liquidity before regenerating the ZK proof.",
    ],
  },
  RESERVATION_LOCKED: {
    label: "Treasury reservation is locked by an active hold",
    guidance:
      "Automatic rollback was blocked because the underlying treasury reservation is still held by a lock or dispute.",
    nextSteps: [
      "Inspect active locks and disputes referencing this payroll run.",
      "Resolve the hold before releasing the treasury reservation.",
      "Confirm unlocked liquidity in Treasury before creating a new batch.",
    ],
  },
  LEDGER_TIMEOUT: {
    label: "Network confirmation timed out during rollback",
    guidance:
      "The rollback request did not confirm before the ledger timeout window elapsed. Reservation state may still be locked.",
    nextSteps: [
      "Check the on-chain reservation state before retrying to avoid duplicate actions.",
      "Retry the rollback once network finality stabilizes.",
      "Escalate to operations if the reservation remains locked after retry.",
    ],
  },
  STATE_CONFLICT: {
    label: "On-chain treasury state conflict",
    guidance:
      "The treasury state changed concurrently while rolling back the rejected run. Manual reconciliation is required.",
    nextSteps: [
      "Pause new payroll submissions for this asset until state is reconciled.",
      "Compare reserved balance against the on-chain treasury ledger.",
      "Coordinate manual release with a treasury administrator.",
    ],
  },
  UNKNOWN: {
    label: "Unclassified rollback failure",
    guidance:
      "The ZK proof was rejected and the automatic treasury rollback did not complete. Reserved funds may remain locked.",
    nextSteps: [
      "Inspect the incident log for this payroll run without sharing private payroll data.",
      "Verify whether the treasury reservation is still active on-chain.",
      "Escalate to treasury operations before re-attempting payroll execution.",
    ],
  },
};

function safeLookupProofLabel(code?: string): string {
  if (code && Object.prototype.hasOwnProperty.call(PROOF_REJECTION_LABELS, code)) {
    return PROOF_REJECTION_LABELS[code as ProofRejectionReasonCode];
  }
  return PROOF_REJECTION_LABELS.UNKNOWN;
}

function safeLookupRollbackInfo(code?: string): {
  resolvedCode: RollbackFailureReasonCode;
  label: string;
  guidance: string;
  nextSteps: string[];
} {
  if (code && Object.prototype.hasOwnProperty.call(ROLLBACK_FAILURE_GUIDANCE, code)) {
    const resolvedCode = code as RollbackFailureReasonCode;
    return { resolvedCode, ...ROLLBACK_FAILURE_GUIDANCE[resolvedCode] };
  }
  return { resolvedCode: "UNKNOWN", ...ROLLBACK_FAILURE_GUIDANCE.UNKNOWN };
}

/**
 * Evaluates a treasury rollback failure after a ZK proof rejection (#788).
 *
 * PRIVACY: Only maps allow-listed reason codes to static operator guidance.
 * Never echoes arbitrary error strings, salary amounts, or employee identifiers.
 */
export function evaluateTreasuryRollbackFailure(
  input?: TreasuryRollbackAfterProofRejection | null,
): TreasuryRollbackFailureSummary | null {
  if (!input || !input.payrollRunId?.trim()) return null;
  if (input.proofStatus !== "rejected") return null;
  if (input.rollbackStatus !== "rollback_failed") return null;

  const proofRejectionLabel = safeLookupProofLabel(input.proofRejectionCode);
  const rollbackInfo = safeLookupRollbackInfo(input.rollbackFailureCode);
  const retryCount =
    typeof input.retryCount === "number" && Number.isFinite(input.retryCount) && input.retryCount >= 0
      ? Math.floor(input.retryCount)
      : 0;

  const requiresManualIntervention =
    retryCount >= MANUAL_INTERVENTION_RETRY_THRESHOLD ||
    rollbackInfo.resolvedCode === "STATE_CONFLICT" ||
    rollbackInfo.resolvedCode === "RESERVATION_LOCKED";

  return {
    shouldAlert: true,
    severity: requiresManualIntervention ? "critical" : "warning",
    payrollRunId: input.payrollRunId.trim(),
    reservationId: input.reservationId?.trim() || undefined,
    proofRejectionLabel,
    rollbackFailureLabel: rollbackInfo.label,
    headline: "Treasury rollback failed after proof rejection",
    guidance: rollbackInfo.guidance,
    nextSteps: rollbackInfo.nextSteps,
    requiresManualIntervention,
  };
}
