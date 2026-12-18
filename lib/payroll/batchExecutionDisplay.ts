/**
 * Display model for batch execution progress cards.
 */

export interface BatchExecutionDisplayInput {
  batchId: string;
  phase: "queued" | "proving" | "submitting" | "confirming" | "completed" | "failed" | string;
  processedItems: number;
  totalItems: number;
  failedItems: number;
}

export interface BatchExecutionDisplayModel {
  heading: string;
  sublabel: string;
  percent: number;
  tone: "neutral" | "positive" | "warning" | "critical";
  ariaLabel: string;
}

export function buildBatchExecutionDisplay(
  input: BatchExecutionDisplayInput,
): BatchExecutionDisplayModel {
  const safeTotal = Math.max(0, Math.floor(input.totalItems));
  const safeProcessed = Math.min(safeTotal, Math.max(0, Math.floor(input.processedItems)));
  const safeFailed = Math.max(0, Math.floor(input.failedItems));

  const percent =
    safeTotal === 0
      ? input.phase === "completed"
        ? 100
        : 0
      : Math.min(100, Math.max(0, Math.round((safeProcessed / safeTotal) * 100)));

  const tone: BatchExecutionDisplayModel["tone"] =
    input.phase === "failed"
      ? "critical"
      : safeFailed > 0
        ? "warning"
        : input.phase === "completed"
          ? "positive"
          : "neutral";

  const headingMap: Record<string, string> = {
    queued: "Batch Queued",
    proving: "Generating ZK Proofs",
    submitting: "Submitting Transactions",
    confirming: "Confirming Settlement",
    completed: "Batch Completed",
    failed: "Batch Failed",
  };

  const heading = headingMap[input.phase] ?? "Batch Status Unknown";
  const sublabel =
    safeFailed > 0
      ? `${safeProcessed}/${safeTotal} processed · ${safeFailed} failed`
      : `${safeProcessed}/${safeTotal} processed (${percent}%)`;

  return {
    heading,
    sublabel,
    percent,
    tone,
    ariaLabel: `${heading}: ${sublabel}`,
  };
}
