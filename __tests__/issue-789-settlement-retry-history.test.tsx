import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import {
  buildSettlementRetryHistory,
  sanitizeRetrySummary,
  type SettlementRetryAttempt,
} from "@/lib/reconciliation/settlementRetryHistory";
import { SettlementRetryHistoryPanel } from "@/components/features/reconciliation/SettlementRetryHistoryPanel";

const sampleAttempts: SettlementRetryAttempt[] = [
  {
    id: "att_1",
    payrollRunId: "pr_789",
    attemptNumber: 1,
    timestamp: "2026-06-01T10:00:00Z",
    outcome: "failed",
    failureCode: "NETWORK_TIMEOUT",
    summary: "Timed out submitting $8,500 payout for bob@example.com",
  },
  {
    id: "att_2",
    payrollRunId: "pr_789",
    attemptNumber: 2,
    timestamp: "2026-06-01T10:15:00Z",
    outcome: "succeeded",
    summary: "Settlement finalized on ledger.",
    txHash: "0x1234567890abcdef1234567890abcdef12345678",
  },
];

describe("Issue #789 — Display settlement retry attempt history", () => {
  describe("buildSettlementRetryHistory", () => {
    it("sorts attempts newest-first, computes counts, and redacts private payroll data", () => {
      const result = buildSettlementRetryHistory(sampleAttempts);

      expect(result.totalAttempts).toBe(2);
      expect(result.succeededAttempts).toBe(1);
      expect(result.failedAttempts).toBe(1);
      expect(result.latestOutcome).toBe("succeeded");
      expect(result.hasExhaustedRetries).toBe(false);
      expect(result.attempts[0].id).toBe("att_2");
      expect(result.attempts[1].summary).toContain("[REDACTED_AMOUNT]");
      expect(result.attempts[1].summary).toContain("[REDACTED_EMAIL]");
      expect(result.attempts[1].summary).not.toContain("$8,500");
      expect(result.attempts[1].summary).not.toContain("bob@example.com");
    });

    it("rejects malformed attempts with non-positive attempt numbers and surfaces rejection guidance", () => {
      const mixed: SettlementRetryAttempt[] = [
        {
          id: "bad_0",
          payrollRunId: "pr_789",
          attemptNumber: 0,
          timestamp: "2026-06-01T09:00:00Z",
          outcome: "failed",
          summary: "Invalid attempt number",
        },
        {
          id: "rej_1",
          payrollRunId: "pr_789",
          attemptNumber: 1,
          timestamp: "2026-06-01T09:30:00Z",
          outcome: "rejected",
          failureCode: "PROOF_INVALID",
          summary: "On-chain contract rejected settlement proof.",
        },
      ];

      const result = buildSettlementRetryHistory(mixed);
      expect(result.totalAttempts).toBe(1);
      expect(result.rejectedAttempts).toBe(1);
      expect(result.latestOutcome).toBe("rejected");
      expect(result.guidance).toMatch(/rejected by on-chain validation/i);
    });

    it("boundary: flags retry exhaustion at exact maxAttempts failure, but not when final attempt succeeds", () => {
      const exhaustedAttempts: SettlementRetryAttempt[] = [
        {
          id: "e1",
          payrollRunId: "pr_789",
          attemptNumber: 1,
          timestamp: "2026-06-01T10:00:00Z",
          outcome: "failed",
          summary: "Timeout 1",
        },
        {
          id: "e2",
          payrollRunId: "pr_789",
          attemptNumber: 2,
          timestamp: "2026-06-01T10:05:00Z",
          outcome: "failed",
          summary: "Timeout 2",
        },
        {
          id: "e3",
          payrollRunId: "pr_789",
          attemptNumber: 3,
          timestamp: "2026-06-01T10:10:00Z",
          outcome: "rejected",
          failureCode: "SEQUENCE_MISMATCH",
          summary: "Rejected on final attempt",
        },
      ];

      const exhausted = buildSettlementRetryHistory(exhaustedAttempts, 3);
      expect(exhausted.hasExhaustedRetries).toBe(true);
      expect(exhausted.guidance).toMatch(/Retry limit \(3\) reached/i);

      const finalSucceeded = buildSettlementRetryHistory(
        [
          ...exhaustedAttempts.slice(0, 2),
          { ...exhaustedAttempts[2], outcome: "succeeded", summary: "Final retry succeeded" },
        ],
        3,
      );
      expect(finalSucceeded.hasExhaustedRetries).toBe(false);
    });

    it("sanitizes currency amounts with token codes", () => {
      expect(sanitizeRetrySummary("Shortfall of 2500.50 USDC")).toBe(
        "Shortfall of [REDACTED_AMOUNT]",
      );
    });
  });

  describe("SettlementRetryHistoryPanel", () => {
    it("renders attempt rows with redacted summaries and outcome badges", () => {
      render(<SettlementRetryHistoryPanel attempts={sampleAttempts} />);

      expect(screen.getByTestId("settlement-retry-history-panel")).toBeInTheDocument();
      expect(screen.getByTestId("settlement-retry-row-att_1")).toBeInTheDocument();
      expect(screen.getByTestId("settlement-retry-row-att_2")).toBeInTheDocument();
      expect(screen.getByText("NETWORK_TIMEOUT")).toBeInTheDocument();
      expect(screen.queryByText(/\$8,500/)).not.toBeInTheDocument();
      expect(screen.queryByText(/bob@example\.com/)).not.toBeInTheDocument();
    });

    it("renders empty state when there are zero retry attempts", () => {
      render(<SettlementRetryHistoryPanel attempts={[]} />);
      expect(screen.getByTestId("settlement-retry-empty-state")).toBeInTheDocument();
    });

    it("renders retry exhaustion alert banner when maxAttempts is reached with failures", () => {
      const attempts: SettlementRetryAttempt[] = [
        {
          id: "f1",
          payrollRunId: "pr_789",
          attemptNumber: 1,
          timestamp: "2026-06-01T10:00:00Z",
          outcome: "failed",
          summary: "Attempt 1 failed",
        },
        {
          id: "f2",
          payrollRunId: "pr_789",
          attemptNumber: 2,
          timestamp: "2026-06-01T10:05:00Z",
          outcome: "failed",
          summary: "Attempt 2 failed",
        },
      ];

      render(<SettlementRetryHistoryPanel attempts={attempts} maxAttempts={2} />);
      expect(screen.getByTestId("settlement-retry-exhausted-banner")).toBeInTheDocument();
    });
  });
});
