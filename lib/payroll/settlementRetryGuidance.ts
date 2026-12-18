/**
 * Settlement retry guidance module (#1056).
 *
 * Evaluates settlement state, retry counters, cooldown windows, contract/asset
 * pause status, proof validity, and reconciliation state to return actionable,
 * privacy-safe operator guidance for retrying payroll settlements.
 *
 * Privacy guarantee:
 * Never inspects, logs, or echoes employee identities, salary amounts, wallet
 * addresses, or raw zero-knowledge proof payloads. Only opaque identifiers,
 * status flags, counts, and timestamps are evaluated.
 */

export type SettlementRetryOutcome = "allowed" | "deferred" | "blocked";

export type SettlementRetrySeverity = "info" | "warning" | "error";

export type SettlementRetryReasonCode =
  | "ALREADY_SETTLED"
  | "CONTRACT_PAUSED"
  | "ASSET_PAUSED"
  | "PROOF_EXPIRED"
  | "PROOF_INVALID"
  | "RUN_CANCELLED"
  | "RECONCILIATION_MISMATCH"
  | "RECONCILIATION_PENDING"
  | "COOLDOWN_ACTIVE"
  | "MAX_ATTEMPTS_REACHED"
  | "TRANSIENT_FAILURE_RETRY"
  | "RETRY_ELIGIBLE";

export interface SettlementRetryInput {
  /** Opaque payroll or settlement batch identifier. */
  batchId?: string | null;
  /** Number of settlement attempts already made (0 or greater). */
  attemptCount?: number;
  /** Maximum number of retry attempts allowed by policy. */
  maxAttempts?: number;
  /** Minimum cooldown window in seconds between retry attempts. */
  cooldownSeconds?: number;
  /** Unix timestamp in milliseconds of the last settlement attempt. */
  lastAttemptAt?: number | null;
  /** Current wall-clock timestamp in milliseconds (injected for determinism). */
  now?: number;
  /** Whether settlement has already completed on-chain. */
  isSettled?: boolean;
  /** Whether a verified on-chain settlement receipt already exists. */
  hasSettlementReceipt?: boolean;
  /** Current settlement lifecycle status. */
  status?:
    | "pending"
    | "failed"
    | "settled"
    | "cancelled"
    | "reconciling"
    | string
    | null;
  /** Whether payroll smart contracts are administratively paused. */
  isContractPaused?: boolean;
  /** Whether the payout asset/token is paused. */
  isAssetPaused?: boolean;
  /** Status of the associated zero-knowledge proof. */
  proofStatus?: "valid" | "expired" | "invalid" | "missing" | string | null;
  /** Status of post-failure settlement reconciliation. */
  reconciliationStatus?: "matched" | "pending" | "mismatch" | "failed" | string | null;
  /** Whether the latest failure was classified as transient (e.g. RPC timeout). */
  isTransientFailure?: boolean;
}

export interface SettlementRetryGuidance {
  batchId: string;
  outcome: SettlementRetryOutcome;
  severity: SettlementRetrySeverity;
  reason: SettlementRetryReasonCode;
  canRetry: boolean;
  attemptCount: number;
  maxAttempts: number;
  remainingAttempts: number;
  retryAfterSeconds: number | null;
  title: string;
  summary: string;
  guidance: string;
  nextSteps: string[];
  remediationHref?: string;
  remediationLabel?: string;
}

export const DEFAULT_SETTLEMENT_MAX_ATTEMPTS = 3;
export const DEFAULT_SETTLEMENT_COOLDOWN_SECONDS = 60;

export const SETTLEMENT_RETRY_OUTCOME_LABELS: Record<SettlementRetryOutcome, string> = {
  allowed: "Retry permitted",
  deferred: "Retry deferred",
  blocked: "Retry blocked",
};

const SAFE_BATCH_ID_PATTERN = /^[a-zA-Z0-9._:-]{1,64}$/;
const MS_PER_SECOND = 1_000;

function sanitizeBatchId(raw: string | null | undefined): string {
  if (typeof raw !== "string") return "unknown-batch";
  const trimmed = raw.trim();
  if (!trimmed || !SAFE_BATCH_ID_PATTERN.test(trimmed)) {
    return "unknown-batch";
  }
  return trimmed;
}

function normalizePositiveInt(value: number | undefined, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 1) {
    return fallback;
  }
  return Math.floor(value);
}

function normalizeNonNegativeInt(value: number | undefined, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    return fallback;
  }
  return Math.floor(value);
}

function normalizeTimestamp(value: number | null | undefined): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    return null;
  }
  return value;
}

/**
 * Formats a cooldown wait duration in seconds into a concise operator-facing string.
 */
export function formatSettlementRetryWait(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return "now";
  }
  const wholeSeconds = Math.ceil(seconds);
  if (wholeSeconds < 60) {
    return `${wholeSeconds} second${wholeSeconds === 1 ? "" : "s"}`;
  }
  const minutes = Math.floor(wholeSeconds / 60);
  const remSeconds = wholeSeconds % 60;
  if (remSeconds === 0) {
    return `${minutes} minute${minutes === 1 ? "" : "s"}`;
  }
  return `${minutes}m ${remSeconds}s`;
}

/**
 * Evaluates settlement retry eligibility and produces structured, privacy-safe
 * operator guidance. Pure function: never throws and never mutates inputs.
 */
export function evaluateSettlementRetryGuidance(
  input: SettlementRetryInput | null | undefined,
): SettlementRetryGuidance {
  const safeInput: SettlementRetryInput = input ?? {};
  const batchId = sanitizeBatchId(safeInput.batchId);
  const maxAttempts = normalizePositiveInt(
    safeInput.maxAttempts,
    DEFAULT_SETTLEMENT_MAX_ATTEMPTS,
  );
  const attemptCount = normalizeNonNegativeInt(safeInput.attemptCount, 0);
  const cooldownSeconds = normalizeNonNegativeInt(
    safeInput.cooldownSeconds,
    DEFAULT_SETTLEMENT_COOLDOWN_SECONDS,
  );
  const remainingAttempts = Math.max(0, maxAttempts - attemptCount);
  const normalizedStatus =
    typeof safeInput.status === "string" ? safeInput.status.trim().toLowerCase() : "";
  const normalizedProofStatus =
    typeof safeInput.proofStatus === "string"
      ? safeInput.proofStatus.trim().toLowerCase()
      : "";
  const normalizedReconciliation =
    typeof safeInput.reconciliationStatus === "string"
      ? safeInput.reconciliationStatus.trim().toLowerCase()
      : "";

  // 1. Prevent duplicate disbursement if already settled or receipt exists.
  if (
    Boolean(safeInput.isSettled) ||
    Boolean(safeInput.hasSettlementReceipt) ||
    normalizedStatus === "settled"
  ) {
    return {
      batchId,
      outcome: "blocked",
      severity: "error",
      reason: "ALREADY_SETTLED",
      canRetry: false,
      attemptCount,
      maxAttempts,
      remainingAttempts: 0,
      retryAfterSeconds: null,
      title: "Settlement Already Completed",
      summary: "This batch already has confirmed settlement finality on-chain.",
      guidance:
        "Settlement retry is permanently blocked to prevent duplicate disbursements. Verify the existing settlement receipt in History instead of re-submitting.",
      nextSteps: [
        "Inspect the confirmed settlement receipt in Transaction History",
        "Do not re-queue or submit another settlement transaction for this batch",
        "Export an audit summary if downstream accounting reconciliation is needed",
      ],
      remediationHref: "/history",
      remediationLabel: "View Settlement History",
    };
  }

  // 2. Cancelled runs cannot be retried.
  if (normalizedStatus === "cancelled") {
    return {
      batchId,
      outcome: "blocked",
      severity: "error",
      reason: "RUN_CANCELLED",
      canRetry: false,
      attemptCount,
      maxAttempts,
      remainingAttempts: 0,
      retryAfterSeconds: null,
      title: "Settlement Run Cancelled",
      summary: "Cancelled payroll runs cannot be settled or retried.",
      guidance:
        "Create a new payroll batch and complete standard approval and proof verification steps if disbursement is still required.",
      nextSteps: [
        "Confirm the cancellation record in Payroll History",
        "Create a new payroll draft if a replacement run is required",
      ],
      remediationHref: "/payroll/create",
      remediationLabel: "Create Replacement Batch",
    };
  }

  // 3. Smart contract pause guard.
  if (safeInput.isContractPaused) {
    return {
      batchId,
      outcome: "blocked",
      severity: "error",
      reason: "CONTRACT_PAUSED",
      canRetry: false,
      attemptCount,
      maxAttempts,
      remainingAttempts,
      retryAfterSeconds: null,
      title: "Settlement Paused — Smart Contracts Halted",
      summary: "Payroll smart contracts are currently paused by an administrator.",
      guidance:
        "Wait until contract operations resume before retrying settlement. Re-submitting while paused will fail and consume operator time.",
      nextSteps: [
        "Check contract pause status in Admin Settings",
        "Wait for administrative resumption notice",
        "Re-check settlement status before initiating a retry once resumed",
      ],
      remediationHref: "/admin",
      remediationLabel: "Review Contract Status",
    };
  }

  // 4. Payout asset pause guard.
  if (safeInput.isAssetPaused) {
    return {
      batchId,
      outcome: "blocked",
      severity: "error",
      reason: "ASSET_PAUSED",
      canRetry: false,
      attemptCount,
      maxAttempts,
      remainingAttempts,
      retryAfterSeconds: null,
      title: "Settlement Blocked — Payout Asset Paused",
      summary: "The configured settlement asset is currently paused.",
      guidance:
        "Do not retry or substitute the settlement asset without a new approval cycle. Wait for asset resumption and re-verify settlement state.",
      nextSteps: [
        "Review asset availability in Payroll Assets",
        "Wait for the asset issuer or administrator to resume transfers",
        "Confirm the batch remains unsettled before retrying",
      ],
      remediationHref: "/settings/assets",
      remediationLabel: "Review Payroll Assets",
    };
  }

  // 5. Proof validity checks before retrying settlement.
  if (normalizedProofStatus === "expired") {
    return {
      batchId,
      outcome: "blocked",
      severity: "error",
      reason: "PROOF_EXPIRED",
      canRetry: false,
      attemptCount,
      maxAttempts,
      remainingAttempts,
      retryAfterSeconds: null,
      title: "Settlement Blocked — Zero-Knowledge Proof Expired",
      summary: "The proof attached to this settlement batch has expired.",
      guidance:
        "Regenerate and validate a fresh zero-knowledge proof before retrying settlement.",
      nextSteps: [
        "Generate a fresh proof for this batch in Execute Payroll",
        "Confirm proof verification passes without key or version mismatches",
        "Retry settlement once the new proof is validated",
      ],
      remediationHref: "/payroll/execute",
      remediationLabel: "Regenerate Proof",
    };
  }

  if (normalizedProofStatus === "invalid" || normalizedProofStatus === "missing") {
    return {
      batchId,
      outcome: "blocked",
      severity: "error",
      reason: "PROOF_INVALID",
      canRetry: false,
      attemptCount,
      maxAttempts,
      remainingAttempts,
      retryAfterSeconds: null,
      title: "Settlement Blocked — Proof Verification Required",
      summary: "A valid verified zero-knowledge proof is required before settlement can retry.",
      guidance:
        "Run proof verification validation and resolve any reference, key, or commitment issues before retrying settlement.",
      nextSteps: [
        "Open Proof Verification to validate the proof reference and verification key",
        "Regenerate the proof if verification fails",
        "Return to settlement once verification succeeds",
      ],
      remediationHref: "/payroll/verify",
      remediationLabel: "Verify Proof",
    };
  }

  // 6. Reconciliation gates to prevent unsafe retries during uncertain chain state.
  if (normalizedReconciliation === "mismatch" || normalizedReconciliation === "failed") {
    return {
      batchId,
      outcome: "deferred",
      severity: "warning",
      reason: "RECONCILIATION_MISMATCH",
      canRetry: false,
      attemptCount,
      maxAttempts,
      remainingAttempts,
      retryAfterSeconds: null,
      title: "Settlement Deferred — Reconciliation Discrepancy",
      summary: "Ledger reconciliation detected a mismatch for this settlement batch.",
      guidance:
        "Resolve the reconciliation discrepancy before retrying settlement to avoid partial or duplicate payouts.",
      nextSteps: [
        "Review the reconciliation report for status discrepancies",
        "Confirm on-chain finality for any prior submission attempts",
        "Retry only after reconciliation confirms the batch is unsettled",
      ],
      remediationHref: "/payroll/reconciliation",
      remediationLabel: "Review Reconciliation",
    };
  }

  if (normalizedReconciliation === "pending" || normalizedStatus === "reconciling") {
    return {
      batchId,
      outcome: "deferred",
      severity: "warning",
      reason: "RECONCILIATION_PENDING",
      canRetry: false,
      attemptCount,
      maxAttempts,
      remainingAttempts,
      retryAfterSeconds: null,
      title: "Settlement Deferred — Reconciliation In Progress",
      summary: "A prior settlement attempt is still being reconciled against ledger state.",
      guidance:
        "Wait for reconciliation to finish before initiating another retry so an in-flight transaction is not duplicated.",
      nextSteps: [
        "Monitor reconciliation status until finality is determined",
        "Refresh settlement state once reconciliation completes",
        "Retry only if reconciliation confirms the previous attempt failed",
      ],
      remediationHref: "/payroll/reconciliation",
      remediationLabel: "Check Reconciliation Status",
    };
  }

  // 7. Attempt limit guard.
  if (attemptCount >= maxAttempts) {
    return {
      batchId,
      outcome: "deferred",
      severity: "warning",
      reason: "MAX_ATTEMPTS_REACHED",
      canRetry: false,
      attemptCount,
      maxAttempts,
      remainingAttempts: 0,
      retryAfterSeconds: null,
      title: "Settlement Retry Limit Reached",
      summary: `All ${maxAttempts} permitted settlement attempts have been used.`,
      guidance:
        "Automated retries are deferred after reaching the policy threshold. Escalate to an approver or administrator to investigate the root cause before re-queuing.",
      nextSteps: [
        "Review failure diagnostics and reconciliation logs",
        "Escalate to an administrator or approver for manual review",
        "Do not submit additional retries until the underlying issue is resolved",
      ],
      remediationHref: "/payroll/reconciliation",
      remediationLabel: "Inspect Diagnostics",
    };
  }

  // 8. Cooldown window guard.
  const lastAttemptAt = normalizeTimestamp(safeInput.lastAttemptAt);
  const now = normalizeTimestamp(safeInput.now) ?? Date.now();
  if (lastAttemptAt !== null && cooldownSeconds > 0) {
    const cooldownMs = cooldownSeconds * MS_PER_SECOND;
    const elapsedMs = Math.max(0, now - lastAttemptAt);
    const remainingMs = cooldownMs - elapsedMs;
    if (remainingMs > 0) {
      const retryAfterSeconds = Math.ceil(remainingMs / MS_PER_SECOND);
      return {
        batchId,
        outcome: "deferred",
        severity: "warning",
        reason: "COOLDOWN_ACTIVE",
        canRetry: false,
        attemptCount,
        maxAttempts,
        remainingAttempts,
        retryAfterSeconds,
        title: "Settlement Cooldown Active",
        summary: `Wait ${formatSettlementRetryWait(retryAfterSeconds)} before retrying settlement.`,
        guidance:
          `A short cooldown protects against overlapping submissions while network state settles. ${remainingAttempts} retry attempt${remainingAttempts === 1 ? "" : "s"} remaining once the cooldown expires.`,
        nextSteps: [
          `Wait ${formatSettlementRetryWait(retryAfterSeconds)} for the cooldown window to elapse`,
          "Confirm no prior settlement receipt appeared during the wait",
          "Re-submit the settlement batch once the cooldown clears",
        ],
      };
    }
  }

  // 9. Eligible to retry (transient failure vs general eligible).
  const nextAttemptNumber = attemptCount + 1;
  if (safeInput.isTransientFailure) {
    return {
      batchId,
      outcome: "allowed",
      severity: "info",
      reason: "TRANSIENT_FAILURE_RETRY",
      canRetry: true,
      attemptCount,
      maxAttempts,
      remainingAttempts,
      retryAfterSeconds: null,
      title: "Transient Settlement Failure — Safe to Retry",
      summary: `Previous attempt failed due to a transient network or RPC issue (attempt ${nextAttemptNumber} of ${maxAttempts}).`,
      guidance:
        `Retrying is permitted within policy (${remainingAttempts} attempt${remainingAttempts === 1 ? "" : "s"} remaining). Re-submitting reuses the validated batch commitment without exposing employee or salary data.`,
      nextSteps: [
        "Verify network connectivity and wallet readiness",
        "Submit the settlement retry",
        "Wait for on-chain confirmation before navigating away",
      ],
    };
  }

  return {
    batchId,
    outcome: "allowed",
    severity: "info",
    reason: "RETRY_ELIGIBLE",
    canRetry: true,
    attemptCount,
    maxAttempts,
    remainingAttempts,
    retryAfterSeconds: null,
    title: "Settlement Retry Permitted",
    summary: `Settlement retry is permitted within policy (attempt ${nextAttemptNumber} of ${maxAttempts}).`,
    guidance:
      `You have ${remainingAttempts} retry attempt${remainingAttempts === 1 ? "" : "s"} remaining. Confirm no on-chain receipt exists and proceed with settlement retry.`,
    nextSteps: [
      "Confirm the batch remains unsettled in Transaction History",
      "Proceed with settlement retry submission",
      "Monitor confirmation status until finality is recorded",
    ],
  };
}

/**
 * Convenience predicate returning whether a settlement batch can safely retry now.
 */
export function canSafelyRetrySettlement(
  input: SettlementRetryInput | null | undefined,
): boolean {
  return evaluateSettlementRetryGuidance(input).canRetry;
}
