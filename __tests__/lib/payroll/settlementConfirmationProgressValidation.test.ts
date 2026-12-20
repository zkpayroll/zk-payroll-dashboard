import { describe, expect, it } from "vitest";
import {
  evaluateValidatedSettlementConfirmationProgress,
  validateSettlementConfirmationProgressInput,
  validateSettlementConfirmationProgressOutput,
} from "@/lib/payroll/settlementConfirmationProgressValidation";

const NOW = 1_750_000_000_000;

describe("settlementConfirmationProgressValidation (#1139)", () => {
  it("accepts a valid progressive settlement confirmation input", () => {
    const result = validateSettlementConfirmationProgressInput({
      batchId: "batch_2026_01",
      currentStage: "confirmed_on_chain",
      status: "settled",
      submittedAt: NOW - 60_000,
      confirmedAt: NOW - 20_000,
      reconciliationStatus: "pending",
      paymentCount: 10,
      confirmedPaymentCount: 10,
      now: NOW,
    });

    expect(result.isValid).toBe(true);
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([]);
  });

  it("rejects missing, malformed, and sensitive batch IDs", () => {
    expect(validateSettlementConfirmationProgressInput(null).errors[0]?.code).toBe(
      "INPUT_MISSING",
    );
    expect(
      validateSettlementConfirmationProgressInput({ batchId: "   ", now: NOW }).errors[0]
        ?.code,
    ).toBe("BATCH_ID_MISSING");
    expect(
      validateSettlementConfirmationProgressInput({
        batchId: "bad batch id!",
        now: NOW,
      }).errors[0]?.code,
    ).toBe("BATCH_ID_INVALID");
    expect(
      validateSettlementConfirmationProgressInput({
        batchId: "payroll@company.example",
        now: NOW,
      }).errors[0]?.code,
    ).toBe("BATCH_ID_SENSITIVE_DATA");
  });

  it("rejects unrecognized stages, statuses, and reconciliation statuses", () => {
    const result = validateSettlementConfirmationProgressInput({
      batchId: "batch_002",
      currentStage: "unknown_stage",
      status: "unknown_status",
      reconciliationStatus: "unknown_recon",
      now: NOW,
    });

    expect(result.isValid).toBe(false);
    expect(result.errors.map((e) => e.code)).toEqual([
      "STAGE_UNRECOGNIZED",
      "STATUS_UNRECOGNIZED",
      "RECONCILIATION_STATUS_UNRECOGNIZED",
    ]);
  });

  it("rejects invalid timestamp ordering and warns on future timestamps", () => {
    const result = validateSettlementConfirmationProgressInput({
      batchId: "batch_003",
      submittedAt: NOW + 10_000,
      confirmedAt: NOW - 5_000,
      now: NOW,
    });

    expect(result.isValid).toBe(false);
    expect(result.warnings.map((w) => w.code)).toContain("TIMESTAMP_IN_FUTURE");
    expect(result.errors.map((e) => e.code)).toContain("TIMESTAMP_ORDER_INVALID");
  });

  it("rejects invalid payment counts and conflicting terminal states", () => {
    const result = validateSettlementConfirmationProgressInput({
      batchId: "batch_004",
      currentStage: "reconciliation_complete",
      isCancelled: true,
      paymentCount: 5,
      confirmedPaymentCount: 8,
      now: NOW,
    });

    expect(result.isValid).toBe(false);
    expect(result.errors.map((e) => e.code)).toContain("CONFIRMED_COUNT_EXCEEDS_TOTAL");
    expect(result.errors.map((e) => e.code)).toContain("CONFLICTING_TERMINAL_STATE");
  });

  it("validates evaluated progress output invariants", () => {
    const combined = evaluateValidatedSettlementConfirmationProgress({
      batchId: "batch_005",
      currentStage: "in_flight",
      submittedAt: NOW - 15_000,
      now: NOW,
    });

    expect(combined.inputValidation.isValid).toBe(true);
    expect(combined.outputValidation.isValid).toBe(true);

    const invalidOutput = validateSettlementConfirmationProgressOutput({
      ...combined.progress,
      progressPercent: 150,
      summary: "",
    });
    expect(invalidOutput.isValid).toBe(false);
    expect(invalidOutput.errors.map((e) => e.code)).toEqual([
      "PROGRESS_PERCENT_OUT_OF_RANGE",
      "SUMMARY_EMPTY",
    ]);
  });
});
