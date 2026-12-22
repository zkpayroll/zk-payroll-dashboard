/**
 * Payroll run archival status validation (#1219).
 *
 * Decides whether a payroll run record is eligible to be archived and, when
 * it is not, returns an actionable blocker code and privacy-safe message.
 * The validator never reads or echoes payroll amounts, employee identities,
 * or wallet contents.
 *
 * Archival is blocked when:
 * - the run record is missing or malformed,
 * - the run has an unresolved dispute,
 * - settlement is still pending (finality not yet confirmed),
 * - the run is already archived (archival is not idempotent by design), or
 * - the run has not reached a final lifecycle status
 *   (finalized / verified / completed / archived).
 */

import {
  classifyRecordSettlementState,
  type RecordSettlementClassification,
} from "@/src/audit/recordRetention";
import type { PayrollRunArchivalRecord } from "./payrollRunArchivalStatus";

export type PayrollRunArchivalBlockerCode =
  | "RUN_NOT_FOUND"
  | "DISPUTED_RUN"
  | "SETTLEMENT_PENDING"
  | "ALREADY_ARCHIVED"
  | "NOT_FINALIZED";

export type PayrollRunArchivalRiskLevel = "safe" | "blocked";

export interface PayrollRunArchivalValidationResult {
  /** True when the run may be archived. */
  allowed: boolean;
  riskLevel: PayrollRunArchivalRiskLevel;
  /** Machine-readable blocker code, or null when allowed. */
  blockerCode: PayrollRunArchivalBlockerCode | null;
  /** Privacy-safe, actionable operator message. */
  message: string;
  details: {
    isArchived: boolean;
    isDisputed: boolean;
    settlementPending: boolean;
    settlementState: RecordSettlementClassification;
    status: string | null;
  };
}

/** Lifecycle statuses that make a run eligible for archival. */
const ARCHIVABLE_STATUSES = new Set([
  "finalized",
  "verified",
  "completed",
  "archived",
]);

function blocked(
  blockerCode: PayrollRunArchivalBlockerCode,
  message: string,
  details: PayrollRunArchivalValidationResult["details"],
): PayrollRunArchivalValidationResult {
  return {
    allowed: false,
    riskLevel: "blocked",
    blockerCode,
    message,
    details,
  };
}

function allowed(
  message: string,
  details: PayrollRunArchivalValidationResult["details"],
): PayrollRunArchivalValidationResult {
  return {
    allowed: true,
    riskLevel: "safe",
    blockerCode: null,
    message,
    details,
  };
}

/**
 * Validates whether a payroll run record may be archived.
 *
 * @param run The run record to validate (null/undefined is treated as missing).
 * @returns Structured validation result with blocker details.
 */
export function validatePayrollRunArchival(
  run: PayrollRunArchivalRecord | null | undefined,
): PayrollRunArchivalValidationResult {
  if (!run || typeof run !== "object") {
    return blocked("RUN_NOT_FOUND", "Payroll run record not found. Refresh the list and try again.", {
      isArchived: false,
      isDisputed: false,
      settlementPending: false,
      settlementState: "unspecified",
      status: null,
    });
  }

  const rawStatus = typeof run.status === "string" ? run.status.trim().toLowerCase() : null;
  const isDisputed = run.isDisputed === true || rawStatus === "disputed";
  const settlementState = classifyRecordSettlementState({
    settlementPending: run.settlementPending,
    settlementStatus: run.settlementStatus,
  });
  const settlementPending = settlementState === "pending";
  const isArchived = run.isArchived === true || rawStatus === "archived";

  const details: PayrollRunArchivalValidationResult["details"] = {
    isArchived,
    isDisputed,
    settlementPending,
    settlementState,
    status: rawStatus,
  };

  if (isDisputed) {
    return blocked(
      "DISPUTED_RUN",
      "This payroll run has an unresolved dispute and cannot be archived until compliance review is completed.",
      details,
    );
  }

  if (settlementPending) {
    return blocked(
      "SETTLEMENT_PENDING",
      "Settlement is still pending for this payroll run. Wait until settlement is finalized before archiving.",
      details,
    );
  }

  if (isArchived) {
    return blocked(
      "ALREADY_ARCHIVED",
      "This payroll run is already archived. Unarchive it first if archival metadata needs to change.",
      details,
    );
  }

  if (!rawStatus || !ARCHIVABLE_STATUSES.has(rawStatus)) {
    return blocked(
      "NOT_FINALIZED",
      "This payroll run has not reached a final status. Finalize execution and settlement before archiving.",
      details,
    );
  }

  return allowed(
    "This payroll run is finalized and safe to archive.",
    details,
  );
}
