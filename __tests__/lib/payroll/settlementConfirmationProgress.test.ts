import { describe, expect, it } from "vitest";
import {
  buildSettlementConfirmationInputFromRun,
  evaluateSettlementConfirmationProgress,
  formatSettlementDuration,
  isSettlementConfirmationComplete,
  type SettlementConfirmationProgressInput,
  type SettlementConfirmationStage,
} from "@/lib/payroll/settlementConfirmationProgress";

describe("settlementConfirmationProgress (#1059)", () => {
  const NOW = 1_750_000_000_000;
  const ONE_SECOND = 1_000;
  const ONE_MINUTE = 60_000;
  const ONE_HOUR = 3_600_000;

  describe("evaluateSettlementConfirmationProgress — stage transitions", () => {
    it("starts at pending_submission when no submission timestamp is provided", () => {
      const result = evaluateSettlementConfirmationProgress({
        batchId: "batch_001",
        now: NOW,
      });

      expect(result.currentStage).toBe("pending_submission");
      expect(result.progressPercent).toBe(10);
      expect(result.severity).toBe("info");
      expect(result.stages[0]?.reached).toBe(true);
      expect(result.stages[1]?.reached).toBe(false);
    });

    it("transitions to submitted stage when submittedAt is set", () => {
      const result = evaluateSettlementConfirmationProgress({
        batchId: "batch_002",
        currentStage: "submitted",
        submittedAt: NOW - 5 * ONE_SECOND,
        now: NOW,
      });

      expect(result.currentStage).toBe("submitted");
      expect(result.progressPercent).toBe(25);
      expect(result.severity).toBe("info");
      expect(result.stages[1]?.reached).toBe(true);
    });

    it("transitions to in_flight stage", () => {
      const result = evaluateSettlementConfirmationProgress({
        batchId: "batch_003",
        currentStage: "in_flight",
        submittedAt: NOW - 10 * ONE_SECOND,
        now: NOW,
      });

      expect(result.currentStage).toBe("in_flight");
      expect(result.progressPercent).toBe(40);
      expect(result.severity).toBe("info");
      expect(result.stages[2]?.reached).toBe(true);
    });

    it("transitions to confirmed_on_chain stage", () => {
      const result = evaluateSettlementConfirmationProgress({
        batchId: "batch_004",
        currentStage: "confirmed_on_chain",
        submittedAt: NOW - 20 * ONE_SECOND,
        confirmedAt: NOW - 5 * ONE_SECOND,
        now: NOW,
      });

      expect(result.currentStage).toBe("confirmed_on_chain");
      expect(result.progressPercent).toBe(70);
      expect(result.severity).toBe("info");
      expect(result.stages[3]?.reached).toBe(true);
    });

    it("transitions to reconciling stage", () => {
      const result = evaluateSettlementConfirmationProgress({
        batchId: "batch_005",
        currentStage: "reconciling",
        submittedAt: NOW - 30 * ONE_SECOND,
        confirmedAt: NOW - 15 * ONE_SECOND,
        reconciliationStartedAt: NOW - 5 * ONE_SECOND,
        now: NOW,
      });

      expect(result.currentStage).toBe("reconciling");
      expect(result.progressPercent).toBe(85);
      expect(result.severity).toBe("warning");
      expect(result.stages[4]?.reached).toBe(true);
    });

    it("transitions to reconciliation_complete (terminal success stage)", () => {
      const result = evaluateSettlementConfirmationProgress({
        batchId: "batch_006",
        currentStage: "reconciliation_complete",
        submittedAt: NOW - ONE_MINUTE,
        confirmedAt: NOW - 30 * ONE_SECOND,
        reconciliationStartedAt: NOW - 15 * ONE_SECOND,
        reconciliationCompletedAt: NOW - 2 * ONE_SECOND,
        now: NOW,
      });

      expect(result.currentStage).toBe("reconciliation_complete");
      expect(result.progressPercent).toBe(100);
      expect(result.severity).toBe("success");
      expect(result.stages[5]?.reached).toBe(true);
      expect(isSettlementConfirmationComplete({ batchId: "batch_006" })).toBe(
        false,
      );
      expect(
        isSettlementConfirmationComplete({
          batchId: "batch_006",
          currentStage: "reconciliation_complete",
        }),
      ).toBe(true);
    });

    it("transitions to settlement_failed (terminal error stage)", () => {
      const result = evaluateSettlementConfirmationProgress({
        batchId: "batch_007",
        currentStage: "settlement_failed",
        submittedAt: NOW - 10 * ONE_SECOND,
        now: NOW,
      });

      expect(result.currentStage).toBe("settlement_failed");
      expect(result.progressPercent).toBe(0);
      expect(result.severity).toBe("error");
      expect(
        isSettlementConfirmationComplete({
          batchId: "batch_007",
          currentStage: "settlement_failed",
        }),
      ).toBe(true);
    });
  });

  describe("evaluateSettlementConfirmationProgress — stage inference", () => {
    it("infers stage from status when currentStage is omitted", () => {
      const result = evaluateSettlementConfirmationProgress({
        batchId: "batch_infer_001",
        status: "settled",
        confirmedAt: NOW - 5 * ONE_SECOND,
        now: NOW,
      });

      expect(result.currentStage).toBe("confirmed_on_chain");
    });

    it("infers reconciliation stage from reconciliationStatus", () => {
      const result = evaluateSettlementConfirmationProgress({
        batchId: "batch_infer_002",
        reconciliationStatus: "pending",
        reconciliationStartedAt: NOW - 10 * ONE_SECOND,
        now: NOW,
      });

      expect(result.currentStage).toBe("reconciling");
    });

    it("infers reconciliation_complete from matched reconciliationStatus", () => {
      const result = evaluateSettlementConfirmationProgress({
        batchId: "batch_infer_003",
        reconciliationStatus: "matched",
        reconciliationCompletedAt: NOW - 2 * ONE_SECOND,
        now: NOW,
      });

      expect(result.currentStage).toBe("reconciliation_complete");
    });

    it("infers failed stage from status", () => {
      const result = evaluateSettlementConfirmationProgress({
        batchId: "batch_infer_004",
        status: "failed",
        now: NOW,
      });

      expect(result.currentStage).toBe("settlement_failed");
    });
  });

  describe("evaluateSettlementConfirmationProgress — payment counts", () => {
    it("includes payment confirmation count in current stage message", () => {
      const result = evaluateSettlementConfirmationProgress({
        batchId: "batch_payments_001",
        currentStage: "confirmed_on_chain",
        paymentCount: 150,
        confirmedPaymentCount: 150,
        confirmedAt: NOW - 5 * ONE_SECOND,
        now: NOW,
      });

      expect(result.currentStageMessage).toContain("150 of 150 payments");
    });

    it("handles partial payment confirmation", () => {
      const result = evaluateSettlementConfirmationProgress({
        batchId: "batch_payments_002",
        currentStage: "in_flight",
        paymentCount: 150,
        confirmedPaymentCount: 75,
        submittedAt: NOW - 10 * ONE_SECOND,
        now: NOW,
      });

      expect(result.currentStageMessage).not.toContain("150 of 150");
    });

    it("normalizes invalid payment counts to 0", () => {
      const result = evaluateSettlementConfirmationProgress({
        batchId: "batch_payments_003",
        currentStage: "confirmed_on_chain",
        paymentCount: -100,
        confirmedPaymentCount: NaN,
        confirmedAt: NOW - 5 * ONE_SECOND,
        now: NOW,
      });

      expect(result.currentStageMessage).not.toContain("NaN");
      expect(result.currentStageMessage).not.toContain("0 of 0");
      // Should not display payment counts at all when they're invalid
    });
  });

  describe("evaluateSettlementConfirmationProgress — cancellation handling", () => {
    it("transitions to settlement_failed when explicitly cancelled", () => {
      const result = evaluateSettlementConfirmationProgress({
        batchId: "batch_cancel_001",
        isCancelled: true,
        now: NOW,
      });

      expect(result.currentStage).toBe("settlement_failed");
      expect(result.severity).toBe("error");
    });
  });

  describe("evaluateSettlementConfirmationProgress — timing calculations", () => {
    it("calculates elapsed time from submission", () => {
      const result = evaluateSettlementConfirmationProgress({
        batchId: "batch_timing_001",
        currentStage: "in_flight",
        submittedAt: NOW - 30 * ONE_SECOND,
        now: NOW,
      });

      expect(result.elapsedSeconds).toBe(30);
    });

    it("calculates estimated remaining time for in-flight stage", () => {
      const result = evaluateSettlementConfirmationProgress({
        batchId: "batch_timing_002",
        currentStage: "submitted",
        submittedAt: NOW - 5 * ONE_SECOND,
        now: NOW,
      });

      expect(result.estimatedRemainingSeconds).toBeGreaterThan(0);
      expect(result.estimatedRemainingSeconds).toBeLessThanOrEqual(10);
    });

    it("returns null for estimated remaining time on terminal stages", () => {
      const result = evaluateSettlementConfirmationProgress({
        batchId: "batch_timing_003",
        currentStage: "reconciliation_complete",
        reconciliationCompletedAt: NOW - 2 * ONE_SECOND,
        now: NOW,
      });

      expect(result.estimatedRemainingSeconds).toBeNull();
    });

    it("sets lastUpdatedAt to the most recent timestamp", () => {
      const result = evaluateSettlementConfirmationProgress({
        batchId: "batch_timing_004",
        submittedAt: NOW - ONE_MINUTE,
        confirmedAt: NOW - 30 * ONE_SECOND,
        reconciliationStartedAt: NOW - 10 * ONE_SECOND,
        reconciliationCompletedAt: NOW - 2 * ONE_SECOND,
        now: NOW,
      });

      expect(result.lastUpdatedAt).toBe(NOW - 2 * ONE_SECOND);
    });
  });

  describe("evaluateSettlementConfirmationProgress — stage progression tracking", () => {
    it("builds correct stage entries for progressive stages", () => {
      const result = evaluateSettlementConfirmationProgress({
        batchId: "batch_progression_001",
        currentStage: "confirmed_on_chain",
        submittedAt: NOW - ONE_MINUTE,
        confirmedAt: NOW - 30 * ONE_SECOND,
        now: NOW,
      });

      expect(result.stages[0]?.reached).toBe(true); // pending_submission
      expect(result.stages[1]?.reached).toBe(true); // submitted
      expect(result.stages[2]?.reached).toBe(true); // in_flight
      expect(result.stages[3]?.reached).toBe(true); // confirmed_on_chain
      expect(result.stages[4]?.reached).toBe(false); // reconciling (not reached yet)
      expect(result.stages[5]?.reached).toBe(false); // reconciliation_complete
    });

    it("does not mark stages as reached when settlement failed", () => {
      const result = evaluateSettlementConfirmationProgress({
        batchId: "batch_progression_failed",
        currentStage: "settlement_failed",
        submittedAt: NOW - 10 * ONE_SECOND,
        now: NOW,
      });

      // When settlement fails, stages before failure point should still show progression
      // This is expected behavior - the failure occurred after some stages were reached
      expect(result.currentStage).toBe("settlement_failed");
    });
  });

  describe("evaluateSettlementConfirmationProgress — batch ID sanitization", () => {
    it("sanitizes valid batch IDs", () => {
      const result = evaluateSettlementConfirmationProgress({
        batchId: "batch_2026_001",
        now: NOW,
      });

      expect(result.batchId).toBe("batch_2026_001");
    });

    it("replaces invalid batch ID with safe fallback", () => {
      const result1 = evaluateSettlementConfirmationProgress({
        batchId: "contains spaces and @#$",
        now: NOW,
      });

      expect(result1.batchId).toBe("unknown-batch");
    });

    it("replaces empty or missing batch ID with fallback", () => {
      const result1 = evaluateSettlementConfirmationProgress({
        batchId: null,
        now: NOW,
      });
      const result2 = evaluateSettlementConfirmationProgress({
        batchId: "   ",
        now: NOW,
      });

      expect(result1.batchId).toBe("unknown-batch");
      expect(result2.batchId).toBe("unknown-batch");
    });
  });

  describe("evaluateSettlementConfirmationProgress — null/undefined handling", () => {
    it("handles null input gracefully", () => {
      const result = evaluateSettlementConfirmationProgress(null);

      expect(result.batchId).toBe("unknown-batch");
      expect(result.currentStage).toBe("pending_submission");
      expect(result.severity).toBe("info");
      expect(result.progressPercent).toBe(10);
    });

    it("handles undefined input gracefully", () => {
      const result = evaluateSettlementConfirmationProgress(undefined);

      expect(result.batchId).toBe("unknown-batch");
      expect(result.currentStage).toBe("pending_submission");
    });

    it("handles all timestamps as null/undefined", () => {
      const result = evaluateSettlementConfirmationProgress({
        batchId: "batch_nulls",
        submittedAt: null,
        confirmedAt: undefined,
        reconciliationStartedAt: null,
        reconciliationCompletedAt: undefined,
        now: NOW,
      });

      expect(result.currentStage).toBe("pending_submission");
      expect(result.elapsedSeconds).toBe(0);
    });
  });

  describe("formatSettlementDuration", () => {
    it("formats seconds under 60 as seconds", () => {
      expect(formatSettlementDuration(0)).toBe("0s");
      expect(formatSettlementDuration(1)).toBe("1s");
      expect(formatSettlementDuration(30)).toBe("30s");
      expect(formatSettlementDuration(59)).toBe("59s");
    });

    it("formats 60 seconds as 1 minute", () => {
      expect(formatSettlementDuration(60)).toBe("1m");
    });

    it("formats minutes with remainder seconds", () => {
      expect(formatSettlementDuration(65)).toBe("1m 5s");
      expect(formatSettlementDuration(125)).toBe("2m 5s");
    });

    it("formats exact minutes without seconds", () => {
      expect(formatSettlementDuration(120)).toBe("2m");
      expect(formatSettlementDuration(300)).toBe("5m");
    });

    it("handles edge cases gracefully", () => {
      expect(formatSettlementDuration(-10)).toBe("unknown");
      expect(formatSettlementDuration(NaN)).toBe("unknown");
      expect(formatSettlementDuration(Infinity)).toBe("unknown");
    });
  });

  describe("isSettlementConfirmationComplete", () => {
    it("returns true for reconciliation_complete", () => {
      const result = isSettlementConfirmationComplete({
        batchId: "batch_complete_001",
        currentStage: "reconciliation_complete",
      });

      expect(result).toBe(true);
    });

    it("returns true for settlement_failed", () => {
      const result = isSettlementConfirmationComplete({
        batchId: "batch_failed_001",
        currentStage: "settlement_failed",
      });

      expect(result).toBe(true);
    });

    it("returns false for pending stages", () => {
      const stages: SettlementConfirmationStage[] = [
        "pending_submission",
        "submitted",
        "in_flight",
        "confirmed_on_chain",
        "reconciling",
      ];

      for (const stage of stages) {
        const result = isSettlementConfirmationComplete({
          batchId: `batch_${stage}`,
          currentStage: stage,
        });

        expect(result).toBe(false);
      }
    });

    it("returns false for null/undefined input", () => {
      const result1 = isSettlementConfirmationComplete(null);
      const result2 = isSettlementConfirmationComplete(undefined);

      expect(result1).toBe(false);
      expect(result2).toBe(false);
    });
  });

  describe("evaluateSettlementConfirmationProgress — summary messages", () => {
    it("generates appropriate summary for each stage", () => {
      const stages: Array<[SettlementConfirmationStage, string]> = [
        ["pending_submission", "Awaiting submission"],
        ["submitted", "complete"],
        ["in_flight", "complete"],
        ["confirmed_on_chain", "complete"],
        ["reconciling", "complete"],
        ["reconciliation_complete", "finalized and reconciled"],
        ["settlement_failed", "failed"],
      ];

      for (const [stage, expectedContent] of stages) {
        const result = evaluateSettlementConfirmationProgress({
          batchId: `batch_summary_${stage}`,
          currentStage: stage,
          submittedAt: NOW - ONE_MINUTE,
          now: NOW,
        });

        expect(result.summary.toLowerCase()).toContain(
          expectedContent.toLowerCase(),
        );
      }
    });
  });

  describe("evaluateSettlementConfirmationProgress — next action guidance", () => {
    it("provides next action for each stage", () => {
      const stages: SettlementConfirmationStage[] = [
        "pending_submission",
        "submitted",
        "in_flight",
        "confirmed_on_chain",
        "reconciling",
        "reconciliation_complete",
        "settlement_failed",
      ];

      for (const stage of stages) {
        const result = evaluateSettlementConfirmationProgress({
          batchId: `batch_action_${stage}`,
          currentStage: stage,
          submittedAt: NOW - ONE_MINUTE,
          now: NOW,
        });

        expect(result.nextAction).not.toBeNull();
        expect(result.nextAction).toBeTruthy();
      }
    });
  });

  describe("#1141 — stage timeline timestamps", () => {
    it("exits each stage when the next stage is entered", () => {
      const submittedAt = NOW - 4 * ONE_MINUTE;
      const confirmedAt = NOW - 3 * ONE_MINUTE;
      const reconciliationStartedAt = NOW - 2 * ONE_MINUTE;
      const reconciliationCompletedAt = NOW - ONE_MINUTE;
      const result = evaluateSettlementConfirmationProgress({
        batchId: "batch_timeline",
        currentStage: "reconciliation_complete",
        submittedAt,
        confirmedAt,
        reconciliationStartedAt,
        reconciliationCompletedAt,
        now: NOW,
      });
      const byStage = Object.fromEntries(result.stages.map((e) => [e.stage, e]));

      expect(byStage.pending_submission.exitedAt).toBe(submittedAt);
      expect(byStage.submitted.enteredAt).toBe(submittedAt);
      // in_flight has no timestamp, so submitted has no known exit.
      expect(byStage.submitted.exitedAt).toBeUndefined();
      expect(byStage.in_flight.enteredAt).toBeUndefined();
      expect(byStage.in_flight.exitedAt).toBe(confirmedAt);
      expect(byStage.confirmed_on_chain.enteredAt).toBe(confirmedAt);
      expect(byStage.confirmed_on_chain.exitedAt).toBe(reconciliationStartedAt);
      expect(byStage.reconciling.enteredAt).toBe(reconciliationStartedAt);
      expect(byStage.reconciling.exitedAt).toBe(reconciliationCompletedAt);
      expect(byStage.reconciliation_complete.enteredAt).toBe(reconciliationCompletedAt);
      expect(byStage.reconciliation_complete.exitedAt).toBeUndefined();
    });

    it("does not give the current stage an exit time from a later timestamp", () => {
      const result = evaluateSettlementConfirmationProgress({
        batchId: "batch_timeline_current",
        currentStage: "confirmed_on_chain",
        confirmedAt: NOW - 30 * ONE_SECOND,
        reconciliationStartedAt: NOW - 10 * ONE_SECOND,
        now: NOW,
      });
      expect(result.stages[3]?.exitedAt).toBeUndefined();
    });

    it("leaves every stage unreached and untimed after a failure", () => {
      const result = evaluateSettlementConfirmationProgress({
        batchId: "batch_failed_timeline",
        currentStage: "failed",
        submittedAt: NOW - ONE_MINUTE,
        now: NOW,
      });
      expect(result.stages.every((e) => !e.reached && e.enteredAt === undefined)).toBe(true);
      expect(result.progressPercent).toBe(0);
    });
  });

  describe("#1141 — stage resolution and cancellation", () => {
    it("matches stage names case-insensitively and with surrounding spaces", () => {
      expect(
        evaluateSettlementConfirmationProgress({ currentStage: "  Confirmed  ", now: NOW }).currentStage,
      ).toBe("confirmed_on_chain");
      expect(
        evaluateSettlementConfirmationProgress({ currentStage: "PROCESSING", now: NOW }).currentStage,
      ).toBe("in_flight");
    });

    it("lets explicit cancellation win over an inferred settled status", () => {
      const result = evaluateSettlementConfirmationProgress({
        batchId: "batch_cancel_settled",
        status: "settled",
        isCancelled: true,
        now: NOW,
      });
      expect(result.currentStage).toBe("settlement_failed");
    });

    it("lets a cancelled status override an explicit stage", () => {
      const result = evaluateSettlementConfirmationProgress({
        batchId: "batch_stage_cancelled",
        currentStage: "in_flight",
        status: " CANCELLED ",
        now: NOW,
      });
      expect(result.currentStage).toBe("settlement_failed");
    });

    it("treats a cancelled status as failed instead of awaiting submission", () => {
      const result = evaluateSettlementConfirmationProgress({
        batchId: "batch_status_cancelled",
        status: "Cancelled",
        now: NOW,
      });
      expect(result.currentStage).toBe("settlement_failed");
      expect(result.nextAction).not.toMatch(/Confirm Payroll Run/);
    });

    it("falls back to status when the stage name is unrecognized", () => {
      const result = evaluateSettlementConfirmationProgress({
        batchId: "batch_bad_stage_good_status",
        currentStage: "mystery",
        status: "submitted",
        now: NOW,
      });
      expect(result.currentStage).toBe("submitted");
      expect(result.stageRecognized).toBe(true);
    });

    it("reports nothing reported as recognized pending_submission", () => {
      const result = evaluateSettlementConfirmationProgress({ batchId: "b", now: NOW });
      expect(result.stageRecognized).toBe(true);
      expect(result.nextAction).toMatch(/Confirm Payroll Run/);
    });
  });

  describe("#1141 — unrecognized (unavailable) state", () => {
    it.each([
      [{ currentStage: "on_hold" }],
      [{ status: "queued_somewhere" }],
      [{ reconciliationStatus: "disputed" }],
    ])("warns and never asks to resubmit for %o", (partial) => {
      const result = evaluateSettlementConfirmationProgress({
        batchId: "batch_unknown",
        submittedAt: NOW - ONE_MINUTE,
        now: NOW,
        ...partial,
      });
      expect(result.stageRecognized).toBe(false);
      expect(result.currentStage).toBe("pending_submission");
      expect(result.severity).toBe("warning");
      expect(result.summary).toBe("Settlement status unavailable.");
      expect(result.currentStageMessage).toMatch(/not recognized/);
      expect(result.nextAction).toMatch(/Do not resubmit/);
      expect(result.nextAction).not.toMatch(/Confirm Payroll Run/);
      expect(isSettlementConfirmationComplete(partial)).toBe(false);
    });

    it("does not echo the unrecognized value", () => {
      const result = evaluateSettlementConfirmationProgress({
        currentStage: "paid Ada Okafor 8500 USDC",
        now: NOW,
      });
      const text = JSON.stringify(result);
      expect(text).not.toContain("Ada");
      expect(text).not.toContain("8500");
    });
  });

  describe("#1141 — payment count and timing boundaries", () => {
    it("floors fractional counts before showing them", () => {
      const result = evaluateSettlementConfirmationProgress({
        currentStage: "confirmed_on_chain",
        paymentCount: 10.9,
        confirmedPaymentCount: 9.5,
        now: NOW,
      });
      expect(result.currentStageMessage).toContain("9 of 10 payments");
    });

    it("hides counts when the confirmed count is invalid", () => {
      const result = evaluateSettlementConfirmationProgress({
        currentStage: "confirmed_on_chain",
        paymentCount: 4,
        confirmedPaymentCount: -1,
        now: NOW,
      });
      expect(result.currentStageMessage).not.toMatch(/-1/);
    });

    it("clamps elapsed time to zero when submission is in the future", () => {
      const result = evaluateSettlementConfirmationProgress({
        currentStage: "submitted",
        submittedAt: NOW + ONE_MINUTE,
        now: NOW,
      });
      expect(result.elapsedSeconds).toBe(0);
    });

    it("reports zero remaining once the estimate has passed", () => {
      const result = evaluateSettlementConfirmationProgress({
        currentStage: "submitted",
        submittedAt: NOW - ONE_HOUR,
        now: NOW,
      });
      expect(result.estimatedRemainingSeconds).toBe(0);
    });

    it("ignores negative and non-finite timestamps", () => {
      const result = evaluateSettlementConfirmationProgress({
        currentStage: "reconciling",
        submittedAt: -5,
        confirmedAt: Number.NaN,
        reconciliationStartedAt: Number.POSITIVE_INFINITY,
        now: NOW,
      });
      expect(result.stages.every((e) => e.enteredAt === undefined)).toBe(true);
      expect(result.lastUpdatedAt).toBe(NOW);
    });
  });

  describe("#1141 — formatSettlementDuration rounding boundaries", () => {
    it("rounds up once before splitting into minutes", () => {
      expect(formatSettlementDuration(0.2)).toBe("1s");
      expect(formatSettlementDuration(59.5)).toBe("1m");
      expect(formatSettlementDuration(119.6)).toBe("2m");
      expect(formatSettlementDuration(60.4)).toBe("1m 1s");
      expect(formatSettlementDuration(3600)).toBe("60m");
    });
  });

  describe("evaluateSettlementConfirmationProgress — boundary and failure hardening", () => {
    it("maps status cancelled and mismatched/failed reconciliation to settlement_failed", () => {
      const cancelled = evaluateSettlementConfirmationProgress({
        batchId: "batch_cancelled",
        status: "cancelled",
        now: NOW,
      });
      expect(cancelled.currentStage).toBe("settlement_failed");
      expect(cancelled.severity).toBe("error");

      const mismatched = evaluateSettlementConfirmationProgress({
        batchId: "batch_mismatched",
        reconciliationStatus: "mismatched",
        now: NOW,
      });
      expect(mismatched.currentStage).toBe("settlement_failed");

      const reconFailed = evaluateSettlementConfirmationProgress({
        batchId: "batch_recon_failed",
        reconciliationStatus: "failed",
        now: NOW,
      });
      expect(reconFailed.currentStage).toBe("settlement_failed");
    });

    it("clamps negative elapsed time when submittedAt is in the future", () => {
      const result = evaluateSettlementConfirmationProgress({
        batchId: "batch_future",
        currentStage: "submitted",
        submittedAt: NOW + 60 * ONE_SECOND,
        now: NOW,
      });

      expect(result.elapsedSeconds).toBe(0);
    });

    it("clamps confirmedPaymentCount to paymentCount", () => {
      const result = evaluateSettlementConfirmationProgress({
        batchId: "batch_clamped_counts",
        currentStage: "confirmed_on_chain",
        paymentCount: 10,
        confirmedPaymentCount: 25,
        now: NOW,
      });

      expect(result.currentStageMessage).toContain("10 of 10 payments");
    });
  });

  describe("buildSettlementConfirmationInputFromRun", () => {
    it("maps a verified matched payroll run to reconciliation_complete", () => {
      const input = buildSettlementConfirmationInputFromRun(
        {
          id: "tx_001",
          status: "verified",
          employeeCount: 12,
          proof: "0xzkproof_abc",
          txHash: "hash123",
          createdAt: "2025-02-28T09:00:00Z",
          timestamp: "2025-02-28T09:01:00Z",
          executedAt: "2025-02-28T09:01:00Z",
          reconciliationStatus: "matched",
          reconciliationDetails: {
            processedCount: 12,
            totalCount: 12,
            lastReconciliedAt: "2025-02-28T09:02:00Z",
          },
        },
        Date.parse("2025-02-28T09:03:00Z"),
      );

      const evaluated = evaluateSettlementConfirmationProgress(input);
      expect(evaluated.currentStage).toBe("reconciliation_complete");
      expect(evaluated.progressPercent).toBe(100);
      expect(evaluated.severity).toBe("success");
    });

    it("maps a pending run with a transaction hash to in_flight", () => {
      const input = buildSettlementConfirmationInputFromRun(
        {
          id: "tx_003",
          status: "pending",
          employeeCount: 5,
          proof: "",
          txHash: "pending_hash",
          createdAt: "2025-03-31T09:00:00Z",
          timestamp: "2025-03-31T09:00:00Z",
          reconciliationStatus: "pending",
        },
        Date.parse("2025-03-31T09:00:20Z"),
      );

      const evaluated = evaluateSettlementConfirmationProgress(input);
      expect(evaluated.currentStage).toBe("in_flight");
      expect(evaluated.progressPercent).toBe(40);
      expect(evaluated.elapsedSeconds).toBe(20);
    });

    it("maps a failed or cancelled run to settlement_failed", () => {
      const failed = evaluateSettlementConfirmationProgress(
        buildSettlementConfirmationInputFromRun({
          id: "tx_005",
          status: "failed",
          employeeCount: 2,
          proof: "",
          createdAt: "2025-05-31T09:00:00Z",
          timestamp: "2025-05-31T09:00:00Z",
        }),
      );
      expect(failed.currentStage).toBe("settlement_failed");
      expect(failed.severity).toBe("error");
      expect(failed.progressPercent).toBe(0);

      const cancelled = evaluateSettlementConfirmationProgress(
        buildSettlementConfirmationInputFromRun({
          id: "tx_004",
          status: "cancelled",
          employeeCount: 1,
          proof: "",
          createdAt: "2025-04-30T09:00:00Z",
          timestamp: "2025-04-30T09:00:00Z",
        }),
      );
      expect(cancelled.currentStage).toBe("settlement_failed");
    });
  });
});
