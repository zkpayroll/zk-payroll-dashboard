/**
 * Payroll adjustment preview results (#1067, #1068, #1069, #1070).
 *
 * Before an operator submits a salary commitment amendment ("payroll
 * adjustment") they need to know what reviewers will see and whether it can
 * go through. This module builds that preview from the privacy-safe amendment
 * metadata and checks that a preview is internally consistent and free of
 * sensitive data before it is rendered.
 *
 * Privacy rules (same as `lib/sdk/amendments.ts`):
 *   - Only commitment hashes (shortened), versions, the employee *reference*,
 *     period, asset code and status appear in a result.
 *   - Findings use fixed copy. Operator-provided free text (rationale, stale
 *     reason, policy reason) is never copied in, because it is the one place a
 *     salary figure could slip through.
 *   - Nothing in this module logs, and validation errors name the offending
 *     field only, never its value.
 *
 * The builder never throws: malformed input yields a `blocked` result with an
 * `INVALID_INPUT` finding so the UI always has something safe to show.
 */

import type { PayrollRun } from "@/types/models";
import type { SalaryCommitmentAmendment } from "@/lib/sdk/amendments";
import { validateAmendmentPlan } from "@/lib/sdk/amendments";
import { formatCommitmentShort } from "@/lib/privacy/amendments";
import {
  evaluateLateAdjustmentEscalation,
  lateAdjustmentEscalationLabel,
  type LateAdjustmentEscalationTier,
  type LateAdjustmentWindowPolicy,
} from "@/lib/payroll/lateAdjustmentEscalation";

// ─── Types ───────────────────────────────────────────────────────────────────

export type AdjustmentPreviewStatus = "ready" | "needs_attention" | "blocked";
export type AdjustmentPreviewSeverity = "error" | "warning" | "info";

export const ADJUSTMENT_PREVIEW_FINDING_CODES = [
  "INVALID_INPUT",
  "MISSING_EMPLOYEE_REFERENCE",
  "MISSING_PERIOD",
  "MISSING_COMMITMENT",
  "NO_OP_COMMITMENT",
  "VERSION_NOT_SEQUENTIAL",
  "STATUS_NOT_PENDING",
  "STALE_COMMITMENT",
  "POLICY_VIOLATION",
  "EMPLOYEE_NOT_IN_RUN",
  "INVALID_TIMESTAMPS",
  "LATE_ADJUSTMENT",
  "MISSING_RATIONALE",
] as const;

export type AdjustmentPreviewFindingCode = (typeof ADJUSTMENT_PREVIEW_FINDING_CODES)[number];

export interface AdjustmentPreviewFinding {
  code: AdjustmentPreviewFindingCode;
  severity: AdjustmentPreviewSeverity;
  /** Fixed, privacy-safe copy. */
  message: string;
  /** What the operator should do next. Fixed copy as well. */
  action: string;
}

export interface AdjustmentPreviewEscalation {
  tier: LateAdjustmentEscalationTier;
  label: string;
  hoursLate: number;
}

export interface AdjustmentPreviewResult {
  amendmentId: string;
  /** Privacy-safe reference such as "Employee #12". Never a name. */
  employeeReference: string;
  period: string;
  assetCode: string;
  status: AdjustmentPreviewStatus;
  /** True unless the preview is blocked. Warnings do not stop a submission. */
  canSubmit: boolean;
  versionTransition: { from: number; to: number };
  /** Shortened commitment digests; never the full value. */
  commitments: { previous: string; next: string };
  findings: AdjustmentPreviewFinding[];
  counts: { errors: number; warnings: number; info: number };
  escalation: AdjustmentPreviewEscalation | null;
  summary: string;
}

export interface AdjustmentPreviewInput {
  amendment: SalaryCommitmentAmendment | null | undefined;
  /** When given, the employee must be part of this run. */
  originalRun?: Pick<PayrollRun, "id" | "employeeIds"> | null;
  /** ISO time the payroll period closed; with `requestedAt` and `latePolicy` enables the lateness check. */
  periodClosedAt?: string;
  /** ISO time the adjustment is being requested. */
  requestedAt?: string;
  latePolicy?: LateAdjustmentWindowPolicy;
}

// ─── Limits ──────────────────────────────────────────────────────────────────

export const MAX_PREVIEW_FINDINGS = 50;
export const MAX_PREVIEW_TEXT_LENGTH = 300;
export const MAX_PREVIEW_IDENTIFIER_LENGTH = 64;

/** Values that look like secrets or raw amounts. Shared with the validator so the two agree. */
export const SENSITIVE_VALUE_PATTERNS: readonly RegExp[] = [
  /\bS[A-Z2-7]{55}\b/, // Stellar secret seed
  /\b(?:0x)?[0-9a-fA-F]{40,}\b/, // full hash / key material
  /\b\d[\d,]*(?:\.\d+)?\s?(?:USDC|EURC|XLM|USD|EUR)\b/i, // amount with an asset
  /[$€£]\s?\d/, // currency symbol amount
];

export function looksSensitive(value: string): boolean {
  return SENSITIVE_VALUE_PATTERNS.some((pattern) => pattern.test(value));
}

const SEVERITY_ORDER: Record<AdjustmentPreviewSeverity, number> = { error: 0, warning: 1, info: 2 };

// ─── Findings ────────────────────────────────────────────────────────────────

const FINDING_COPY: Record<
  AdjustmentPreviewFindingCode,
  { severity: AdjustmentPreviewSeverity; message: string; action: string }
> = {
  INVALID_INPUT: {
    severity: "error",
    message: "The adjustment details are missing or malformed, so no preview can be produced.",
    action: "Reload the amendment from the latest on-chain commitment and try again.",
  },
  MISSING_EMPLOYEE_REFERENCE: {
    severity: "error",
    message: "A privacy-safe employee reference is required so reviewers can identify the change without salary values.",
    action: "Add the employee reference to the amendment.",
  },
  MISSING_PERIOD: {
    severity: "error",
    message: "A payroll period is required so the adjustment applies to the correct cycle.",
    action: "Select the payroll period this adjustment belongs to.",
  },
  MISSING_COMMITMENT: {
    severity: "error",
    message: "Both the current and the proposed commitment hashes are required.",
    action: "Regenerate the encrypted commitment before previewing again.",
  },
  NO_OP_COMMITMENT: {
    severity: "error",
    message: "The proposed commitment matches the current commitment, so there is nothing to approve.",
    action: "Change the compensation and regenerate the commitment, or discard this adjustment.",
  },
  VERSION_NOT_SEQUENTIAL: {
    severity: "error",
    message: "The commitment version must advance by exactly one step.",
    action: "Regenerate the amendment from the latest on-chain version.",
  },
  STATUS_NOT_PENDING: {
    severity: "error",
    message: "Only pending adjustments can be submitted for review.",
    action: "Create a new pending adjustment instead.",
  },
  STALE_COMMITMENT: {
    severity: "error",
    message: "A newer commitment version already exists on-chain, so this adjustment is stale.",
    action: "Request a fresh adjustment against the latest commitment version.",
  },
  POLICY_VIOLATION: {
    severity: "error",
    message: "This adjustment violates the current approval policy.",
    action: "Change the adjustment to meet policy requirements, or ask an administrator to review the policy.",
  },
  EMPLOYEE_NOT_IN_RUN: {
    severity: "error",
    message: "The employee is not part of the selected payroll run.",
    action: "Check the run's employee roster before adjusting.",
  },
  INVALID_TIMESTAMPS: {
    severity: "warning",
    message: "The period close or request time could not be read, so the lateness check was skipped.",
    action: "Verify the period dates before submitting.",
  },
  LATE_ADJUSTMENT: {
    severity: "warning",
    message: "This adjustment is past the execution grace period and needs escalated review.",
    action: "Submit it for the escalated reviewer shown in the preview.",
  },
  MISSING_RATIONALE: {
    severity: "info",
    message: "No rationale was added. Reviewers will not know why this changed.",
    action: "Add a short rationale that does not include salary amounts.",
  },
};

function finding(code: AdjustmentPreviewFindingCode): AdjustmentPreviewFinding {
  return { code, ...FINDING_COPY[code] };
}

function sortFindings(findings: AdjustmentPreviewFinding[]): AdjustmentPreviewFinding[] {
  const codeIndex = (code: AdjustmentPreviewFindingCode) => ADJUSTMENT_PREVIEW_FINDING_CODES.indexOf(code);
  return [...findings].sort(
    (a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || codeIndex(a.code) - codeIndex(b.code),
  );
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/** Operator-controlled identifier, capped, and dropped entirely if it looks sensitive. */
function identifier(value: unknown): string {
  const trimmed = text(value);
  return looksSensitive(trimmed) ? "" : cap(trimmed, MAX_PREVIEW_IDENTIFIER_LENGTH);
}

function cap(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

function safeVersion(value: unknown): number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

function countFindings(findings: AdjustmentPreviewFinding[]): AdjustmentPreviewResult["counts"] {
  return {
    errors: findings.filter((f) => f.severity === "error").length,
    warnings: findings.filter((f) => f.severity === "warning").length,
    info: findings.filter((f) => f.severity === "info").length,
  };
}

function deriveStatus(
  counts: AdjustmentPreviewResult["counts"],
  escalation: AdjustmentPreviewEscalation | null,
): AdjustmentPreviewStatus {
  if (counts.errors > 0) return "blocked";
  if (counts.warnings > 0 || (escalation !== null && escalation.tier !== "none")) return "needs_attention";
  return "ready";
}

export function describeAdjustmentPreviewSummary(
  status: AdjustmentPreviewStatus,
  counts: AdjustmentPreviewResult["counts"],
): string {
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  switch (status) {
    case "blocked":
      return `Blocked: ${plural(counts.errors, "issue")} must be fixed before this adjustment can be submitted.`;
    case "needs_attention":
      return `Can be submitted, with ${plural(counts.warnings, "warning")} to review first.`;
    case "ready":
    default:
      return "Ready to submit. No issues found.";
  }
}

function invalidInputResult(): AdjustmentPreviewResult {
  const findings = [finding("INVALID_INPUT")];
  const counts = countFindings(findings);
  return {
    amendmentId: "unknown",
    employeeReference: "Unknown employee",
    period: "—",
    assetCode: "—",
    status: "blocked",
    canSubmit: false,
    versionTransition: { from: 0, to: 0 },
    commitments: { previous: "—", next: "—" },
    findings,
    counts,
    escalation: null,
    summary: describeAdjustmentPreviewSummary("blocked", counts),
  };
}

// ─── Builder ─────────────────────────────────────────────────────────────────

/**
 * Builds the preview an operator sees before submitting an adjustment.
 * Pure and deterministic: callers pass the timestamps in.
 */
export function buildAdjustmentPreviewResult(input: AdjustmentPreviewInput): AdjustmentPreviewResult {
  const amendment = input?.amendment;
  if (!amendment || typeof amendment !== "object") return invalidInputResult();

  const employeeReference = identifier(amendment.employeeReference);
  const period = identifier(amendment.period);
  const previousCommitment = text(amendment.previousCommitment);
  const nextCommitment = text(amendment.nextCommitment);
  const previousVersion = safeVersion(amendment.previousVersion);
  const commitmentVersion = safeVersion(amendment.commitmentVersion);
  const assetCode = identifier(amendment.asset?.code);

  const findings: AdjustmentPreviewFinding[] = [];
  const add = (code: AdjustmentPreviewFindingCode) => findings.push(finding(code));

  if (!employeeReference) add("MISSING_EMPLOYEE_REFERENCE");
  if (!period) add("MISSING_PERIOD");
  if (!previousCommitment || !nextCommitment) add("MISSING_COMMITMENT");
  else if (previousCommitment === nextCommitment) add("NO_OP_COMMITMENT");

  const versionsValid =
    typeof amendment.previousVersion === "number" &&
    typeof amendment.commitmentVersion === "number" &&
    Number.isSafeInteger(amendment.previousVersion) &&
    Number.isSafeInteger(amendment.commitmentVersion);
  if (!versionsValid || commitmentVersion !== previousVersion + 1) add("VERSION_NOT_SEQUENTIAL");

  // Reuse the existing plan validation for stale / policy / status so the two
  // stay in agreement. Only its booleans are used; its free-text reasons are not.
  const plan = validateAmendmentPlan(amendment);
  if (plan.isStale) add("STALE_COMMITMENT");
  else if (!plan.isPolicyValid) add("POLICY_VIOLATION");
  if (amendment.approvalStatus !== "pending") add("STATUS_NOT_PENDING");

  const roster = input.originalRun?.employeeIds;
  const employeeId = text(amendment.employeeId);
  if (Array.isArray(roster) && roster.length > 0 && employeeId && !roster.includes(employeeId)) {
    add("EMPLOYEE_NOT_IN_RUN");
  }

  let escalation: AdjustmentPreviewEscalation | null = null;
  if (input.periodClosedAt !== undefined && input.requestedAt !== undefined && input.latePolicy) {
    const datesReadable =
      Number.isFinite(new Date(input.periodClosedAt).getTime()) &&
      Number.isFinite(new Date(input.requestedAt).getTime());
    if (!datesReadable) {
      add("INVALID_TIMESTAMPS");
    } else {
      const late = evaluateLateAdjustmentEscalation(input.periodClosedAt, input.requestedAt, input.latePolicy);
      escalation = {
        tier: late.escalationTier,
        label: lateAdjustmentEscalationLabel(late.escalationTier),
        hoursLate: late.hoursLate,
      };
      if (late.isLate) add("LATE_ADJUSTMENT");
    }
  }

  if (!text(amendment.reason)) add("MISSING_RATIONALE");

  const sorted = sortFindings(findings);
  const counts = countFindings(sorted);
  const status = deriveStatus(counts, escalation);

  return {
    amendmentId: identifier(amendment.id) || "unknown",
    employeeReference: employeeReference || "Unknown employee",
    period: period || "—",
    assetCode: assetCode || "—",
    status,
    canSubmit: status !== "blocked",
    versionTransition: { from: previousVersion, to: commitmentVersion },
    commitments: {
      previous: formatCommitmentShort(previousCommitment),
      next: formatCommitmentShort(nextCommitment),
    },
    findings: sorted,
    counts,
    escalation,
    summary: describeAdjustmentPreviewSummary(status, counts),
  };
}
