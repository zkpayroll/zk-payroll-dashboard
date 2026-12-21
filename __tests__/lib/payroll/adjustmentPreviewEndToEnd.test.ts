import { describe, it, expect } from "vitest";
import { buildAdjustmentPreviewResult } from "@/lib/payroll/adjustmentPreviewResult";
import { validateAdjustmentPreviewResult } from "@/lib/payroll/adjustmentPreviewValidation";
import { MOCK_AMENDMENTS, type SalaryCommitmentAmendment } from "@/lib/sdk/amendments";

/**
 * Cross-module checks (#1070): whatever goes into the builder, the result must
 * pass the validator and must never carry anything sensitive.
 */

const SALARY_TEXT = "salary raised to 98765.43 USDC, key S" + "D".repeat(55);

// Small deterministic generator so failures reproduce.
function rng(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

const pick = <T,>(random: () => number, list: T[]): T => list[Math.floor(random() * list.length)];

function randomAmendment(random: () => number): SalaryCommitmentAmendment {
  const base = pick(random, MOCK_AMENDMENTS);
  const text = () => pick(random, ["", "  ", "Employee #9", "x".repeat(200), SALARY_TEXT, "0x" + "ab".repeat(32)]);
  const version = () => pick(random, [-1, 0, 1, 2, 3, 2.5, NaN, Infinity, Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER + 2]);
  return {
    ...base,
    id: text(),
    employeeReference: pick(random, [base.employeeReference, "", "Employee #3", "x".repeat(300)]),
    period: pick(random, [base.period, "", " "]),
    previousCommitment: pick(random, [base.previousCommitment, "", "same", "0x" + "ab".repeat(32)]),
    nextCommitment: pick(random, [base.nextCommitment, "", "same", "0x" + "cd".repeat(32)]),
    previousVersion: version(),
    commitmentVersion: version(),
    approvalStatus: pick(random, ["pending", "approved", "blocked", "failed", "rejected", "weird"]) as never,
    isStale: pick(random, [true, false, undefined]),
    isPolicyValid: pick(random, [true, false, undefined]),
    staleReason: SALARY_TEXT,
    policyInvalidReason: SALARY_TEXT,
    reason: pick(random, [undefined, "", SALARY_TEXT]),
    requestedBy: SALARY_TEXT,
    asset: pick(random, [base.asset, { code: "" }, { code: "x".repeat(100) }]),
  };
}

describe("adjustment preview, end to end", () => {
  it("always yields a valid, leak-free result for 500 hostile amendments", () => {
    const random = rng(1067);
    for (let i = 0; i < 500; i++) {
      const amendment = randomAmendment(random);
      const result = buildAdjustmentPreviewResult({
        amendment,
        originalRun: pick(random, [null, { id: "run", employeeIds: [] }, { id: "run", employeeIds: ["nobody"] }]),
        periodClosedAt: pick(random, [undefined, "2025-03-01T00:00:00Z", "garbage"]),
        requestedAt: pick(random, [undefined, "2025-03-05T00:00:00Z", "garbage"]),
        latePolicy: pick(random, [undefined, { executionGracePeriodHours: 24 }, { executionGracePeriodHours: -5 }]),
      });
      const validation = validateAdjustmentPreviewResult(result);
      expect(validation.errors).toEqual([]);
      const serialized = JSON.stringify(result);
      expect(serialized).not.toContain("98765");
      expect(serialized).not.toContain("S" + "D".repeat(55));
      // Full commitment hashes (long values) never appear; only their short digests do.
      for (const hash of [amendment.previousCommitment, amendment.nextCommitment]) {
        if (typeof hash === "string" && hash.length > 24) expect(serialized).not.toContain(hash);
      }
    }
  });

  it("round-trips through JSON without changing validity or content", () => {
    for (const amendment of MOCK_AMENDMENTS) {
      const result = buildAdjustmentPreviewResult({ amendment });
      const copy = JSON.parse(JSON.stringify(result));
      expect(copy).toEqual(result);
      expect(validateAdjustmentPreviewResult(copy).valid).toBe(true);
    }
  });

  it("agrees with validateAmendmentPlan about what is submittable", async () => {
    const { validateAmendmentPlan } = await import("@/lib/sdk/amendments");
    for (const amendment of MOCK_AMENDMENTS) {
      const preview = buildAdjustmentPreviewResult({ amendment });
      // The preview is never more permissive than the existing plan check.
      if (!validateAmendmentPlan(amendment).canApprove) {
        expect(preview.canSubmit).toBe(false);
      }
    }
  });

  it("is blocked for every non-pending status and ready for none of them", () => {
    for (const status of ["approved", "blocked", "failed", "rejected"] as const) {
      const preview = buildAdjustmentPreviewResult({ amendment: { ...MOCK_AMENDMENTS[0], approvalStatus: status } });
      expect(preview.status).toBe("blocked");
      expect(preview.findings.map((f) => f.code)).toContain("STATUS_NOT_PENDING");
    }
  });

  it("changes status at exactly the grace-period boundary", () => {
    const at = (hours: number) =>
      buildAdjustmentPreviewResult({
        amendment: MOCK_AMENDMENTS[0],
        periodClosedAt: "2025-03-01T00:00:00Z",
        requestedAt: new Date(Date.parse("2025-03-01T00:00:00Z") + hours * 3_600_000).toISOString(),
        latePolicy: { executionGracePeriodHours: 24 },
      }).status;
    expect(at(0)).toBe("ready");
    expect(at(24)).toBe("ready");
    expect(at(24.01)).toBe("needs_attention");
  });
});
