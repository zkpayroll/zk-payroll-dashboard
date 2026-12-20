import { describe, it, expect, vi } from "vitest";
import {
  buildAdjustmentPreviewResult,
  describeAdjustmentPreviewSummary,
  MAX_PREVIEW_IDENTIFIER_LENGTH,
  type AdjustmentPreviewFindingCode,
} from "@/lib/payroll/adjustmentPreviewResult";
import { MOCK_AMENDMENTS, type SalaryCommitmentAmendment } from "@/lib/sdk/amendments";

const base = (overrides: Partial<SalaryCommitmentAmendment> = {}): SalaryCommitmentAmendment => ({
  ...MOCK_AMENDMENTS[0],
  ...overrides,
});

const codes = (amendment: SalaryCommitmentAmendment, extra = {}) =>
  buildAdjustmentPreviewResult({ amendment, ...extra }).findings.map((f) => f.code);

describe("buildAdjustmentPreviewResult", () => {
  describe("success", () => {
    it("reports a clean pending amendment as ready and submittable", () => {
      const result = buildAdjustmentPreviewResult({ amendment: base() });
      expect(result.status).toBe("ready");
      expect(result.canSubmit).toBe(true);
      expect(result.findings).toEqual([]);
      expect(result.counts).toEqual({ errors: 0, warnings: 0, info: 0 });
      expect(result.summary).toBe("Ready to submit. No issues found.");
      expect(result.versionTransition).toEqual({ from: 2, to: 3 });
      expect(result.employeeReference).toBe("Employee #1");
      expect(result.assetCode).toBe("USDC");
      expect(result.escalation).toBeNull();
    });

    it("shortens commitment hashes instead of echoing them", () => {
      const result = buildAdjustmentPreviewResult({ amendment: base() });
      expect(result.commitments.previous).toContain("…");
      expect(result.commitments.previous.length).toBeLessThan(base().previousCommitment.length);
      expect(result.commitments.next).not.toBe(base().nextCommitment);
    });

    it("is deterministic for the same input", () => {
      expect(buildAdjustmentPreviewResult({ amendment: base() })).toEqual(
        buildAdjustmentPreviewResult({ amendment: base() }),
      );
    });

    it("does not mutate the amendment", () => {
      const amendment = base();
      const snapshot = JSON.stringify(amendment);
      buildAdjustmentPreviewResult({ amendment });
      expect(JSON.stringify(amendment)).toBe(snapshot);
    });
  });

  describe("blocking findings", () => {
    it.each<[string, Partial<SalaryCommitmentAmendment>, AdjustmentPreviewFindingCode]>([
      ["a stale amendment", { isStale: true }, "STALE_COMMITMENT"],
      ["a policy violation", { isPolicyValid: false }, "POLICY_VIOLATION"],
      ["a no-op commitment", { nextCommitment: base().previousCommitment }, "NO_OP_COMMITMENT"],
      ["a missing next commitment", { nextCommitment: "" }, "MISSING_COMMITMENT"],
      ["a missing previous commitment", { previousCommitment: "   " }, "MISSING_COMMITMENT"],
      ["a version gap", { commitmentVersion: 5 }, "VERSION_NOT_SEQUENTIAL"],
      ["a version that goes backwards", { commitmentVersion: 1 }, "VERSION_NOT_SEQUENTIAL"],
      ["a fractional version", { commitmentVersion: 2.5 }, "VERSION_NOT_SEQUENTIAL"],
      ["an unchanged version", { commitmentVersion: 2 }, "VERSION_NOT_SEQUENTIAL"],
      ["a non-pending status", { approvalStatus: "approved" }, "STATUS_NOT_PENDING"],
      ["a failed status", { approvalStatus: "failed" }, "STATUS_NOT_PENDING"],
      ["a missing employee reference", { employeeReference: "" }, "MISSING_EMPLOYEE_REFERENCE"],
      ["a missing period", { period: " " }, "MISSING_PERIOD"],
    ])("blocks %s", (_name, overrides, code) => {
      const result = buildAdjustmentPreviewResult({ amendment: base(overrides) });
      expect(result.findings.map((f) => f.code)).toContain(code);
      expect(result.status).toBe("blocked");
      expect(result.canSubmit).toBe(false);
      expect(result.counts.errors).toBeGreaterThan(0);
      expect(result.summary.startsWith("Blocked:")).toBe(true);
    });

    it("reports stale in preference to a policy violation, like the amendment plan does", () => {
      const result = codes(base({ isStale: true, isPolicyValid: false }));
      expect(result).toContain("STALE_COMMITMENT");
      expect(result).not.toContain("POLICY_VIOLATION");
    });

    it("blocks an employee who is not on the run roster", () => {
      const originalRun = { id: "run-1", employeeIds: ["emp_999"] };
      expect(codes(base(), { originalRun })).toContain("EMPLOYEE_NOT_IN_RUN");
    });

    it("accepts an employee who is on the roster", () => {
      const originalRun = { id: "run-1", employeeIds: ["emp_001", "emp_002"] };
      expect(codes(base(), { originalRun })).not.toContain("EMPLOYEE_NOT_IN_RUN");
    });

    it("skips the roster check for an empty or missing roster", () => {
      expect(codes(base(), { originalRun: { id: "run-1", employeeIds: [] } })).not.toContain("EMPLOYEE_NOT_IN_RUN");
      expect(codes(base(), { originalRun: null })).not.toContain("EMPLOYEE_NOT_IN_RUN");
    });

    it("lists every problem at once, errors first", () => {
      const result = buildAdjustmentPreviewResult({
        amendment: base({ isStale: true, nextCommitment: base().previousCommitment, reason: "" }),
      });
      expect(result.findings.map((f) => f.code)).toEqual(["NO_OP_COMMITMENT", "STALE_COMMITMENT", "MISSING_RATIONALE"]);
      expect(result.counts).toEqual({ errors: 2, warnings: 0, info: 1 });
    });
  });

  describe("warnings and escalation", () => {
    const policy = { executionGracePeriodHours: 24 };

    it("does not flag an adjustment inside the grace period", () => {
      const result = buildAdjustmentPreviewResult({
        amendment: base(),
        periodClosedAt: "2025-03-01T00:00:00Z",
        requestedAt: "2025-03-01T23:00:00Z",
        latePolicy: policy,
      });
      expect(result.status).toBe("ready");
      expect(result.escalation).toEqual({ tier: "none", label: "Standard Review", hoursLate: 0 });
    });

    it("treats exactly the grace period as on time", () => {
      const result = buildAdjustmentPreviewResult({
        amendment: base(),
        periodClosedAt: "2025-03-01T00:00:00Z",
        requestedAt: "2025-03-02T00:00:00Z",
        latePolicy: policy,
      });
      expect(result.findings).toEqual([]);
      expect(result.escalation?.tier).toBe("none");
    });

    it("needs attention, but can still submit, one hour past the grace period", () => {
      const result = buildAdjustmentPreviewResult({
        amendment: base(),
        periodClosedAt: "2025-03-01T00:00:00Z",
        requestedAt: "2025-03-02T01:00:00Z",
        latePolicy: policy,
      });
      expect(result.status).toBe("needs_attention");
      expect(result.canSubmit).toBe(true);
      expect(result.findings.map((f) => f.code)).toEqual(["LATE_ADJUSTMENT"]);
      expect(result.escalation).toEqual({ tier: "senior_review", label: "Senior Review Required", hoursLate: 1 });
      expect(result.summary).toBe("Can be submitted, with 1 warning to review first.");
    });

    it("escalates to executive review well past the grace period", () => {
      const result = buildAdjustmentPreviewResult({
        amendment: base(),
        periodClosedAt: "2025-03-01T00:00:00Z",
        requestedAt: "2025-03-20T00:00:00Z",
        latePolicy: policy,
      });
      expect(result.escalation?.tier).toBe("executive_review");
      expect(result.status).toBe("needs_attention");
    });

    it("keeps a late adjustment blocked when it also has an error", () => {
      const result = buildAdjustmentPreviewResult({
        amendment: base({ isStale: true }),
        periodClosedAt: "2025-03-01T00:00:00Z",
        requestedAt: "2025-03-20T00:00:00Z",
        latePolicy: policy,
      });
      expect(result.status).toBe("blocked");
      expect(result.canSubmit).toBe(false);
    });

    it("skips the lateness check and warns when a timestamp is unreadable", () => {
      const result = buildAdjustmentPreviewResult({
        amendment: base(),
        periodClosedAt: "not-a-date",
        requestedAt: "2025-03-20T00:00:00Z",
        latePolicy: policy,
      });
      expect(result.findings.map((f) => f.code)).toEqual(["INVALID_TIMESTAMPS"]);
      expect(result.escalation).toBeNull();
      expect(result.status).toBe("needs_attention");
    });

    it("does not run the lateness check without a policy or without both timestamps", () => {
      const only = { periodClosedAt: "2025-03-01T00:00:00Z", requestedAt: "2025-04-01T00:00:00Z" };
      expect(buildAdjustmentPreviewResult({ amendment: base(), ...only }).escalation).toBeNull();
      expect(
        buildAdjustmentPreviewResult({ amendment: base(), latePolicy: policy, requestedAt: only.requestedAt })
          .escalation,
      ).toBeNull();
    });

    it("keeps a missing rationale informational, not blocking", () => {
      const result = buildAdjustmentPreviewResult({ amendment: base({ reason: undefined }) });
      expect(result.findings.map((f) => f.code)).toEqual(["MISSING_RATIONALE"]);
      expect(result.findings[0].severity).toBe("info");
      expect(result.status).toBe("ready");
      expect(result.canSubmit).toBe(true);
    });
  });

  describe("invalid input is handled safely", () => {
    it.each([null, undefined, "text", 42])("returns a blocked result for %j without throwing", (value) => {
      const result = buildAdjustmentPreviewResult({ amendment: value as unknown as SalaryCommitmentAmendment });
      expect(result.status).toBe("blocked");
      expect(result.findings.map((f) => f.code)).toEqual(["INVALID_INPUT"]);
    });

    it("tolerates a missing input object", () => {
      const result = buildAdjustmentPreviewResult(undefined as never);
      expect(result.status).toBe("blocked");
    });

    it("tolerates wrong-typed fields without throwing", () => {
      const broken = {
        id: 7,
        employeeId: {},
        employeeReference: 12,
        period: null,
        previousCommitment: 1,
        nextCommitment: [],
        previousVersion: "2",
        commitmentVersion: NaN,
        asset: null,
        approvalStatus: 5,
      } as unknown as SalaryCommitmentAmendment;
      const result = buildAdjustmentPreviewResult({ amendment: broken });
      expect(result.status).toBe("blocked");
      expect(result.versionTransition).toEqual({ from: 0, to: 0 });
      expect(result.assetCode).toBe("—");
    });

    it("rejects unsafe integers and negative versions as a version problem", () => {
      expect(codes(base({ previousVersion: -1, commitmentVersion: 0 }))).toContain("VERSION_NOT_SEQUENTIAL");
      expect(
        codes(base({ previousVersion: Number.MAX_SAFE_INTEGER, commitmentVersion: Number.MAX_SAFE_INTEGER + 1 })),
      ).toContain("VERSION_NOT_SEQUENTIAL");
    });

    it("caps very long identifiers", () => {
      const long = "x".repeat(500);
      const result = buildAdjustmentPreviewResult({
        amendment: base({ id: long, employeeReference: long, period: long, asset: { code: long } }),
      });
      for (const value of [result.amendmentId, result.employeeReference, result.period, result.assetCode]) {
        expect(value.length).toBeLessThanOrEqual(MAX_PREVIEW_IDENTIFIER_LENGTH);
      }
    });
  });

  describe("privacy", () => {
    const SALARY = "salary 98765.43 USDC";

    it("never copies operator free text into the result", () => {
      const result = buildAdjustmentPreviewResult({
        amendment: base({
          reason: SALARY,
          isStale: true,
          staleReason: SALARY,
          isPolicyValid: false,
          policyInvalidReason: SALARY,
        }),
      });
      const serialized = JSON.stringify(result);
      expect(serialized).not.toContain("98765");
      expect(serialized).not.toContain("salary 9");
    });

    it("never includes full commitment hashes, the requester, or the issuer", () => {
      const amendment = base();
      const serialized = JSON.stringify(buildAdjustmentPreviewResult({ amendment }));
      expect(serialized).not.toContain(amendment.previousCommitment);
      expect(serialized).not.toContain(amendment.nextCommitment);
      expect(serialized).not.toContain(amendment.requestedBy);
      expect(serialized).not.toContain(amendment.asset.issuer as string);
      expect(serialized).not.toContain(amendment.employeeId);
    });

    it.each([
      ["a full hash", "ab".repeat(32)],
      ["a secret seed", "S" + "A".repeat(55)],
      ["an amount", "98765.43 USDC"],
    ])("drops %s used as an identifier instead of echoing it", (_name, leak) => {
      const result = buildAdjustmentPreviewResult({
        amendment: base({ id: leak, employeeReference: leak, period: leak, asset: { code: leak } }),
      });
      const serialized = JSON.stringify(result);
      expect(serialized).not.toContain(leak);
      expect(result.amendmentId).toBe("unknown");
      expect(result.assetCode).toBe("—");
      // A dropped reference or period is reported as missing rather than silently shown.
      expect(result.findings.map((f) => f.code)).toEqual(
        expect.arrayContaining(["MISSING_EMPLOYEE_REFERENCE", "MISSING_PERIOD"]),
      );
      expect(result.status).toBe("blocked");
    });

    it("does not log while building a preview", () => {
      const spies = (["log", "info", "warn", "error", "debug"] as const).map((m) => vi.spyOn(console, m));
      buildAdjustmentPreviewResult({ amendment: base({ isStale: true }) });
      buildAdjustmentPreviewResult({ amendment: null });
      for (const spy of spies) {
        expect(spy).not.toHaveBeenCalled();
        spy.mockRestore();
      }
    });
  });

  describe("every mock QA amendment", () => {
    it.each(MOCK_AMENDMENTS.map((a) => [a.id, a] as const))("produces a coherent preview for %s", (_id, amendment) => {
      const result = buildAdjustmentPreviewResult({ amendment });
      expect(result.canSubmit).toBe(result.status !== "blocked");
      expect(result.counts.errors + result.counts.warnings + result.counts.info).toBe(result.findings.length);
    });

    it("only the clean pending amendment is ready", () => {
      const ready = MOCK_AMENDMENTS.filter(
        (a) => buildAdjustmentPreviewResult({ amendment: a }).status === "ready",
      ).map((a) => a.id);
      expect(ready).toEqual(["amd_valid_001"]);
    });
  });
});

describe("describeAdjustmentPreviewSummary", () => {
  it("uses singular and plural wording", () => {
    expect(describeAdjustmentPreviewSummary("blocked", { errors: 1, warnings: 0, info: 0 })).toBe(
      "Blocked: 1 issue must be fixed before this adjustment can be submitted.",
    );
    expect(describeAdjustmentPreviewSummary("blocked", { errors: 3, warnings: 0, info: 0 })).toContain("3 issues");
    expect(describeAdjustmentPreviewSummary("needs_attention", { errors: 0, warnings: 2, info: 0 })).toContain(
      "2 warnings",
    );
  });
});
