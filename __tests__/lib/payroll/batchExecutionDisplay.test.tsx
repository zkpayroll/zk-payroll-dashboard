import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BatchExecutionProgressCard } from "@/components/payroll/BatchExecutionProgressCard";
import { buildBatchExecutionDisplay } from "@/lib/payroll/batchExecutionDisplay";

describe("batchExecutionDisplay & BatchExecutionProgressCard (#1099)", () => {
  it("builds and renders progress card for active and completed batches", () => {
    const model = buildBatchExecutionDisplay({
      batchId: "b-1",
      phase: "proving",
      processedItems: 4,
      totalItems: 8,
      failedItems: 0,
    });
    expect(model.percent).toBe(50);
    expect(model.heading).toBe("Generating ZK Proofs");

    render(
      <BatchExecutionProgressCard
        batch={{
          batchId: "b-1",
          phase: "proving",
          processedItems: 4,
          totalItems: 8,
          failedItems: 0,
        }}
      />,
    );
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "50");
    expect(screen.getByText("Generating ZK Proofs")).toBeInTheDocument();
  });

  it("handles zero-total, overflow clamping, and failed states safely", () => {
    expect(
      buildBatchExecutionDisplay({
        batchId: "b-empty",
        phase: "queued",
        processedItems: 0,
        totalItems: 0,
        failedItems: 0,
      }).percent,
    ).toBe(0);

    const overflow = buildBatchExecutionDisplay({
      batchId: "b-over",
      phase: "failed",
      processedItems: 20,
      totalItems: 5,
      failedItems: 2,
    });
    expect(overflow.percent).toBe(100);
    expect(overflow.tone).toBe("critical");
  });
});
