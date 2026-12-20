/**
 * Settlement confirmation progress tracking (#1059).
 *
 * Tracks the progression of settlement confirmation through discrete stages:
 * submission, network verification, on-chain finality, and reconciliation.
 *
 * Privacy guarantee:
 * Never inspects, logs, or echoes employee identities, salary amounts, wallet
 * addresses, or raw zero-knowledge proof payloads. Only stage names, timestamps,
 * counts, and status flags are exposed.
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

export interface SettlementConfirmationProgress {
  /** Opaque payroll or settlement batch identifier. */
  batchId: string;
  /** Currently active stage. */
  currentStage: SettlementConfirmationStage;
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

function mapToStage(input: string | null | undefined): SettlementConfirmationStage {
  if (typeof input !== "string") {
    return "pending_submission";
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
      return "pending_submission";
  }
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

  return stageSequence.map((stage) => {
    const isReached = !isFailed && determineStagePriority(stage) <= currentPriority;

    let enteredAt: number | null = null;
    let exitedAt: number | null = null;
    let status: string | null = null;

    if (isReached) {
      if (stage === "submitted") enteredAt = timestamps.submittedAt;
      else if (stage === "confirmed_on_chain") enteredAt = timestamps.confirmedAt;
      else if (stage === "reconciling") enteredAt = timestamps.reconciliationStartedAt;
      else if (stage === "reconciliation_complete")
        enteredAt = timestamps.reconciliationCompletedAt;

      // Set exitedAt to the next stage's enteredAt if available
      const stageIdx = stageSequence.indexOf(stage);
      if (stageIdx < stageSequence.length - 1) {
        const nextStage = stageSequence[stageIdx + 1];
        if (nextStage === "submitted") exitedAt = timestamps.submittedAt;
        else if (nextStage === "in_flight") exitedAt = timestamps.confirmedAt;
        else if (nextStage === "confirmed_on_chain")
          exitedAt = timestamps.reconciliationStartedAt;
        else if (nextStage === "reconciling")
          exitedAt = timestamps.reconciliationCompletedAt;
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
  input: SettlementConfirmationProgressInput,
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
      if (input.paymentCount && input.confirmedPaymentCount) {
        return `Settlement confirmed on-chain. ${input.confirmedPaymentCount} of ${input.paymentCount} payments finalized.`;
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

  let currentStage: SettlementConfirmationStage = mapToStage(safeInput.currentStage);

  // Handle explicit cancellation
  if (safeInput.isCancelled || safeInput.status === "cancelled") {
    currentStage = "settlement_failed";
  }

  // Infer stage from status if currentStage is ambiguous
  if (
    safeInput.currentStage === null ||
    safeInput.currentStage === undefined ||
    safeInput.currentStage === ""
  ) {
    if (safeInput.status === "settled" || safeInput.status === "confirmed_on_chain") {
      currentStage = "confirmed_on_chain";
    } else if (safeInput.status === "submitted") {
      currentStage = "submitted";
    } else if (safeInput.status === "failed" || safeInput.status === "cancelled") {
      currentStage = "settlement_failed";
    } else if (
      safeInput.reconciliationStatus === "failed" ||
      safeInput.reconciliationStatus === "mismatched"
    ) {
      currentStage = "settlement_failed";
    } else if (
      safeInput.status === "reconciling" ||
      safeInput.reconciliationStatus === "pending"
    ) {
      currentStage = "reconciling";
    } else if (safeInput.reconciliationStatus === "matched") {
      currentStage = "reconciliation_complete";
    }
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
  const currentStageMessage = buildCurrentStageMessage(currentStage, {
    ...safeInput,
    paymentCount,
    confirmedPaymentCount,
  });
  const nextAction = buildNextAction(currentStage);

  // Calculate elapsed and estimated remaining time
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
    severity,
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
 * Formats a duration in seconds into a concise human-readable string.
 */
export function formatSettlementDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) {
    return "unknown";
  }
  if (seconds < 60) {
    return `${Math.ceil(seconds)}s`;
  }
  const minutes = Math.floor(seconds / 60);
  const remSeconds = Math.round(seconds % 60);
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
