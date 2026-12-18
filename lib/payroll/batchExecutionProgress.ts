/**
 * Batch execution progress tracking and summary helpers.
 * Tracks batch phases, clamped completion percentages, remaining items, and ETA
 * without exposing employee, salary, or proof details.
 */

export type BatchExecutionPhase =
  | "queued"
  | "proving"
  | "submitting"
  | "confirming"
  | "completed"
  | "partial_failure"
  | "failed";

export interface BatchExecutionProgressSnapshot {
  batchId: string;
  phase: BatchExecutionPhase;
  totalItems: number;
  processedItems: number;
  succeededItems: number;
  failedItems: number;
  startedAt?: string;
  updatedAt?: string;
  estimatedRemainingSeconds?: number;
}

export interface BatchProgressSummary {
  percentComplete: number;
  remainingItems: number;
  isTerminal: boolean;
  hasFailures: boolean;
  etaLabel: string;
  statusLabel: string;
}

const TERMINAL_PHASES: ReadonlySet<BatchExecutionPhase> = new Set([
  "completed",
  "partial_failure",
  "failed",
]);

export function isTerminalBatchPhase(phase: BatchExecutionPhase): boolean {
  return TERMINAL_PHASES.has(phase);
}

export function computeBatchProgressSummary(
  snapshot: BatchExecutionProgressSnapshot,
): BatchProgressSummary {
  const safeTotal = Math.max(0, Math.floor(snapshot.totalItems));
  const safeProcessed = Math.min(safeTotal, Math.max(0, Math.floor(snapshot.processedItems)));
  const safeFailed = Math.max(0, Math.floor(snapshot.failedItems));

  const percentComplete =
    safeTotal === 0
      ? isTerminalBatchPhase(snapshot.phase)
        ? 100
        : 0
      : Math.min(100, Math.max(0, Math.round((safeProcessed / safeTotal) * 100)));

  const remainingItems = Math.max(0, safeTotal - safeProcessed);
  const isTerminal = isTerminalBatchPhase(snapshot.phase);
  const hasFailures = safeFailed > 0 || snapshot.phase === "failed" || snapshot.phase === "partial_failure";

  let etaLabel = "Calculating...";
  if (isTerminal) {
    etaLabel = "Finished";
  } else if (
    typeof snapshot.estimatedRemainingSeconds === "number" &&
    Number.isFinite(snapshot.estimatedRemainingSeconds) &&
    snapshot.estimatedRemainingSeconds >= 0
  ) {
    const secs = Math.round(snapshot.estimatedRemainingSeconds);
    etaLabel = secs < 60 ? `${secs}s remaining` : `${Math.ceil(secs / 60)}m remaining`;
  }

  const phaseLabels: Record<BatchExecutionPhase, string> = {
    queued: "Queued for execution",
    proving: "Generating ZK proofs",
    submitting: "Submitting batch transactions",
    confirming: "Confirming on-chain settlement",
    completed: "Batch completed",
    partial_failure: "Completed with item failures",
    failed: "Batch execution failed",
  };

  return {
    percentComplete,
    remainingItems,
    isTerminal,
    hasFailures,
    etaLabel,
    statusLabel: phaseLabels[snapshot.phase] ?? "Unknown phase",
  };
}

export function advanceBatchProgress(
  current: BatchExecutionProgressSnapshot,
  delta: { succeeded?: number; failed?: number; nextPhase?: BatchExecutionPhase },
  now: Date = new Date(),
): BatchExecutionProgressSnapshot {
  const addSucceeded = Math.max(0, Math.floor(delta.succeeded ?? 0));
  const addFailed = Math.max(0, Math.floor(delta.failed ?? 0));

  const remainingCapacity = Math.max(0, current.totalItems - current.processedItems);
  const totalDelta = Math.min(remainingCapacity, addSucceeded + addFailed);
  const nextSucceeded = Math.min(current.totalItems, current.succeededItems + Math.min(addSucceeded, totalDelta));
  const nextFailed = Math.min(
    current.totalItems - nextSucceeded,
    current.failedItems + Math.max(0, totalDelta - (nextSucceeded - current.succeededItems)),
  );
  const nextProcessed = nextSucceeded + nextFailed;

  let nextPhase: BatchExecutionPhase = delta.nextPhase ?? current.phase;
  if (nextProcessed >= current.totalItems && current.totalItems > 0) {
    if (nextFailed === 0) {
      nextPhase = "completed";
    } else if (nextSucceeded > 0) {
      nextPhase = "partial_failure";
    } else {
      nextPhase = "failed";
    }
  }

  return {
    ...current,
    phase: nextPhase,
    processedItems: nextProcessed,
    succeededItems: nextSucceeded,
    failedItems: nextFailed,
    updatedAt: now.toISOString(),
  };
}
