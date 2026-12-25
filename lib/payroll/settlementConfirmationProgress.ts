/**
 * Settlement confirmation progress tracking (#1059).
 *
 * Tracks the progression of settlement confirmation through discrete stages:
 * submission, network verification, on-chain finality, and reconciliation.
 *
 * Stage order: pending_submission → submitted → in_flight →
 * confirmed_on_chain → reconciling → reconciliation_complete. A failed or
 * cancelled settlement moves to the terminal `settlement_failed` stage, where
 * no stage is shown as reached.
 *
 * Privacy guarantee:
 * Never inspects, logs, or echoes employee identities, salary amounts, wallet
 * addresses, or raw zero-knowledge proof payloads. Only stage names, timestamps,
 * counts, and status flags are exposed.
 *
 * Operator and developer guide: docs/SETTLEMENT_CONFIRMATION_PROGRESS.md (#1141).
 */

import type { PayrollRun, PayrollTransaction } from "@/types/models";

export type SettlementConfirmationStage =
  | "pending_submission"
  | "submitted"
  | "in_flight"
  | "confirmed_on_chain"
  | "reconciling"
  | "reconciliation_complete"
  | "settlement_failed";

export type SettlementConfirmationSeverity = "info" | "warning" | "error" | "success";

export interface SettlementConfirmationStageInfo {
  /** Human-readable label for the current stage. */
  label: string;
  /** Descriptive message about what is happening at this stage. */
  description: string;
  /** Whether this stage is terminal (settlement complete or failed). */
  isTerminal: boolean;
  /** Estimated duration in seconds, when available. */
  estimatedDurationSeconds?: number | null;
}

/** One row of the progress timeline, in stage order. */
export interface SettlementConfirmationProgressEntry {
  /** Stage identifier. */
  stage: SettlementConfirmationStage;
  /** Whether this stage has been reached. */
  reached: boolean;
  /** Epoch ms timestamp when this stage was entered, if reached. */
  enteredAt?: number | null;
  /** Epoch ms timestamp when this stage exited, if completed. */
  exitedAt?: number | null;
  /** Optional status or outcome specific to this stage. */
  status?: string | null;
}

/** Evaluated, display-ready progress. Safe to render and log. */
export interface SettlementConfirmationProgress {
  /** Opaque payroll or settlement batch identifier. */
  batchId: string;
  /** Currently active stage. */
  currentStage: SettlementConfirmationStage;
  /**
   * False when a stage, status or reconciliation status was reported but
   * none of it could be understood. `currentStage` then falls back to
   * `pending_submission` for the timeline, while the message, next action and
   * summary say that progress is unavailable and warn against resubmitting.
   */
  stageRecognized: boolean;
  /** Current severity level reflecting the state's urgency. */
  severity: SettlementConfirmationSeverity;
  /** Progress through all stages (stages before current are reached=true). */
  stages: SettlementConfirmationProgressEntry[];
  /** Overall progress percentage (0-100). */
  progressPercent: number;
  /** Human-readable summary of current progress. */
  summary: string;
  /** Detailed message for the current stage. */
  currentStageMessage: string;
  /** Recommended next action for the operator. */
  nextAction?: string | null;
  /** Epoch ms of the last stage change. */
  lastUpdatedAt: number;
  /** Total elapsed time from submission to current stage, in seconds. */
  elapsedSeconds: number;
  /** Estimated time remaining, in seconds (null if indeterminate). */
  estimatedRemainingSeconds?: number | null;
}

/**
 * Raw settlement state from the API or store. Every field is optional and
 * untrusted; see `evaluateSettlementConfirmationProgress` for normalization.
 */
export interface SettlementConfirmationProgressInput {
  /** Opaque payroll or settlement batch identifier. */
  batchId?: string | null;
  /** Current settlement lifecycle stage or status name. */
  currentStage?:
    | "pending_submission"
    | "submitted"
    | "in_flight"
    | "confirmed_on_chain"
    | "reconciling"
    | "reconciliation_complete"
    | "settlement_failed"
    | string
    | null;
  /** Current settlement lifecycle status (may differ from stage). */
  status?:
    | "pending"
    | "submitted"
    | "settled"
    | "failed"
    | "cancelled"
    | "reconciling"
    | string
    | null;
  /** Epoch ms timestamp of submission. */
  submittedAt?: number | null;
  /** Epoch ms timestamp when on-chain confirmation was recorded. */
  confirmedAt?: number | null;
  /** Epoch ms timestamp when reconciliation started. */
  reconciliationStartedAt?: number | null;
  /** Epoch ms timestamp when reconciliation completed. */
  reconciliationCompletedAt?: number | null;
  /** Reconciliation outcome status. */
  reconciliationStatus?: "pending" | "matched" | "mismatched" | "failed" | string | null;
  /** Approximate count of payments submitted in this settlement. */
  paymentCount?: number;
  /** Approximate count of payments confirmed on-chain so far. */
  confirmedPaymentCount?: number;
  /** Whether the batch is explicitly cancelled. */
  isCancelled?: boolean;
  /** Current wall-clock timestamp in milliseconds (injected for determinism). */
  now?: number;
}

const STAGE_LABELS: Record<SettlementConfirmationStage, SettlementConfirmationStageInfo> = {
  pending_submission: {
    label: "Awaiting submission",
    description:
      "Settlement has been prepared and is awaiting operator submission to the blockchain.",
    isTerminal: false,
    estimatedDurationSeconds: null,
  },
  submitted: {
    label: "Submitted",
    description:
      "Settlement transaction has been submitted to the network. Waiting for transaction pool inclusion.",
    isTerminal: false,
    estimatedDurationSeconds: 10,
  },
  in_flight: {
    label: "In flight",
    description:
      "Settlement transaction is confirmed in the transaction pool and is being validated and finalized.",
    isTerminal: false,
    estimatedDurationSeconds: 30,
  },
  confirmed_on_chain: {
    label: "Confirmed on-chain",
    description:
      "Settlement transaction has achieved finality on the blockchain. All payments are on-chain.",
    isTerminal: false,
    estimatedDurationSeconds: 5,
  },
  reconciling: {
    label: "Reconciling",
    description:
      "Post-settlement reconciliation is in progress. Verifying that on-chain state matches expected outcomes.",
    isTerminal: false,
    estimatedDurationSeconds: 60,
  },
  reconciliation_complete: {
    label: "Reconciliation complete",
    description:
      "Settlement has been fully reconciled. All payoffs match expected outcomes. Settlement is finalized.",
    isTerminal: true,
    estimatedDurationSeconds: null,
  },
  settlement_failed: {
    label: "Settlement failed",
    description:
      "Settlement transaction failed or was rejected. No on-chain changes were made. Retry is available.",
    isTerminal: true,
    estimatedDurationSeconds: null,
  },
};

const SAFE_BATCH_ID_PATTERN = /^[a-zA-Z0-9._:-]{1,64}$/;

function sanitizeBatchId(raw: string | null | undefined): string {
  if (typeof raw !== "string") return "unknown-batch";
  const trimmed = raw.trim();
  if (!trimmed || !SAFE_BATCH_ID_PATTERN.test(trimmed)) {
    return "unknown-batch";
  }
  return trimmed;
}

function normalizeTimestamp(value: number | null | undefined): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    return null;
  }
  return value;
}

function normalizeNonNegativeInt(value: number | undefined, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    return fallback;
  }
  return Math.floor(value);
}

/**
 * Maps a stage or status name (case-insensitive, aliases allowed) to a stage.
 * Returns null for missing or unrecognized names so the caller can tell
 * "no data" and "data we don't understand" apart.
 */
function mapToStage(input: string | null | undefined): SettlementConfirmationStage | null {
  if (typeof input !== "string") {
    return null;
  }

  const normalized = input.trim().toLowerCase();

  switch (normalized) {
    case "pending_submission":
    case "pending":
      return "pending_submission";
    case "submitted":
      return "submitted";
    case "in_flight":
    case "processing":
      return "in_flight";
    case "confirmed_on_chain":
    case "confirmed":
    case "finalized":
    case "settled":
      return "confirmed_on_chain";
    case "reconciling":
    case "reconciliation_pending":
      return "reconciling";
    case "reconciliation_complete":
    case "reconciliation_matched":
      return "reconciliation_complete";
    case "settlement_failed":
    case "failed":
      return "settlement_failed";
    default:
      return null;
  }
}

/** Infers a stage from the lifecycle `status` and reconciliation outcome. */
function inferStageFromStatus(
  status: string | null | undefined,
  reconciliationStatus: string | null | undefined,
): SettlementConfirmationStage | null {
  const s = typeof status === "string" ? status.trim().toLowerCase() : "";
  const r =
    typeof reconciliationStatus === "string" ? reconciliationStatus.trim().toLowerCase() : "";
  if (s === "settled" || s === "confirmed_on_chain") return "confirmed_on_chain";
  if (s === "submitted") return "submitted";
  if (s === "failed" || s === "cancelled") return "settlement_failed";
  // A failed or mismatched reconciliation means the settlement did not
  // finish cleanly; it is reported as failed so a retry path is offered.
  if (r === "failed" || r === "mismatched") return "settlement_failed";
  if (s === "reconciling" || r === "pending") return "reconciling";
  if (r === "matched") return "reconciliation_complete";
  if (s === "pending") return "pending_submission";
  return null;
}

function determineStagePriority(stage: SettlementConfirmationStage): number {
  const priorities: Record<SettlementConfirmationStage, number> = {
    pending_submission: 0,
    submitted: 1,
    in_flight: 2,
    confirmed_on_chain: 3,
    reconciling: 4,
    reconciliation_complete: 5,
    settlement_failed: -1, // Terminal but not progressive
  };
  return priorities[stage] ?? 0;
}

function calculateProgressPercent(
  stage: SettlementConfirmationStage,
): number {
  const stageProgression: Record<SettlementConfirmationStage, number> = {
    pending_submission: 10,
    submitted: 25,
    in_flight: 40,
    confirmed_on_chain: 70,
    reconciling: 85,
    reconciliation_complete: 100,
    settlement_failed: 0,
  };
  return stageProgression[stage] ?? 0;
}

function getSeverity(stage: SettlementConfirmationStage): SettlementConfirmationSeverity {
  switch (stage) {
    case "reconciliation_complete":
      return "success";
    case "settlement_failed":
      return "error";
    case "reconciling":
      return "warning";
    default:
      return "info";
  }
}

function buildProgressEntries(
  currentStage: SettlementConfirmationStage,
  timestamps: {
    submittedAt: number | null;
    confirmedAt: number | null;
    reconciliationStartedAt: number | null;
    reconciliationCompletedAt: number | null;
  },
): SettlementConfirmationProgressEntry[] {
  const stageSequence: SettlementConfirmationStage[] = [
    "pending_submission",
    "submitted",
    "in_flight",
    "confirmed_on_chain",
    "reconciling",
    "reconciliation_complete",
  ];

  const isFailed = currentStage === "settlement_failed";
  const currentPriority = determineStagePriority(currentStage);
  const enteredAtByStage: Record<SettlementConfirmationStage, number | null> = {
    pending_submission: null,
    submitted: timestamps.submittedAt,
    // There is no separate "entered pool" timestamp in the input.
    in_flight: null,
    confirmed_on_chain: timestamps.confirmedAt,
    reconciling: timestamps.reconciliationStartedAt,
    reconciliation_complete: timestamps.reconciliationCompletedAt,
    settlement_failed: null,
  };

  return stageSequence.map((stage) => {
    const isReached = !isFailed && determineStagePriority(stage) <= currentPriority;

    let enteredAt: number | null = null;
    let exitedAt: number | null = null;
    let status: string | null = null;

    if (isReached) {
      enteredAt = enteredAtByStage[stage];

      // A stage is exited when the next stage is entered. `in_flight` has no
      // timestamp of its own, so `submitted` has no known exit time.
      const stageIdx = stageSequence.indexOf(stage);
      if (stageIdx < stageSequence.length - 1) {
        const nextStage = stageSequence[stageIdx + 1];
        if (determineStagePriority(nextStage) <= currentPriority) {
          exitedAt = enteredAtByStage[nextStage];
        }
      }
    }

    return {
      stage,
      reached: isReached,
      enteredAt: enteredAt ?? undefined,
      exitedAt: exitedAt ?? undefined,
      status: status ?? undefined,
    };
  });
}

function buildCurrentStageMessage(
  stage: SettlementConfirmationStage,
  counts: { paymentCount: number; confirmedPaymentCount: number },
): string {
  const info = STAGE_LABELS[stage];

  switch (stage) {
    case "pending_submission":
      return "Settlement is prepared and awaiting your submission to the blockchain.";

    case "submitted":
      return "Your settlement has been submitted. The network is validating and queuing your transaction.";

    case "in_flight":
      return "Your settlement is in the network pool and being finalized. No confirmation yet.";

    case "confirmed_on_chain":
      // Counts are already normalized to non-negative integers, and the
      // confirmed count is clamped to the payment count.
      if (counts.paymentCount > 0 && counts.confirmedPaymentCount > 0) {
        return `Settlement confirmed on-chain. ${counts.confirmedPaymentCount} of ${counts.paymentCount} payments finalized.`;
      }
      return "Settlement has achieved on-chain finality. All disbursements are recorded.";

    case "reconciling":
      return "Post-settlement reconciliation is verifying on-chain state against expected outcomes.";

    case "reconciliation_complete":
      return "Settlement complete and fully reconciled. All payments match expected outcomes.";

    case "settlement_failed":
      return "Settlement transaction failed. No funds were transferred. Retry is available.";

    default:
      return info.description;
  }
}

function buildNextAction(stage: SettlementConfirmationStage): string | null {
  switch (stage) {
    case "pending_submission":
      return "Click Confirm Payroll Run to submit the settlement to the blockchain.";

    case "submitted":
      return "Wait for network inclusion. Monitor the settlement status page.";

    case "in_flight":
      return "Wait for on-chain finality. This typically takes seconds to minutes.";

    case "confirmed_on_chain":
      return "Wait for reconciliation to complete and verify all payments.";

    case "reconciling":
      return "Reconciliation is in progress. Check back shortly for completion.";

    case "reconciliation_complete":
      return "Settlement is finalized. You can now archive or export the results.";

    case "settlement_failed":
      return "Review the failure reason and retry the settlement when ready.";

    default:
      return null;
  }
}

/**
 * Evaluates settlement confirmation progress through discrete stages and produces
 * structured, privacy-safe progress information. Pure function: never throws and
 * never mutates inputs.
 *
 * Stage resolution:
 * 1. `currentStage`, matched case-insensitively. Aliases: `pending`,
 *    `processing`, `confirmed`, `finalized`, `settled`,
 *    `reconciliation_pending`, `reconciliation_matched`, `failed`.
 * 2. Otherwise `status` (`settled`, `submitted`, `failed`, `cancelled`,
 *    `reconciling`, `pending`) and `reconciliationStatus` (`pending`, `matched`).
 * 3. `isCancelled: true` always forces `settlement_failed`.
 * 4. With nothing reported the stage is `pending_submission`. When something
 *    was reported but not understood, `stageRecognized` is false, severity is
 *    `warning`, and the next action says to refresh rather than resubmit.
 *
 * Invalid inputs are normalized, not rejected: unsafe batch ids become
 * `unknown-batch`, negative or non-finite timestamps are ignored, and invalid
 * payment counts become 0 (and are then left out of messages).
 *
 * @param input Raw settlement state. `now` (epoch ms) makes timing deterministic.
 * @returns Progress for display. Never contains amounts, names or addresses.
 */
export function evaluateSettlementConfirmationProgress(
  input: SettlementConfirmationProgressInput | null | undefined,
): SettlementConfirmationProgress {
  const safeInput: SettlementConfirmationProgressInput = input ?? {};
  const batchId = sanitizeBatchId(safeInput.batchId);

  const submittedAt = normalizeTimestamp(safeInput.submittedAt);
  const confirmedAt = normalizeTimestamp(safeInput.confirmedAt);
  const reconciliationStartedAt = normalizeTimestamp(safeInput.reconciliationStartedAt);
  const reconciliationCompletedAt = normalizeTimestamp(
    safeInput.reconciliationCompletedAt,
  );

  const now = normalizeTimestamp(safeInput.now) ?? Date.now();

  // Resolve the stage: explicit stage first, then the lifecycle status.
  const rawStage = typeof safeInput.currentStage === "string" ? safeInput.currentStage.trim() : "";
  const rawStatus = typeof safeInput.status === "string" ? safeInput.status.trim() : "";
  const rawReconciliation =
    typeof safeInput.reconciliationStatus === "string"
      ? safeInput.reconciliationStatus.trim()
      : "";
  const resolvedStage =
    mapToStage(rawStage) ??
    inferStageFromStatus(safeInput.status, safeInput.reconciliationStatus);

  // Something was reported but none of it could be understood.
  const stageRecognized =
    resolvedStage !== null || (rawStage === "" && rawStatus === "" && rawReconciliation === "");

  let currentStage: SettlementConfirmationStage = resolvedStage ?? "pending_submission";

  // Explicit cancellation always wins, including over a stage or an
  // inferred status. A cancelled lifecycle status counts as cancellation.
  if (safeInput.isCancelled === true || rawStatus.toLowerCase() === "cancelled") {
    currentStage = "settlement_failed";
  }

  const paymentCount = normalizeNonNegativeInt(safeInput.paymentCount, 0);
  const rawConfirmedPaymentCount = normalizeNonNegativeInt(
    safeInput.confirmedPaymentCount,
    0,
  );
  const confirmedPaymentCount =
    paymentCount > 0
      ? Math.min(rawConfirmedPaymentCount, paymentCount)
      : rawConfirmedPaymentCount;

  const severity = getSeverity(currentStage);
  const progressPercent = calculateProgressPercent(currentStage);

  const timestamps = {
    submittedAt,
    confirmedAt,
    reconciliationStartedAt,
    reconciliationCompletedAt,
  };
  const stages = buildProgressEntries(currentStage, timestamps);

  const stageInfo = STAGE_LABELS[currentStage];
  const unrecognized = !stageRecognized && currentStage === "pending_submission";
  const currentStageMessage = unrecognized
    ? "Settlement status was not recognized, so confirmation progress is unavailable. The settlement may already have been submitted."
    : buildCurrentStageMessage(currentStage, { paymentCount, confirmedPaymentCount });
  // Never tell the operator to submit when the real stage is unknown: the
  // batch may already be on-chain and a second submission could pay twice.
  const nextAction = unrecognized
    ? "Refresh the settlement status before taking any action. Do not resubmit this payroll run."
    : buildNextAction(currentStage);

  // Elapsed time since submission. A submission time in the future (clock
  // skew) is clamped to zero rather than reported as negative.
  const submissionTime = submittedAt ?? now;
  const elapsedSeconds = Math.max(0, Math.floor((now - submissionTime) / 1_000));

  let estimatedRemainingSeconds: number | null = null;
  if (!stageInfo.isTerminal && stageInfo.estimatedDurationSeconds !== null) {
    const timeFromStageStart = submittedAt !== null ? now - submittedAt : 0;
    const remaining = Math.max(
      0,
      stageInfo.estimatedDurationSeconds * 1_000 - timeFromStageStart,
    );
    estimatedRemainingSeconds = Math.ceil(remaining / 1_000);
  }

  const summary = (() => {
    const pct = progressPercent;
    if (currentStage === "reconciliation_complete") {
      return "Settlement finalized and reconciled — all payments confirmed.";
    }
    if (currentStage === "settlement_failed") {
      return "Settlement failed — no on-chain changes. Retry available.";
    }
    if (unrecognized) {
      return "Settlement status unavailable.";
    }
    if (pct > 0 && pct < 100) {
      return `${pct}% complete — ${stageInfo.label}.`;
    }
    return stageInfo.label;
  })();

  const lastUpdatedAt = Math.max(
    submittedAt ?? 0,
    confirmedAt ?? 0,
    reconciliationStartedAt ?? 0,
    reconciliationCompletedAt ?? 0,
    0,
  ) || now;

  return {
    batchId,
    currentStage,
    stageRecognized: !unrecognized,
    severity: unrecognized ? "warning" : severity,
    stages,
    progressPercent,
    summary,
    currentStageMessage,
    nextAction,
    lastUpdatedAt,
    elapsedSeconds,
    estimatedRemainingSeconds,
  };
}

/**
 * Convenience predicate to check if settlement is complete (terminal stage reached).
 *
 * @returns True for `reconciliation_complete` and `settlement_failed`. An
 *   unrecognized stage is never complete.
 */
export function isSettlementConfirmationComplete(
  input: SettlementConfirmationProgressInput | null | undefined,
): boolean {
  const progress = evaluateSettlementConfirmationProgress(input);
  return (
    progress.currentStage === "reconciliation_complete" ||
    progress.currentStage === "settlement_failed"
  );
}

/**
 * Formats a duration in seconds into a concise human-readable string, rounding
 * fractional seconds up: `0` → `0s`, `59.5` → `1m`, `65` → `1m 5s`.
 *
 * @returns `"unknown"` for negative or non-finite input.
 */
export function formatSettlementDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) {
    return "unknown";
  }
  // Round up once, before splitting, so 59.5 reads "1m" (not "60s") and
  // 119.6 reads "2m" (not "1m 60s").
  const total = Math.ceil(seconds);
  if (total < 60) {
    return `${total}s`;
  }
  const minutes = Math.floor(total / 60);
  const remSeconds = total % 60;
  if (remSeconds === 0) {
    return `${minutes}m`;
  }
  return `${minutes}m ${remSeconds}s`;
}

function parseTimestampMs(value: string | null | undefined): number | null {
  if (!value?.trim()) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

/**
 * Derives privacy-safe settlement confirmation progress input from a payroll run
 * or transaction record without exposing employee identities, salaries, or proofs.
 */
export function buildSettlementConfirmationInputFromRun(
  run: Pick<
    PayrollRun | PayrollTransaction,
    | "id"
    | "status"
    | "employeeCount"
    | "proof"
    | "txHash"
    | "createdAt"
    | "timestamp"
    | "reconciliationStatus"
    | "reconciliationDetails"
  > & {
    executedAt?: string | null;
    transactionHash?: string | null;
  },
  now?: number,
): SettlementConfirmationProgressInput {
  const txHash = run.transactionHash ?? run.txHash ?? null;
  const submittedAt =
    parseTimestampMs(run.createdAt) ?? parseTimestampMs(run.timestamp);
  const confirmedAt =
    run.status === "verified"
      ? parseTimestampMs(run.executedAt) ?? parseTimestampMs(run.timestamp)
      : null;
  const reconciliationCompletedAt = parseTimestampMs(
    run.reconciliationDetails?.lastReconciliedAt,
  );

  let currentStage: SettlementConfirmationStage = "pending_submission";
  if (run.status === "cancelled" || run.status === "failed") {
    currentStage = "settlement_failed";
  } else if (run.status === "verified") {
    if (
      run.reconciliationStatus === "matched" ||
      run.reconciliationStatus === "manually_reviewed" ||
      run.reconciliationStatus === "complete"
    ) {
      currentStage = "reconciliation_complete";
    } else if (
      run.reconciliationStatus === "mismatched" ||
      run.reconciliationStatus === "failed"
    ) {
      currentStage = "settlement_failed";
    } else if (
      run.reconciliationStatus === "pending" ||
      run.reconciliationStatus === "partial"
    ) {
      currentStage = "reconciling";
    } else {
      currentStage = "confirmed_on_chain";
    }
  } else if (run.status === "pending" || run.status === "paused") {
    if (txHash) {
      currentStage = "in_flight";
    } else if (run.proof) {
      currentStage = "submitted";
    } else {
      currentStage = "pending_submission";
    }
  }

  const processedCount = run.reconciliationDetails?.processedCount;
  const confirmedPaymentCount =
    typeof processedCount === "number" && Number.isFinite(processedCount)
      ? processedCount
      : run.status === "verified"
        ? run.employeeCount
        : 0;

  return {
    batchId: run.id,
    currentStage,
    status: run.status,
    submittedAt,
    confirmedAt,
    reconciliationStartedAt:
      currentStage === "reconciling" || currentStage === "reconciliation_complete"
        ? confirmedAt ?? submittedAt
        : null,
    reconciliationCompletedAt:
      currentStage === "reconciliation_complete"
        ? reconciliationCompletedAt ?? confirmedAt
        : null,
    reconciliationStatus: run.reconciliationStatus ?? null,
    paymentCount: run.employeeCount,
    confirmedPaymentCount,
    isCancelled: run.status === "cancelled",
    now,
  };
}
