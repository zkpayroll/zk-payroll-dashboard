import { describe, expect, it } from "vitest";
import {
  canTransitionComplianceHold,
  describeComplianceHoldStatus,
  isPayrollExecutionBlockedByHold,
  sanitizeComplianceHoldMessage,
} from "@/lib/payroll/complianceHoldStatus";
import {
  validateComplianceHoldState,
  validateOperationUnderComplianceHold,
} from "@/lib/payroll/complianceHoldValidation";

describe("complianceHoldStatus & complianceHoldValidation (#1097, #1098)", () => {
  it("validates clear, active hold, and released states", () => {
    expect(
      validateComplianceHoldState({ runId: "run-1", status: "clear" }).isValid,
    ).toBe(true);

    expect(
      validateComplianceHoldState({
        runId: "run-2",
        status: "on_hold",
        reasonCode: "SANCTIONS_SCREENING",
        placedAt: "2026-06-01T10:00:00Z",
      }).isValid,
    ).toBe(true);

    expect(
      validateComplianceHoldState({
        runId: "run-3",
        status: "released",
        placedAt: "2026-06-01T10:00:00Z",
        releasedAt: "2026-06-02T10:00:00Z",
      }).isValid,
    ).toBe(true);
  });

  it("rejects invalid statuses, missing hold metadata, inverted timestamps, and sensitive fields", () => {
    const unknownStatus = validateComplianceHoldState({
      runId: "run-1",
      status: "unknown_status",
    });
    expect(unknownStatus.isValid).toBe(false);

    const missingMetadata = validateComplianceHoldState({
      runId: "run-1",
      status: "on_hold",
    });
    expect(missingMetadata.isValid).toBe(false);
    expect(missingMetadata.errors).toContain('Status "on_hold" requires placedAt timestamp');
    expect(missingMetadata.errors).toContain('Status "on_hold" requires reasonCode');

    const invertedTime = validateComplianceHoldState({
      runId: "run-1",
      status: "released",
      placedAt: "2026-06-05T10:00:00Z",
      releasedAt: "2026-06-01T10:00:00Z",
    });
    expect(invertedTime.isValid).toBe(false);
    expect(invertedTime.errors).toContain("releasedAt cannot precede placedAt");

    const leakedSensitive = validateComplianceHoldState({
      runId: "run-1",
      status: "clear",
      salary: 5000,
      proof: "0xdeadbeef",
    });
    expect(leakedSensitive.isValid).toBe(false);
    expect(leakedSensitive.errors.length).toBeGreaterThanOrEqual(2);
  });

  it("warns on long-running holds (>30 days) and gates execution/amendment operations", () => {
    const aged = validateComplianceHoldState(
      {
        runId: "run-aged",
        status: "escalated",
        reasonCode: "DUAL_APPROVAL_REQUIRED",
        placedAt: "2026-01-01T00:00:00Z",
      },
      new Date("2026-03-01T00:00:00Z"),
    );
    expect(aged.isValid).toBe(true);
    expect(aged.warnings.length).toBe(1);

    expect(isPayrollExecutionBlockedByHold("on_hold")).toBe(true);
    expect(isPayrollExecutionBlockedByHold("clear")).toBe(false);

    expect(validateOperationUnderComplianceHold("on_hold", "execute").allowed).toBe(false);
    expect(validateOperationUnderComplianceHold("on_hold", "amend").allowed).toBe(false);
    expect(validateOperationUnderComplianceHold("on_hold", "release").allowed).toBe(true);
    expect(validateOperationUnderComplianceHold("clear", "execute").allowed).toBe(true);
    expect(validateOperationUnderComplianceHold("clear", "release").allowed).toBe(false);
  });

  it("enforces allowed state transitions and scrubs sensitive tokens in messages", () => {
    expect(canTransitionComplianceHold("clear", "on_hold")).toBe(true);
    expect(canTransitionComplianceHold("clear", "clear")).toBe(false);
    expect(
      describeComplianceHoldStatus({
        runId: "run-1",
        status: "on_hold",
        reasonCode: "THRESHOLD_REVIEW",
      }),
    ).toBe("On compliance hold (THRESHOLD_REVIEW)");

    const scrubbed = sanitizeComplianceHoldMessage(
      "Hold for employeeName=Alice salary=12000 alice@example.com",
    );
    expect(scrubbed).not.toContain("Alice");
    expect(scrubbed).not.toContain("12000");
    expect(scrubbed).not.toContain("alice@example.com");
  });
});
