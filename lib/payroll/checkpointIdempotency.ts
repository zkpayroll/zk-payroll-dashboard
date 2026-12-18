/**
 * The idempotency rule for upload checkpoints, in one place (#1043–#1046).
 *
 * A checkpoint for a run can move forward through its stages, and once it is `completed`
 * an earlier stage must never overwrite it. The API route and the client store both call
 * `resolveCheckpointWrite`, so the two cannot disagree about whether a write applied.
 *
 * Messages describe the outcome only. They never include amounts, employee IDs, wallet
 * addresses or proof data.
 */

import type { UploadCheckpointStage } from "@/types/models";

export type CheckpointWriteOutcome = "applied" | "already_completed";

const OUTCOMES: readonly CheckpointWriteOutcome[] = ["applied", "already_completed"];

/** The stored checkpoint a write is compared against, if any. */
export interface CheckpointSnapshot {
  runId: string;
  stage: UploadCheckpointStage;
}

/**
 * Decides whether a write to `runId` at `incoming` applies.
 *
 * A write is refused (`already_completed`) only when the stored checkpoint for the same
 * run is `completed` and the write is for an earlier stage. Writing `completed` again is
 * applied, so a retried final write succeeds.
 */
export function resolveCheckpointWrite(
  existing: CheckpointSnapshot | null | undefined,
  runId: string,
  incoming: UploadCheckpointStage,
): CheckpointWriteOutcome {
  if (existing && existing.runId === runId && existing.stage === "completed" && incoming !== "completed") {
    return "already_completed";
  }
  return "applied";
}

/** True when `value` is one of the known outcomes. Used to validate a value received from the API. */
export function isCheckpointWriteOutcome(value: unknown): value is CheckpointWriteOutcome {
  return typeof value === "string" && (OUTCOMES as readonly string[]).includes(value);
}

/** Short, non-sensitive text for a write outcome, for display next to a checkpoint. */
export function describeCheckpointWrite(outcome: CheckpointWriteOutcome): {
  label: string;
  message: string;
} {
  if (outcome === "already_completed") {
    return {
      label: "Already completed",
      message: "This run is already marked completed. The earlier step was not saved over it.",
    };
  }
  return {
    label: "Saved",
    message: "The checkpoint was saved at this step.",
  };
}
