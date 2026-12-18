import { describe, expect, it } from "vitest";
import { summarizeBatchExecutionProgress } from "@/lib/payroll/batchExecutionMetrics";

describe("batchExecutionMetrics (#1102)", () => {
  it("computes accurate ratio, percent, and summaryText for active batches", () => {
    const res = summarizeBatchExecutionProgress({
      stepId: "step-1",
      phase: "proving",
      completedCount: 3,
      totalCount: 10,
      failedCount: 0,
    });

    expect(res.ratio).toBe(0.3);
    expect(res.percent).toBe(30);
    expect(res.isComplete).toBe(false);
    expect(res.hasError).toBe(false);
    expect(res.summaryText).toBe("proving: 3/10 (30%)");
  });

  it("handles zero-total boundary, overflow clamping, and negative counts safely", () => {
    const emptyQueued = summarizeBatchExecutionProgress({
      stepId: "step-empty",
      phase: "queued",
      completedCount: 0,
      totalCount: 0,
      failedCount: 0,
    });
    expect(emptyQueued.percent).toBe(0);
    expect(emptyQueued.isComplete).toBe(false);

    const clamped = summarizeBatchExecutionProgress({
      stepId: "step-over",
      phase: "submitting",
      completedCount: 25,
      totalCount: 10,
      failedCount: -2,
    });
    expect(clamped.percent).toBe(100);
    expect(clamped.ratio).toBe(1);
    expect(clamped.hasError).toBe(false);
  });

  it("flags failed phases and non-zero failed counts", () => {
    const failed = summarizeBatchExecutionProgress({
      stepId: "step-fail",
      phase: "failed",
      completedCount: 4,
      totalCount: 10,
      failedCount: 2,
    });
    expect(failed.hasError).toBe(true);
    expect(failed.isComplete).toBe(false);
  });
});
