/**
 * Formats and validates approval revocation events for payroll activity feeds.
 * Never includes salary, employee, or ZK proof data.
 */

export type ApprovalRevocationScope = "run" | "signer";
export type ApprovalRevocationOutcome = "revoked" | "rejected";

export interface ApprovalRevocationEvent {
  id: string;
  runId: string;
  revokedByRole: string;
  revokedAt: string;
  reasonCode: string;
  scope: ApprovalRevocationScope;
  outcome: ApprovalRevocationOutcome;
  [extraKey: string]: unknown;
}

export interface FormattedRevocationActivity {
  id: string;
  runId: string;
  title: string;
  description: string;
  timestamp: string;
  badgeLabel: string;
  isRejected: boolean;
}

const SENSITIVE_FIELDS = new Set([
  "salary",
  "amount",
  "employeename",
  "employeeemail",
  "proof",
  "zkproof",
]);

export function validateApprovalRevocationEvent(
  event: Partial<ApprovalRevocationEvent>,
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  if (!event.id?.trim()) errors.push("Missing activity event id");
  if (!event.runId?.trim()) errors.push("Missing payroll runId");
  if (!event.revokedByRole?.trim()) errors.push("Missing revokedByRole");
  if (!event.reasonCode?.trim()) errors.push("Missing revocation reasonCode");

  if (!event.revokedAt || Number.isNaN(Date.parse(event.revokedAt))) {
    errors.push("Invalid or missing revokedAt timestamp");
  }

  for (const key of Object.keys(event)) {
    if (SENSITIVE_FIELDS.has(key.toLowerCase())) {
      errors.push(`Sensitive field "${key}" is not permitted in payroll activity events`);
    }
  }

  return { valid: errors.length === 0, errors };
}

export function formatApprovalRevocationActivity(
  event: ApprovalRevocationEvent,
): FormattedRevocationActivity {
  const check = validateApprovalRevocationEvent(event);
  if (!check.valid) {
    throw new Error(`Invalid approval revocation event: ${check.errors.join("; ")}`);
  }

  const isRejected = event.outcome === "rejected";
  const scopeLabel = event.scope === "signer" ? "Signer approval" : "Run approval";

  return {
    id: event.id,
    runId: event.runId,
    title: isRejected
      ? `${scopeLabel} revocation rejected`
      : `${scopeLabel} revoked`,
    description: isRejected
      ? `Revocation request (${event.reasonCode}) by ${event.revokedByRole} was rejected.`
      : `Approval revoked by ${event.revokedByRole} (${event.reasonCode}). Execution requires re-approval.`,
    timestamp: event.revokedAt,
    badgeLabel: isRejected ? "Revocation Rejected" : "Approval Revoked",
    isRejected,
  };
}
