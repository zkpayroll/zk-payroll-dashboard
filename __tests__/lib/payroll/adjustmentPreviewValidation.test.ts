import { describe, it, expect, vi } from "vitest";
import {
  validateAdjustmentPreviewResult,
  isValidAdjustmentPreviewResult,
} from "@/lib/payroll/adjustmentPreviewValidation";
import {
  buildAdjustmentPreviewResult,
  MAX_PREVIEW_FINDINGS,
  MAX_PREVIEW_IDENTIFIER_LENGTH,
  type AdjustmentPreviewResult,
} from "@/lib/payroll/adjustmentPreviewResult";
import { MOCK_AMENDMENTS } from "@/lib/sdk/amendments";

const valid = (): AdjustmentPreviewResult => buildAdjustmentPreviewResult({ amendment: MOCK_AMENDMENTS[0] });
const blocked = (): AdjustmentPreviewResult =>
  buildAdjustmentPreviewResult({ amendment: { ...MOCK_AMENDMENTS[0], isStale: true } });
const late = (): AdjustmentPreviewResult =>
  buildAdjustmentPreviewResult({
    amendment: MOCK_AMENDMENTS[0],
    periodClosedAt: "2025-03-01T00:00:00Z",
    requestedAt: "2025-03-20T00:00:00Z",
    latePolicy: { executionGracePeriodHours: 24 },
  });

const mutate = (result: AdjustmentPreviewResult, change: (draft: any) => void) => {
  const draft = JSON.parse(JSON.stringify(result));
  change(draft);
  return draft;
};

describe("validateAdjustmentPreviewResult", () => {
  describe("accepts what the builder produces", () => {
    it.each([
      ["a ready preview", valid()],
      ["a blocked preview", blocked()],
      ["an escalated preview", late()],
      ["an invalid-input preview", buildAdjustmentPreviewResult({ amendment: null })],
      ...MOCK_AMENDMENTS.map((a) => [`mock ${a.id}`, buildAdjustmentPreviewResult({ amendment: a })] as const),
    ])("%s", (_name, result) => {
      expect(validateAdjustmentPreviewResult(result)).toEqual({ valid: true, errors: [] });
      expect(isValidAdjustmentPreviewResult(result)).toBe(true);
    });

    it("survives a JSON round trip", () => {
      expect(validateAdjustmentPreviewResult(JSON.parse(JSON.stringify(late()))).valid).toBe(true);
    });
  });

  describe("rejects non-objects and missing structure", () => {
    it.each([null, undefined, "text", 5, true, [], () => 1])("rejects %s", (value) => {
      const result = validateAdjustmentPreviewResult(value);
      expect(result.valid).toBe(false);
      expect(result.errors).toEqual(["Preview result must be an object."]);
    });

    it("rejects an empty object with an error per missing field", () => {
      const result = validateAdjustmentPreviewResult({});
      expect(result.valid).toBe(false);
      expect(result.errors.length).toBeGreaterThanOrEqual(8);
    });

    it.each(["amendmentId", "employeeReference", "period", "assetCode", "summary"])(
      "rejects a missing or blank %s",
      (field) => {
        expect(validateAdjustmentPreviewResult(mutate(valid(), (d) => delete d[field])).valid).toBe(false);
        expect(validateAdjustmentPreviewResult(mutate(valid(), (d) => (d[field] = "  "))).valid).toBe(false);
        expect(validateAdjustmentPreviewResult(mutate(valid(), (d) => (d[field] = 7))).valid).toBe(false);
      },
    );

    it("rejects missing nested objects", () => {
      for (const field of ["versionTransition", "commitments", "counts"]) {
        expect(validateAdjustmentPreviewResult(mutate(valid(), (d) => delete d[field])).valid).toBe(false);
      }
      expect(validateAdjustmentPreviewResult(mutate(valid(), (d) => delete d.escalation)).valid).toBe(false);
      expect(validateAdjustmentPreviewResult(mutate(valid(), (d) => (d.findings = "none"))).valid).toBe(false);
    });
  });

  describe("boundaries", () => {
    it("accepts an identifier of exactly the maximum length and rejects one more", () => {
      expect(
        validateAdjustmentPreviewResult(mutate(valid(), (d) => (d.employeeReference = "x".repeat(MAX_PREVIEW_IDENTIFIER_LENGTH))))
          .valid,
      ).toBe(true);
      expect(
        validateAdjustmentPreviewResult(mutate(valid(), (d) => (d.employeeReference = "x".repeat(MAX_PREVIEW_IDENTIFIER_LENGTH + 1))))
          .errors,
      ).toContain("employeeReference is too long.");
    });

    it("rejects more findings than the maximum", () => {
      const result = mutate(valid(), (d) => {
        d.findings = Array.from({ length: MAX_PREVIEW_FINDINGS + 1 }, () => ({
          code: "MISSING_RATIONALE",
          severity: "info",
          message: "m",
          action: "a",
        }));
      });
      expect(validateAdjustmentPreviewResult(result).errors).toContain("findings has too many entries.");
    });

    it.each([-1, 1.5, NaN, Infinity, "2", null])("rejects version %s", (version) => {
      expect(validateAdjustmentPreviewResult(mutate(valid(), (d) => (d.versionTransition.from = version))).valid).toBe(false);
    });

    it("accepts version zero", () => {
      expect(validateAdjustmentPreviewResult(buildAdjustmentPreviewResult({ amendment: null })).valid).toBe(true);
    });

    it.each([-1, NaN, Infinity, "3"])("rejects hoursLate %s", (hours) => {
      expect(validateAdjustmentPreviewResult(mutate(late(), (d) => (d.escalation.hoursLate = hours))).valid).toBe(false);
    });

    it("rejects a result nested beyond the depth limit", () => {
      const deep: any = {};
      let cursor = deep;
      for (let i = 0; i < 10; i++) cursor = cursor.next = {};
      const result = validateAdjustmentPreviewResult(mutate(valid(), (d) => (d.extra = deep)));
      expect(result.errors.some((e) => e.includes("nested too deeply"))).toBe(true);
    });
  });

  describe("consistency", () => {
    it("rejects an unknown status, severity, code or tier", () => {
      expect(validateAdjustmentPreviewResult(mutate(valid(), (d) => (d.status = "done"))).valid).toBe(false);
      expect(validateAdjustmentPreviewResult(mutate(blocked(), (d) => (d.findings[0].severity = "fatal"))).valid).toBe(false);
      expect(validateAdjustmentPreviewResult(mutate(blocked(), (d) => (d.findings[0].code = "MADE_UP"))).valid).toBe(false);
      expect(validateAdjustmentPreviewResult(mutate(late(), (d) => (d.escalation.tier = "board"))).valid).toBe(false);
    });

    it("rejects a blocked result that claims it can be submitted", () => {
      const result = validateAdjustmentPreviewResult(mutate(blocked(), (d) => (d.canSubmit = true)));
      expect(result.errors).toContain("canSubmit does not match status.");
    });

    it("rejects a ready result that cannot be submitted", () => {
      expect(validateAdjustmentPreviewResult(mutate(valid(), (d) => (d.canSubmit = false))).valid).toBe(false);
    });

    it("rejects a ready badge over an error finding", () => {
      const result = validateAdjustmentPreviewResult(
        mutate(blocked(), (d) => {
          d.status = "ready";
          d.canSubmit = true;
        }),
      );
      expect(result.errors).toContain("status does not match findings.");
    });

    it("rejects a blocked badge with no error finding", () => {
      const result = validateAdjustmentPreviewResult(
        mutate(valid(), (d) => {
          d.status = "blocked";
          d.canSubmit = false;
        }),
      );
      expect(result.errors).toContain("status does not match findings.");
    });

    it("rejects ready status while an escalation is required", () => {
      const result = validateAdjustmentPreviewResult(mutate(late(), (d) => (d.status = "ready")));
      expect(result.valid).toBe(false);
    });

    it("rejects counts that disagree with the findings", () => {
      expect(validateAdjustmentPreviewResult(mutate(blocked(), (d) => (d.counts.errors = 0))).errors).toContain(
        "counts do not match findings.",
      );
      expect(validateAdjustmentPreviewResult(mutate(blocked(), (d) => (d.counts.warnings = 4))).valid).toBe(false);
    });

    it("rejects a malformed finding entry without crashing", () => {
      for (const entry of [null, "x", 3, []]) {
        const result = validateAdjustmentPreviewResult(mutate(valid(), (d) => (d.findings = [entry])));
        expect(result.valid).toBe(false);
      }
    });
  });

  describe("sensitive data", () => {
    it.each([
      ["a salary key", (d: any) => (d.salary = "x")],
      ["an amount key", (d: any) => (d.counts.amount = 5)],
      ["a nested memo key", (d: any) => (d.findings[0] = { ...(d.findings[0] ?? {}), memo: "x" })],
      ["a proof key", (d: any) => (d.proof = {})],
      ["an issuer key", (d: any) => (d.issuer = "x")],
      ["a requestedBy key", (d: any) => (d.requestedBy = "x")],
      ["a name key", (d: any) => (d.name = "x")],
    ])("rejects %s", (_name, change) => {
      const result = validateAdjustmentPreviewResult(mutate(blocked(), change));
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.includes("not allowed"))).toBe(true);
    });

    it.each([
      ["a Stellar secret seed", "S" + "A".repeat(55)],
      ["a full 64 character hash", "ab".repeat(32)],
      ["a 0x prefixed hash", "0x" + "cd".repeat(24)],
      ["an amount with an asset", "paid 98,765.43 USDC"],
      ["a currency symbol amount", "raised to $5000"],
    ])("rejects %s in a text field", (_name, leak) => {
      const result = validateAdjustmentPreviewResult(mutate(valid(), (d) => (d.summary = leak)));
      expect(result.valid).toBe(false);
      expect(result.errors.some((e) => e.includes("looks sensitive"))).toBe(true);
    });

    it("accepts the shortened commitment digests the builder emits", () => {
      expect(validateAdjustmentPreviewResult(valid()).valid).toBe(true);
    });

    it("never repeats the offending value or key in an error", () => {
      const secret = "S" + "B".repeat(55);
      const result = validateAdjustmentPreviewResult(
        mutate(valid(), (d) => {
          d.summary = `salary ${secret}`;
          d["salary 123456"] = secret;
          d.employeeReference = "x".repeat(MAX_PREVIEW_IDENTIFIER_LENGTH + 5);
        }),
      );
      const text = result.errors.join("\n");
      expect(result.valid).toBe(false);
      expect(text).not.toContain(secret);
      expect(text).not.toContain("123456");
      expect(text).not.toContain("xxxxx");
    });

    it("does not log, even for a bad result", () => {
      const spies = (["log", "info", "warn", "error", "debug"] as const).map((m) => vi.spyOn(console, m));
      validateAdjustmentPreviewResult({ salary: 1 });
      validateAdjustmentPreviewResult(null);
      for (const spy of spies) {
        expect(spy).not.toHaveBeenCalled();
        spy.mockRestore();
      }
    });
  });

  it("does not mutate the candidate", () => {
    const candidate = blocked();
    const snapshot = JSON.stringify(candidate);
    validateAdjustmentPreviewResult(candidate);
    expect(JSON.stringify(candidate)).toBe(snapshot);
  });
});
