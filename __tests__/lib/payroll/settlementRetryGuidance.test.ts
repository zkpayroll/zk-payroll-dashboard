import { describe, expect, it } from "vitest";
import {
  DEFAULT_PAYOUT_BATCH_MAX_RETRIES,
  evaluatePayoutBatchRetryGuidance,
  type PayoutBatchRetryGuidance,
} from "@/lib/payroll/payoutBatchRetryGuidance";
import {
  MAX_PAUSE_REASON_LENGTH,
  MAX_SETTLEMENT_RETRY_ATTEMPTS_LIMIT,
  containsSensitiveSettlementData,
  evaluateValidatedSettlementRetryGuidance,
  validateSettlementRetryGuidanceInput,
  validateSettlementRetryGuidanceOutput,
  type SettlementRetryGuidanceInput,
} from "@/lib/payroll/settlementRetryGuidanceValidation";

const VALID_TX_HASH =
  "0x0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

describe("settlementRetryGuidanceValidation (#1057 & #1058)", () => {
  describe("validateSettlementRetryGuidanceInput — success cases", () => {
    it("accepts a valid minimal settlement retry input", () => {
      const result = validateSettlementRetryGuidanceInput({
        payrollId: "run_2026_001",
      });

      expect(result.isValid).toBe(true);
      expect(result.errors).toHaveLength(0);
      expect(result.warnings).toHaveLength(0);
    });

    it("accepts a complete valid settlement retry input with receipt, tx hash, and timing", () => {
      const now = 1_750_000_000_000;
      const result = validateSettlementRetryGuidanceInput({
        payrollId: "run_2026_002",
        attempt: 2,
        maxAttempts: 3,
        receiptId: "rcpt_settlement_001",
        transactionHash: VALID_TX_HASH,
        status: "failed",
        reconciliationStatus: "failed",
        discrepancies: ["Commitment root mismatch"],
        pauseReason: "Scheduled maintenance window",
        cooldownSeconds: 60,
        lastAttemptAt: now - 120_000,
        now,
      });

      expect(result.isValid).toBe(true);
      expect(result.errors).toHaveLength(0);
      expect(result.warnings).toHaveLength(0);
    });
  });

  describe("validateSettlementRetryGuidanceInput — failure & boundary cases", () => {
    it("rejects null or undefined input safely without throwing", () => {
      const nullResult = validateSettlementRetryGuidanceInput(null);
      const undefResult = validateSettlementRetryGuidanceInput(undefined);

      expect(nullResult.isValid).toBe(false);
      expect(nullResult.errors[0]?.code).toBe("PAYROLL_ID_MISSING");
      expect(undefResult.isValid).toBe(false);
      expect(undefResult.errors[0]?.code).toBe("PAYROLL_ID_MISSING");
    });

    it("rejects empty or malformed payrollId values", () => {
      const empty = validateSettlementRetryGuidanceInput({ payrollId: "   " });
      expect(empty.isValid).toBe(false);
      expect(empty.errors.some((e) => e.code === "PAYROLL_ID_MISSING")).toBe(
        true,
      );

      const badChars = validateSettlementRetryGuidanceInput({
        payrollId: "run with spaces!!",
      });
      expect(badChars.isValid).toBe(false);
      expect(badChars.errors.some((e) => e.code === "PAYROLL_ID_INVALID")).toBe(
        true,
      );
    });

    it("rejects invalid attempt numbers (0, negative, float, NaN, Infinity)", () => {
      const invalidAttempts = [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY];

      for (const attempt of invalidAttempts) {
        const result = validateSettlementRetryGuidanceInput({
          payrollId: "run_attempt_check",
          attempt,
        });
        expect(result.isValid).toBe(false);
        expect(result.errors.some((e) => e.code === "ATTEMPT_INVALID")).toBe(
          true,
        );
      }
    });

    it("enforces maxAttempts range boundaries (1..MAX_SETTLEMENT_RETRY_ATTEMPTS_LIMIT)", () => {
      const minValid = validateSettlementRetryGuidanceInput({
        payrollId: "run_bound_min",
        maxAttempts: 1,
        attempt: 1,
      });
      expect(minValid.isValid).toBe(true);

      const maxValid = validateSettlementRetryGuidanceInput({
        payrollId: "run_bound_max",
        maxAttempts: MAX_SETTLEMENT_RETRY_ATTEMPTS_LIMIT,
        attempt: 1,
      });
      expect(maxValid.isValid).toBe(true);

      const zeroMax = validateSettlementRetryGuidanceInput({
        payrollId: "run_bound_zero",
        maxAttempts: 0,
      });
      expect(zeroMax.isValid).toBe(false);
      expect(
        zeroMax.errors.some((e) => e.code === "MAX_ATTEMPTS_OUT_OF_RANGE"),
      ).toBe(true);

      const tooHighMax = validateSettlementRetryGuidanceInput({
        payrollId: "run_bound_high",
        maxAttempts: MAX_SETTLEMENT_RETRY_ATTEMPTS_LIMIT + 1,
      });
      expect(tooHighMax.isValid).toBe(false);
      expect(
        tooHighMax.errors.some((e) => e.code === "MAX_ATTEMPTS_OUT_OF_RANGE"),
      ).toBe(true);

      const floatMax = validateSettlementRetryGuidanceInput({
        payrollId: "run_bound_float",
        maxAttempts: 2.5,
      });
      expect(floatMax.isValid).toBe(false);
      expect(
        floatMax.errors.some((e) => e.code === "MAX_ATTEMPTS_INVALID"),
      ).toBe(true);
    });

    it("emits a warning when attempt exceeds maxAttempts", () => {
      const result = validateSettlementRetryGuidanceInput({
        payrollId: "run_over_max",
        attempt: 4,
        maxAttempts: 3,
      });

      expect(result.isValid).toBe(true);
      expect(
        result.warnings.some((w) => w.code === "ATTEMPT_EXCEEDS_MAX"),
      ).toBe(true);
    });

    it("validates receiptId and transactionHash formats", () => {
      const badReceipt = validateSettlementRetryGuidanceInput({
        payrollId: "run_bad_rcpt",
        receiptId: "not_a_receipt",
      });
      expect(
        badReceipt.warnings.some((w) => w.code === "RECEIPT_ID_INVALID"),
      ).toBe(true);

      const emptyReceipt = validateSettlementRetryGuidanceInput({
        payrollId: "run_empty_rcpt",
        receiptId: "   ",
      });
      expect(emptyReceipt.isValid).toBe(false);
      expect(
        emptyReceipt.errors.some((e) => e.code === "RECEIPT_ID_INVALID"),
      ).toBe(true);

      const badTx = validateSettlementRetryGuidanceInput({
        payrollId: "run_bad_tx",
        transactionHash: "0x1234",
      });
      expect(badTx.isValid).toBe(false);
      expect(
        badTx.errors.some((e) => e.code === "TRANSACTION_HASH_INVALID"),
      ).toBe(true);
    });

    it("rejects unrecognized status and reconciliationStatus values", () => {
      const result = validateSettlementRetryGuidanceInput({
        payrollId: "run_bad_status",
        status: "unknown_state",
        reconciliationStatus: "corrupted",
      });

      expect(result.isValid).toBe(false);
      expect(result.errors.some((e) => e.code === "STATUS_UNRECOGNIZED")).toBe(
        true,
      );
      expect(
        result.errors.some(
          (e) => e.code === "RECONCILIATION_STATUS_UNRECOGNIZED",
        ),
      ).toBe(true);
    });

    it("validates cooldownSeconds and lastAttemptAt timing boundaries", () => {
      const now = 1_750_000_000_000;
      const negCooldown = validateSettlementRetryGuidanceInput({
        payrollId: "run_timing_1",
        cooldownSeconds: -10,
      });
      expect(negCooldown.isValid).toBe(false);
      expect(
        negCooldown.errors.some((e) => e.code === "COOLDOWN_INVALID"),
      ).toBe(true);

      const badTimestamp = validateSettlementRetryGuidanceInput({
        payrollId: "run_timing_2",
        lastAttemptAt: 0,
        now,
      });
      expect(badTimestamp.isValid).toBe(false);
      expect(
        badTimestamp.errors.some((e) => e.code === "TIMESTAMP_INVALID"),
      ).toBe(true);

      const futureTimestamp = validateSettlementRetryGuidanceInput({
        payrollId: "run_timing_3",
        lastAttemptAt: now + 60_000,
        now,
      });
      expect(futureTimestamp.isValid).toBe(true);
      expect(
        futureTimestamp.warnings.some((w) => w.code === "TIMESTAMP_INVALID"),
      ).toBe(true);
    });

    it("warns on conflicting settled flag and failed/cancelled status", () => {
      const result = validateSettlementRetryGuidanceInput({
        payrollId: "run_conflict",
        isSettled: true,
        status: "failed",
      });

      expect(result.isValid).toBe(true);
      expect(
        result.warnings.some((w) => w.code === "CONFLICTING_SETTLEMENT_STATE"),
      ).toBe(true);
    });

    it("warns when pauseReason exceeds max length", () => {
      const result = validateSettlementRetryGuidanceInput({
        payrollId: "run_long_pause",
        pauseReason: "a".repeat(MAX_PAUSE_REASON_LENGTH + 1),
      });

      expect(result.isValid).toBe(true);
      expect(
        result.warnings.some((w) => w.code === "PAUSE_REASON_TOO_LONG"),
      ).toBe(true);
    });
  });

  describe("validateSettlementRetryGuidanceOutput — invariant & safety checks", () => {
    it("accepts valid guidance produced by evaluatePayoutBatchRetryGuidance", () => {
      const scenarios: SettlementRetryGuidanceInput[] = [
        { payrollId: "run_ok", attempt: 1 },
        { payrollId: "run_paused", isMutationDisabled: true },
        { payrollId: "run_settled", isSettled: true },
        { payrollId: "run_token", isPayoutTokenPaused: true },
        { payrollId: "run_inactive", hasInactiveCompany: true },
        { payrollId: "run_cancelled", status: "cancelled" },
        { payrollId: "run_exhausted", attempt: 4, maxAttempts: 3 },
        {
          payrollId: "run_reconcile",
          reconciliationStatus: "failed",
          discrepancies: ["Root hash drift"],
        },
      ];

      for (const scenario of scenarios) {
        const guidance = evaluatePayoutBatchRetryGuidance(scenario);
        const validation = validateSettlementRetryGuidanceOutput(guidance);
        expect(validation.isValid).toBe(true);
        expect(validation.errors).toHaveLength(0);
      }
    });

    it("detects missing guidance payload", () => {
      const result = validateSettlementRetryGuidanceOutput(null);
      expect(result.isValid).toBe(false);
      expect(result.errors[0]?.code).toBe("GUIDANCE_MISSING");
    });

    it("detects inconsistent outcome and canRetry flag", () => {
      const valid = evaluatePayoutBatchRetryGuidance({
        payrollId: "run_inconsistent",
        isMutationDisabled: true,
      });
      const corrupted: PayoutBatchRetryGuidance = {
        ...valid,
        canRetry: true,
      };

      const validation = validateSettlementRetryGuidanceOutput(corrupted);
      expect(validation.isValid).toBe(false);
      expect(
        validation.errors.some((e) => e.code === "RETRY_FLAG_INCONSISTENT"),
      ).toBe(true);
    });

    it("detects ALREADY_SETTLED invariant violation", () => {
      const valid = evaluatePayoutBatchRetryGuidance({
        payrollId: "run_settled_inv",
        isSettled: true,
      });
      const corrupted: PayoutBatchRetryGuidance = {
        ...valid,
        remainingAttempts: 2,
      };

      const validation = validateSettlementRetryGuidanceOutput(corrupted);
      expect(validation.isValid).toBe(false);
      expect(
        validation.errors.some(
          (e) => e.code === "SETTLED_RETRY_INVARIANT_VIOLATION",
        ),
      ).toBe(true);
    });

    it("detects unsafe external or javascript: remediation links", () => {
      const valid = evaluatePayoutBatchRetryGuidance({
        payrollId: "run_bad_href",
        isMutationDisabled: true,
      });

      const jsLink = validateSettlementRetryGuidanceOutput({
        ...valid,
        remediationHref: "javascript:alert(1)",
      });
      expect(jsLink.isValid).toBe(false);
      expect(
        jsLink.errors.some((e) => e.code === "REMEDIATION_HREF_UNSAFE"),
      ).toBe(true);

      const protocolRelative = validateSettlementRetryGuidanceOutput({
        ...valid,
        remediationHref: "//evil.example/admin",
      });
      expect(protocolRelative.isValid).toBe(false);
      expect(
        protocolRelative.errors.some(
          (e) => e.code === "REMEDIATION_HREF_UNSAFE",
        ),
      ).toBe(true);
    });

    it("detects sensitive data leaked into guidance text", () => {
      const valid = evaluatePayoutBatchRetryGuidance({
        payrollId: "run_leak_check",
        attempt: 1,
      });

      const leaked = validateSettlementRetryGuidanceOutput({
        ...valid,
        message: "Failed payout of $12,500 for alice@example.com",
      });
      expect(leaked.isValid).toBe(false);
      expect(
        leaked.errors.some((e) => e.code === "GUIDANCE_SENSITIVE_DATA_LEAK"),
      ).toBe(true);
    });
  });

  describe("evaluateValidatedSettlementRetryGuidance — end-to-end coverage (#1058)", () => {
    it("evaluates and validates a permitted retry within default policy", () => {
      const { inputValidation, outputValidation, guidance } =
        evaluateValidatedSettlementRetryGuidance({
          payrollId: "run_e2e_001",
          attempt: 1,
        });

      expect(inputValidation.isValid).toBe(true);
      expect(outputValidation.isValid).toBe(true);
      expect(guidance.outcome).toBe("allowed");
      expect(guidance.reason).toBe("RETRY_WITHIN_POLICY");
      expect(guidance.canRetry).toBe(true);
      expect(guidance.maxAttempts).toBe(DEFAULT_PAYOUT_BATCH_MAX_RETRIES);
      expect(guidance.remainingAttempts).toBe(2);
    });

    it("enforces blocker precedence: contract pause > already settled > token paused > inactive company > cancelled", () => {
      const pausedAndSettled = evaluateValidatedSettlementRetryGuidance({
        payrollId: "run_prec_1",
        isMutationDisabled: true,
        isSettled: true,
        isPayoutTokenPaused: true,
        hasInactiveCompany: true,
      });
      expect(pausedAndSettled.guidance.reason).toBe("CONTRACT_PAUSED");
      expect(pausedAndSettled.guidance.canRetry).toBe(false);

      const settledAndTokenPaused = evaluateValidatedSettlementRetryGuidance({
        payrollId: "run_prec_2",
        isSettled: true,
        isPayoutTokenPaused: true,
        hasInactiveCompany: true,
      });
      expect(settledAndTokenPaused.guidance.reason).toBe("ALREADY_SETTLED");
      expect(settledAndTokenPaused.guidance.remainingAttempts).toBe(0);

      const tokenPausedAndInactive = evaluateValidatedSettlementRetryGuidance({
        payrollId: "run_prec_3",
        isPayoutTokenPaused: true,
        hasInactiveCompany: true,
      });
      expect(tokenPausedAndInactive.guidance.reason).toBe("PAYOUT_TOKEN_PAUSED");

      const inactiveAndCancelled = evaluateValidatedSettlementRetryGuidance({
        payrollId: "run_prec_4",
        hasInactiveCompany: true,
        status: "cancelled",
      });
      expect(inactiveAndCancelled.guidance.reason).toBe("COMPANY_INACTIVE");
    });

    it("covers all cancellation/failure reason codes safely", () => {
      const reasonMap: Array<{
        cancellationReason: string;
        expectedReason: PayoutBatchRetryGuidance["reason"];
        expectedHref: string;
      }> = [
        {
          cancellationReason: "manual_request",
          expectedReason: "RUN_CANCELLED",
          expectedHref: "/payroll/create",
        },
        {
          cancellationReason: "treasury_insufficient",
          expectedReason: "TREASURY_INSUFFICIENT",
          expectedHref: "/treasury",
        },
        {
          cancellationReason: "approval_rejected",
          expectedReason: "APPROVAL_REJECTED",
          expectedHref: "/payroll/approvals",
        },
        {
          cancellationReason: "compliance_hold",
          expectedReason: "COMPLIANCE_HOLD",
          expectedHref: "/compliance",
        },
        {
          cancellationReason: "expired_proof",
          expectedReason: "EXPIRED_PROOF",
          expectedHref: "/payroll/execute",
        },
        {
          cancellationReason: "duplicate_batch",
          expectedReason: "DUPLICATE_BATCH",
          expectedHref: "/history",
        },
      ];

      for (const item of reasonMap) {
        const { outputValidation, guidance } =
          evaluateValidatedSettlementRetryGuidance({
            payrollId: `run_${item.cancellationReason}`,
            cancellationReason: item.cancellationReason,
          });

        expect(outputValidation.isValid).toBe(true);
        expect(guidance.outcome).toBe("blocked");
        expect(guidance.reason).toBe(item.expectedReason);
        expect(guidance.canRetry).toBe(false);
        expect(guidance.remediationHref).toBe(item.expectedHref);
      }
    });

    it("scrubs sensitive data from pauseReason and payrollId so guidance output stays privacy-safe", () => {
      const sensitiveWallet =
        "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
      const { inputValidation, outputValidation, guidance } =
        evaluateValidatedSettlementRetryGuidance({
          payrollId: "alice@company.com",
          isMutationDisabled: true,
          pauseReason: `Hold $5000 payout to ${sensitiveWallet}`,
        });

      expect(inputValidation.isValid).toBe(false);
      expect(
        inputValidation.errors.some(
          (e) => e.code === "PAYROLL_ID_SENSITIVE_DATA",
        ),
      ).toBe(true);
      expect(
        inputValidation.errors.some(
          (e) => e.code === "PAUSE_REASON_SENSITIVE_DATA",
        ),
      ).toBe(true);

      // Output itself must remain clean and pass privacy validation
      expect(outputValidation.isValid).toBe(true);
      const serialized = JSON.stringify(guidance);
      expect(serialized).not.toContain("alice@company.com");
      expect(serialized).not.toContain("$5000");
      expect(serialized).not.toContain(sensitiveWallet);
      expect(containsSensitiveSettlementData(serialized)).toBe(false);
    });
  });
});
