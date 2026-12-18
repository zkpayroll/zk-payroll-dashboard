/**
 * Validation rules for payroll compliance hold status and operation gating.
 * Rejects invalid states and ensures sensitive payroll/employee/proof data is never surfaced.
 */

import {
  isPayrollExecutionBlockedByHold,
  isValidComplianceHoldStatus,
  type ComplianceHoldReasonCode,
  type ComplianceHoldStatus,
} from "./complianceHoldStatus";

export interface ComplianceHoldValidationResult {
  isValid: boolean;
  errors: string[];
  warnings: string[];
}

export interface ComplianceHoldSnapshot {
  runId: string;
  status: string;
  reasonCode?: ComplianceHoldReasonCode | string;
  placedAt?: string;
  releasedAt?: string;
  reviewedByRole?: string;
  [extraKey: string]: unknown;
}

const VALID_REASON_CODES: ReadonlySet<string> = new Set([
  "SANCTIONS_SCREENING",
  "THRESHOLD_REVIEW",
  "MISSING_ATTESTATION",
  "DUAL_APPROVAL_REQUIRED",
  "POLICY_MISMATCH",
]);

const SENSITIVE_KEYS: ReadonlySet<string> = new Set([
  "salary",
  "salaries",
  "amount",
  "grosspay",
  "netpay",
  "employeename",
  "employeeemail",
  "proof",
  "zkproof",
  "commitment",
]);

export function validateComplianceHoldState(
  snapshot: ComplianceHoldSnapshot,
  now: Date = new Date(),
): ComplianceHoldValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!snapshot || typeof snapshot !== "object") {
    return {
      isValid: false,
      errors: ["Invalid compliance hold snapshot"],
      warnings: [],
    };
  }

  if (!snapshot.runId || typeof snapshot.runId !== "string" || snapshot.runId.trim() === "") {
    errors.push("Compliance hold snapshot missing runId");
  }

  if (!isValidComplianceHoldStatus(snapshot.status)) {
    errors.push(`Unsupported compliance hold status: ${String(snapshot.status)}`);
    return { isValid: false, errors, warnings };
  }

  // Flag any sensitive payroll/employee/proof fields accidentally attached to hold state
  for (const key of Object.keys(snapshot)) {
    if (SENSITIVE_KEYS.has(key.toLowerCase())) {
      errors.push(`Compliance hold snapshot must not contain sensitive field "${key}"`);
    }
  }

  const status: ComplianceHoldStatus = snapshot.status;

  if (status === "on_hold" || status === "escalated") {
    if (!snapshot.placedAt) {
      errors.push(`Status "${status}" requires placedAt timestamp`);
    }
    if (!snapshot.reasonCode) {
      errors.push(`Status "${status}" requires reasonCode`);
    } else if (!VALID_REASON_CODES.has(snapshot.reasonCode)) {
      errors.push(`Invalid compliance hold reasonCode: ${String(snapshot.reasonCode)}`);
    }
  }

  if (snapshot.placedAt) {
    const placedMs = Date.parse(snapshot.placedAt);
    if (Number.isNaN(placedMs)) {
      errors.push("Invalid placedAt timestamp");
    } else if (status === "on_hold" || status === "escalated") {
      const ageDays = (now.getTime() - placedMs) / (1000 * 60 * 60 * 24);
      if (ageDays > 30) {
        warnings.push(
          `Compliance hold has remained active for ${Math.floor(ageDays)} days; review escalation.`,
        );
      }
    }
  }

  if (status === "released") {
    if (!snapshot.releasedAt) {
      errors.push('Status "released" requires releasedAt timestamp');
    } else {
      const releasedMs = Date.parse(snapshot.releasedAt);
      if (Number.isNaN(releasedMs)) {
        errors.push("Invalid releasedAt timestamp");
      } else if (snapshot.placedAt) {
        const placedMs = Date.parse(snapshot.placedAt);
        if (!Number.isNaN(placedMs) && releasedMs < placedMs) {
          errors.push("releasedAt cannot precede placedAt");
        }
      }
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
  };
}

export function validateOperationUnderComplianceHold(
  status: string,
  operation: "execute" | "amend" | "export" | "release",
): { allowed: boolean; reason?: string } {
  if (!isValidComplianceHoldStatus(status)) {
    return {
      allowed: false,
      reason: "Unknown compliance hold status; operation blocked for safety.",
    };
  }

  if ((operation === "execute" || operation === "amend") && isPayrollExecutionBlockedByHold(status)) {
    return {
      allowed: false,
      reason: `Cannot ${operation} payroll run while compliance status is "${status}".`,
    };
  }

  if (operation === "release" && status !== "on_hold" && status !== "escalated" && status !== "pending_review") {
    return {
      allowed: false,
      reason: `Cannot release compliance hold when status is "${status}".`,
    };
  }

  return { allowed: true };
}
