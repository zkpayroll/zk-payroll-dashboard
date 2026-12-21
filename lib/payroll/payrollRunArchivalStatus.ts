/**
 * Payroll run archival status display (#1220).
 *
 * Evaluates a payroll run record into a single, privacy-safe display status
 * the dashboard can render as a badge. The evaluator never surfaces payroll
 * amounts, employee identities, or wallet contents — only lifecycle state,
 * archival timestamps, and settlement finality.
 *
 * Status precedence (most severe first):
 * 1. disputed — the run has an open dispute and must not be treated as archived.
 * 2. settlement_pending — settlement is still in flight; archival state is
 *    provisional until finality is confirmed.
 * 3. archived — the run is stored in the archive center.
 * 4. the run's own lifecycle status (finalized / verified / completed / active).
 */

import {
  classifyRecordSettlementState,
  type RecordSettlementClassification,
} from "@/src/audit/recordRetention";

/** Minimal structural shape of a payroll run record for archival display. */
export interface PayrollRunArchivalRecord {
  status?: string | null;
  isArchived?: boolean;
  isDisputed?: boolean;
  archivedAt?: string | null;
  settlementStatus?: string | null;
  settlementPending?: boolean;
}

export type PayrollRunArchivalDisplayStatus =
  | "disputed"
  | "settlement_pending"
  | "archived"
  | "finalized"
  | "verified"
  | "completed"
  | "active"
  | "unknown";

export type ArchivalBadgeVariant =
  | "neutral"
  | "info"
  | "success"
  | "warning"
  | "danger";

export interface PayrollRunArchivalStatusView {
  /** Canonical display status after precedence resolution. */
  status: PayrollRunArchivalDisplayStatus;
  /** Short label suitable for a badge. */
  label: string;
  /** Semantic badge variant for styling. */
  badgeVariant: ArchivalBadgeVariant;
  /** Privacy-safe, human-readable explanation of the status. */
  description: string;
  isArchived: boolean;
  isDisputed: boolean;
  archivedAt: string | null;
  settlementPending: boolean;
  settlementState: RecordSettlementClassification;
}

const STATUS_META: Record<
  PayrollRunArchivalDisplayStatus,
  { label: string; badgeVariant: ArchivalBadgeVariant }
> = {
  disputed: { label: "Disputed", badgeVariant: "danger" },
  settlement_pending: { label: "Settlement Pending", badgeVariant: "warning" },
  archived: { label: "Archived", badgeVariant: "neutral" },
  finalized: { label: "Finalized", badgeVariant: "info" },
  verified: { label: "Verified", badgeVariant: "success" },
  completed: { label: "Completed", badgeVariant: "success" },
  active: { label: "Active", badgeVariant: "info" },
  unknown: { label: "Unknown", badgeVariant: "neutral" },
};

const LIFECYCLE_STATUS_MAP: Record<string, PayrollRunArchivalDisplayStatus> = {
  finalized: "finalized",
  verified: "verified",
  completed: "completed",
  archived: "archived",
  active: "active",
  draft: "active",
};

function formatTimestamp(value: string | null | undefined): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function describeStatus(
  status: PayrollRunArchivalDisplayStatus,
  archivedAt: string | null,
  settlementPending: boolean,
): string {
  switch (status) {
    case "disputed":
      return "This payroll run has an unresolved dispute and is not safe to archive until compliance review is completed.";
    case "settlement_pending":
      return "Settlement is still pending, so archival status may change once finality is confirmed.";
    case "archived": {
      const when = archivedAt ? ` on ${archivedAt}` : "";
      return `This payroll run was archived${when} and is read-only in the archive center.`;
    }
    case "finalized":
      return "This payroll run is finalized and eligible for archival.";
    case "verified":
      return "This payroll run is verified and eligible for archival.";
    case "completed":
      return "This payroll run is completed and eligible for archival.";
    case "active":
      return settlementPending
        ? "This payroll run is still active; archive it once execution and settlement complete."
        : "This payroll run is still active and has not been archived.";
    default:
      return "Archival status for this payroll run is unknown.";
  }
}

/**
 * Resolves the display status for a payroll run record.
 *
 * @param run The run record (or null/undefined for an unknown run).
 * @returns A structured, privacy-safe view for badge rendering.
 */
export function evaluatePayrollRunArchivalStatus(
  run: PayrollRunArchivalRecord | null | undefined,
): PayrollRunArchivalStatusView {
  if (!run) {
    return {
      status: "unknown",
      ...STATUS_META.unknown,
      description: "No payroll run record was provided; archival status is unknown.",
      isArchived: false,
      isDisputed: false,
      archivedAt: null,
      settlementPending: false,
      settlementState: "unspecified",
    };
  }

  const isDisputed = run.isDisputed === true || run.status === "disputed";
  const settlementState = classifyRecordSettlementState({
    settlementPending: run.settlementPending,
    settlementStatus: run.settlementStatus,
  });
  const settlementPending = settlementState === "pending";
  const isArchived = run.isArchived === true || run.status === "archived";
  const archivedAt = formatTimestamp(run.archivedAt ?? null);

  let status: PayrollRunArchivalDisplayStatus;
  if (isDisputed) {
    status = "disputed";
  } else if (settlementPending) {
    status = "settlement_pending";
  } else if (isArchived) {
    status = "archived";
  } else {
    const raw = typeof run.status === "string" ? run.status.trim().toLowerCase() : "";
    status = LIFECYCLE_STATUS_MAP[raw] ?? "unknown";
  }

  const meta = STATUS_META[status];
  return {
    status,
    label: meta.label,
    badgeVariant: meta.badgeVariant,
    description: describeStatus(status, archivedAt, settlementPending),
    isArchived,
    isDisputed,
    archivedAt,
    settlementPending,
    settlementState,
  };
}
