/**
 * Utilities for managing and describing payroll compliance hold status.
 * Keeps salary, employee, proof, and payroll amounts out of logs and messages.
 */

export type ComplianceHoldStatus =
  | "clear"
  | "pending_review"
  | "on_hold"
  | "released"
  | "escalated";

export type ComplianceHoldReasonCode =
  | "SANCTIONS_SCREENING"
  | "THRESHOLD_REVIEW"
  | "MISSING_ATTESTATION"
  | "DUAL_APPROVAL_REQUIRED"
  | "POLICY_MISMATCH";

export interface ComplianceHoldRecord {
  runId: string;
  status: ComplianceHoldStatus;
  reasonCode?: ComplianceHoldReasonCode;
  placedAt?: string;
  releasedAt?: string;
  reviewedByRole?: string;
}

const VALID_HOLD_STATUSES: ReadonlySet<string> = new Set([
  "clear",
  "pending_review",
  "on_hold",
  "released",
  "escalated",
]);

const ALLOWED_TRANSITIONS: Record<ComplianceHoldStatus, readonly ComplianceHoldStatus[]> = {
  clear: ["pending_review", "on_hold"],
  pending_review: ["clear", "on_hold", "escalated", "released"],
  on_hold: ["pending_review", "released", "escalated"],
  escalated: ["on_hold", "released"],
  released: ["clear", "on_hold"],
};

export function isValidComplianceHoldStatus(status: unknown): status is ComplianceHoldStatus {
  return typeof status === "string" && VALID_HOLD_STATUSES.has(status);
}

export function canTransitionComplianceHold(
  from: ComplianceHoldStatus,
  to: ComplianceHoldStatus,
): boolean {
  if (from === to) return false;
  return ALLOWED_TRANSITIONS[from].includes(to);
}

export function isPayrollExecutionBlockedByHold(status: ComplianceHoldStatus): boolean {
  return status === "pending_review" || status === "on_hold" || status === "escalated";
}

export function describeComplianceHoldStatus(record: ComplianceHoldRecord): string {
  switch (record.status) {
    case "clear":
      return "Clear — no compliance hold active";
    case "pending_review":
      return "Pending compliance review";
    case "on_hold":
      return record.reasonCode
        ? `On compliance hold (${record.reasonCode})`
        : "On compliance hold";
    case "escalated":
      return record.reasonCode
        ? `Escalated compliance hold (${record.reasonCode})`
        : "Escalated compliance hold";
    case "released":
      return "Compliance hold released";
    default:
      return "Unknown compliance hold status";
  }
}

export function sanitizeComplianceHoldMessage(message: string): string {
  return message
    .replace(/\b(salary|grossPay|netPay|amount|employeeName|proof)\s*[:=]\s*[^\s,;]+/gi, "$1=[REDACTED]")
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[EMAIL_REDACTED]");
}
