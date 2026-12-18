import { describe, expect, it } from "vitest";
import {
  describeCheckpointWrite,
  isCheckpointWriteOutcome,
  resolveCheckpointWrite,
} from "@/lib/payroll/checkpointIdempotency";

describe("resolveCheckpointWrite", () => {
  it("applies the first write for a run", () => {
    expect(resolveCheckpointWrite(null, "run-1", "draft_started")).toBe("applied");
    expect(resolveCheckpointWrite(undefined, "run-1", "completed")).toBe("applied");
  });

  it("refuses an earlier stage once the same run is completed", () => {
    const completed = { runId: "run-1", stage: "completed" as const };
    expect(resolveCheckpointWrite(completed, "run-1", "draft_started")).toBe("already_completed");
    expect(resolveCheckpointWrite(completed, "run-1", "submitting")).toBe("already_completed");
  });

  it("applies a repeated completed write, so a retried final save succeeds", () => {
    const completed = { runId: "run-1", stage: "completed" as const };
    expect(resolveCheckpointWrite(completed, "run-1", "completed")).toBe("applied");
  });

  it("applies any stage when the stored checkpoint is not completed", () => {
    const confirmed = { runId: "run-1", stage: "confirmed" as const };
    expect(resolveCheckpointWrite(confirmed, "run-1", "draft_started")).toBe("applied");
  });

  it("never blocks a different run, even when that run is completed", () => {
    const completedOther = { runId: "run-2", stage: "completed" as const };
    expect(resolveCheckpointWrite(completedOther, "run-1", "draft_started")).toBe("applied");
  });
});

describe("isCheckpointWriteOutcome", () => {
  it("accepts the two known outcomes", () => {
    expect(isCheckpointWriteOutcome("applied")).toBe(true);
    expect(isCheckpointWriteOutcome("already_completed")).toBe(true);
  });

  it("rejects unknown, empty and non-string values", () => {
    expect(isCheckpointWriteOutcome("")).toBe(false);
    expect(isCheckpointWriteOutcome("APPLIED")).toBe(false);
    expect(isCheckpointWriteOutcome("skipped")).toBe(false);
    expect(isCheckpointWriteOutcome(null)).toBe(false);
    expect(isCheckpointWriteOutcome(1)).toBe(false);
  });
});

describe("describeCheckpointWrite", () => {
  it("labels the two outcomes differently", () => {
    expect(describeCheckpointWrite("applied").label).toBe("Saved");
    expect(describeCheckpointWrite("already_completed").label).toBe("Already completed");
  });

  it("keeps amounts, employee IDs, wallet addresses and proofs out of the text", () => {
    for (const outcome of ["applied", "already_completed"] as const) {
      const { label, message } = describeCheckpointWrite(outcome);
      const text = `${label} ${message}`;
      expect(text).not.toMatch(/\d/);
      expect(text).not.toMatch(/G[A-Z2-7]{10,}/);
      expect(text.toLowerCase()).not.toContain("salary");
      expect(text.toLowerCase()).not.toContain("proof data");
    }
  });
});
