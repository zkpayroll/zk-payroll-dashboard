import { describe, expect, it } from "vitest";
import {
  canSafelyRetrySettlement,
  DEFAULT_SETTLEMENT_COOLDOWN_SECONDS,
  DEFAULT_SETTLEMENT_MAX_ATTEMPTS,
  evaluateSettlementRetryGuidance,
  formatSettlementRetryWait,
  SETTLEMENT_RETRY_OUTCOME_LABELS,
} from "@/lib/payroll/settlementRetryGuidance";

const BASE_NOW = 1_750_000_000_000;

describe("settlementRetryGuidance", () => {
  describe("success cases (retry allowed)", () => {
    it("allows retry when batch is unsettled and within policy limits", () => {
      const guidance = evaluateSettlementRetryGuidance({
        batchId: "batch_2025_01",
        attemptCount: 1,
        maxAttempts: 3,
        status: "failed",
        now: BASE_NOW,
      });

      expect(guidance.outcome).toBe("allowed");
      expect(guidance.reason).toBe("RETRY_ELIGIBLE");
      expect(guidance.canRetry).toBe(true);
      expect(guidance.remainingAttempts).toBe(2);
      expect(guidance.retryAfterSeconds).toBeNull();
      expect(guidance.batchId).toBe("batch_2025_01");
      expect(guidance.nextSteps.length).toBeGreaterThan(0);
    });

    it("provides transient failure guidance when isTransientFailure is true", () => {
      const guidance = evaluateSettlementRetryGuidance({
        batchId: "batch_transient_1",
        attemptCount: 1,
        maxAttempts: 3,
        isTransientFailure: true,
        now: BASE_NOW,
      });

      expect(guidance.outcome).toBe("allowed");
      expect(guidance.reason).toBe("TRANSIENT_FAILURE_RETRY");
      expect(guidance.canRetry).toBe(true);
      expect(guidance.title).toMatch(/transient/i);
      expect(canSafelyRetrySettlement({ batchId: "batch_transient_1", attemptCount: 1 })).toBe(true);
    });

    it("allows retry once cooldown has exactly elapsed", () => {
      const guidance = evaluateSettlementRetryGuidance({
        batchId: "batch_cooldown_done",
        attemptCount: 1,
        maxAttempts: 3,
        cooldownSeconds: 60,
        lastAttemptAt: BASE_NOW - 60_000,
        now: BASE_NOW,
      });

      expect(guidance.outcome).toBe("allowed");
      expect(guidance.canRetry).toBe(true);
      expect(guidance.retryAfterSeconds).toBeNull();
    });
  });

  describe("blocked cases (unsafe to retry)", () => {
    it("blocks retry when already settled via isSettled flag", () => {
      const guidance = evaluateSettlementRetryGuidance({
        batchId: "batch_settled_1",
        isSettled: true,
        attemptCount: 1,
      });

      expect(guidance.outcome).toBe("blocked");
      expect(guidance.reason).toBe("ALREADY_SETTLED");
      expect(guidance.canRetry).toBe(false);
      expect(guidance.remainingAttempts).toBe(0);
      expect(guidance.remediationHref).toBe("/history");
    });

    it("blocks retry when a settlement receipt exists or status is settled", () => {
      const withReceipt = evaluateSettlementRetryGuidance({
        batchId: "batch_receipt",
        hasSettlementReceipt: true,
      });
      const withStatus = evaluateSettlementRetryGuidance({
        batchId: "batch_status_settled",
        status: "SETTLED",
      });

      expect(withReceipt.reason).toBe("ALREADY_SETTLED");
      expect(withReceipt.canRetry).toBe(false);
      expect(withStatus.reason).toBe("ALREADY_SETTLED");
      expect(withStatus.canRetry).toBe(false);
    });

    it("blocks retry when run is cancelled", () => {
      const guidance = evaluateSettlementRetryGuidance({
        batchId: "batch_cancelled",
        status: "cancelled",
      });

      expect(guidance.outcome).toBe("blocked");
      expect(guidance.reason).toBe("RUN_CANCELLED");
      expect(guidance.canRetry).toBe(false);
    });

    it("blocks retry when smart contracts are paused", () => {
      const guidance = evaluateSettlementRetryGuidance({
        batchId: "batch_paused",
        isContractPaused: true,
      });

      expect(guidance.outcome).toBe("blocked");
      expect(guidance.reason).toBe("CONTRACT_PAUSED");
      expect(guidance.canRetry).toBe(false);
      expect(guidance.remediationHref).toBe("/admin");
    });

    it("blocks retry when payout asset is paused", () => {
      const guidance = evaluateSettlementRetryGuidance({
        batchId: "batch_asset_paused",
        isAssetPaused: true,
      });

      expect(guidance.outcome).toBe("blocked");
      expect(guidance.reason).toBe("ASSET_PAUSED");
      expect(guidance.canRetry).toBe(false);
      expect(guidance.remediationHref).toBe("/settings/assets");
    });

    it("blocks retry when proof is expired or invalid", () => {
      const expired = evaluateSettlementRetryGuidance({
        batchId: "batch_expired_proof",
        proofStatus: "expired",
      });
      const invalid = evaluateSettlementRetryGuidance({
        batchId: "batch_invalid_proof",
        proofStatus: "invalid",
      });
      const missing = evaluateSettlementRetryGuidance({
        batchId: "batch_missing_proof",
        proofStatus: "missing",
      });

      expect(expired.reason).toBe("PROOF_EXPIRED");
      expect(expired.canRetry).toBe(false);
      expect(invalid.reason).toBe("PROOF_INVALID");
      expect(invalid.canRetry).toBe(false);
      expect(missing.reason).toBe("PROOF_INVALID");
      expect(missing.canRetry).toBe(false);
    });
  });

  describe("deferred cases and boundaries", () => {
    it("defers retry during active cooldown and computes remaining seconds", () => {
      const guidance = evaluateSettlementRetryGuidance({
        batchId: "batch_cooldown",
        attemptCount: 1,
        maxAttempts: 3,
        cooldownSeconds: 60,
        lastAttemptAt: BASE_NOW - 25_200,
        now: BASE_NOW,
      });

      expect(guidance.outcome).toBe("deferred");
      expect(guidance.reason).toBe("COOLDOWN_ACTIVE");
      expect(guidance.canRetry).toBe(false);
      expect(guidance.retryAfterSeconds).toBe(35);
      expect(guidance.remainingAttempts).toBe(2);
    });

    it("defers retry when attemptCount reaches exact maxAttempts boundary", () => {
      const atLimit = evaluateSettlementRetryGuidance({
        batchId: "batch_limit",
        attemptCount: 3,
        maxAttempts: 3,
      });
      const belowLimit = evaluateSettlementRetryGuidance({
        batchId: "batch_limit",
        attemptCount: 2,
        maxAttempts: 3,
      });

      expect(atLimit.outcome).toBe("deferred");
      expect(atLimit.reason).toBe("MAX_ATTEMPTS_REACHED");
      expect(atLimit.canRetry).toBe(false);
      expect(atLimit.remainingAttempts).toBe(0);

      expect(belowLimit.outcome).toBe("allowed");
      expect(belowLimit.canRetry).toBe(true);
      expect(belowLimit.remainingAttempts).toBe(1);
    });

    it("defers retry when reconciliation is pending or mismatched", () => {
      const pending = evaluateSettlementRetryGuidance({
        batchId: "batch_recon_pending",
        reconciliationStatus: "pending",
      });
      const mismatch = evaluateSettlementRetryGuidance({
        batchId: "batch_recon_mismatch",
        reconciliationStatus: "mismatch",
      });

      expect(pending.outcome).toBe("deferred");
      expect(pending.reason).toBe("RECONCILIATION_PENDING");
      expect(pending.canRetry).toBe(false);

      expect(mismatch.outcome).toBe("deferred");
      expect(mismatch.reason).toBe("RECONCILIATION_MISMATCH");
      expect(mismatch.canRetry).toBe(false);
    });
  });

  describe("invalid state handling and privacy guarantees", () => {
    it("handles null, undefined, negative, and NaN inputs safely", () => {
      const fromNull = evaluateSettlementRetryGuidance(null);
      expect(fromNull.batchId).toBe("unknown-batch");
      expect(fromNull.maxAttempts).toBe(DEFAULT_SETTLEMENT_MAX_ATTEMPTS);
      expect(fromNull.attemptCount).toBe(0);
      expect(fromNull.canRetry).toBe(true);

      const fromInvalidNumbers = evaluateSettlementRetryGuidance({
        batchId: "   ",
        attemptCount: Number.NaN,
        maxAttempts: -5,
        cooldownSeconds: Number.POSITIVE_INFINITY,
        lastAttemptAt: Number.NaN,
        now: BASE_NOW,
      });
      expect(fromInvalidNumbers.batchId).toBe("unknown-batch");
      expect(fromInvalidNumbers.maxAttempts).toBe(DEFAULT_SETTLEMENT_MAX_ATTEMPTS);
      expect(fromInvalidNumbers.attemptCount).toBe(0);
      expect(fromInvalidNumbers.outcome).toBe("allowed");
    });

    it("never echoes sensitive or malformed batch identifiers in guidance output", () => {
      const sensitiveInput = "alice@corp.io salary=$145000 secret_proof_0xdeadbeef";
      const guidance = evaluateSettlementRetryGuidance({
        batchId: sensitiveInput,
        isContractPaused: true,
      });

      const serialized = JSON.stringify(guidance);
      expect(guidance.batchId).toBe("unknown-batch");
      expect(serialized).not.toContain("alice@corp.io");
      expect(serialized).not.toContain("$145000");
      expect(serialized).not.toContain("secret_proof_0xdeadbeef");
    });

    it("formats cooldown durations and exposes outcome labels", () => {
      expect(formatSettlementRetryWait(0)).toBe("now");
      expect(formatSettlementRetryWait(-10)).toBe("now");
      expect(formatSettlementRetryWait(1)).toBe("1 second");
      expect(formatSettlementRetryWait(45)).toBe("45 seconds");
      expect(formatSettlementRetryWait(60)).toBe("1 minute");
      expect(formatSettlementRetryWait(95)).toBe("1m 35s");
      expect(DEFAULT_SETTLEMENT_COOLDOWN_SECONDS).toBe(60);
      expect(SETTLEMENT_RETRY_OUTCOME_LABELS.blocked).toBe("Retry blocked");
    });
  });
});
