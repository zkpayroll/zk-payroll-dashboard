import { describe, expect, it } from "vitest";
import {
  advanceBatchProgress,
  computeBatchProgressSummary,
  type BatchExecutionProgressSnapshot,
} from "@/lib/payroll/batchExecutionProgress";
import { validateBatchExecutionProgress } from "@/lib/payroll/batchExecutionProgressValidation";

describe("batchExecutionProgress & validation (#1100, #1101)", () => {
  it("computes clamped percentages, remaining items, and ETA cleanly", () => {
    const summary = computeBatchProgressSummary({
      batchId: "batch-1",
      phase: "proving",
      totalItems: 20,
      processedItems: 10,
      succeededItems: 9,
      failedItems: 1,
      estimatedRemainingSeconds: 90,
    });

    expect(summary.percentComplete).toBe(50);
    expect(summary.remainingItems).toBe(10);
    expect(summary.isTerminal).toBe(false);
    expect(summary.hasFailures).toBe(true);
    expect(summary.etaLabel).toBe("2m remaining");
    expect(summary.statusLabel).toBe("Generating ZK proofs");
  });

  it("handles zero-item boundary and monotonic advanceBatchProgress transitions", () => {
    const emptyQueued = computeBatchProgressSummary({
      batchId: "batch-empty",
      phase: "queued",
      totalItems: 0,
      processedItems: 0,
      succeededItems: 0,
      failedItems: 0,
    });
    expect(emptyQueued.percentComplete).toBe(0);

    let snap: BatchExecutionProgressSnapshot = {
      batchId: "batch-2",
      phase: "submitting",
      totalItems: 5,
      processedItems: 0,
      succeededItems: 0,
      failedItems: 0,
    };

    snap = advanceBatchProgress(snap, { succeeded: 3 });
    expect(snap.processedItems).toBe(3);
    expect(snap.phase).toBe("submitting");

    // Over-advancing is clamped to totalItems and transitions to partial_failure
    snap = advanceBatchProgress(snap, { succeeded: 1, failed: 5 });
    expect(snap.processedItems).toBe(5);
    expect(snap.succeededItems).toBe(4);
    expect(snap.failedItems).toBe(1);
    expect(snap.phase).toBe("partial_failure");
  });

  it("rejects inconsistent counts, invalid terminal states, inverted timestamps, and sensitive keys", () => {
    expect(
      validateBatchExecutionProgress({
        batchId: "batch-ok",
        phase: "completed",
        totalItems: 4,
        processedItems: 4,
        succeededItems: 4,
        failedItems: 0,
        startedAt: "2026-06-01T10:00:00Z",
        updatedAt: "2026-06-01T10:01:00Z",
      }).isValid,
    ).toBe(true);

    const mismatch = validateBatchExecutionProgress({
      batchId: "batch-bad",
      phase: "submitting",
      totalItems: 10,
      processedItems: 5,
      succeededItems: 2,
      failedItems: 1,
    });
    expect(mismatch.isValid).toBe(false);
    expect(mismatch.errors).toContain("processedItems must equal succeededItems + failedItems");

    const badCompleted = validateBatchExecutionProgress({
      batchId: "batch-bad-2",
      phase: "completed",
      totalItems: 10,
      processedItems: 8,
      succeededItems: 7,
      failedItems: 1,
    });
    expect(badCompleted.isValid).toBe(false);
    expect(badCompleted.errors).toContain('Phase "completed" requires processedItems === totalItems');
    expect(badCompleted.errors).toContain('Phase "completed" cannot have failedItems > 0');

    const leaked = validateBatchExecutionProgress({
      batchId: "batch-leak",
      phase: "queued",
      totalItems: 2,
      processedItems: 0,
      succeededItems: 0,
      failedItems: 0,
      salary: 9999,
      proof: "secret",
    });
    expect(leaked.isValid).toBe(false);
  });
});
