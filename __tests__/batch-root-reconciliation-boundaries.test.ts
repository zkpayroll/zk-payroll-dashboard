/**
 * Boundary and invalid-state coverage for batch root reconciliation (SGV/zk-payroll #1104).
 * Only root hashes are compared here; no salary, employee, or proof data is involved.
 */
import { describe, expect, it } from "vitest";
import { computeBatchRootStatus, getMismatchReason } from "@/stores/reconciliation";

const ROOT = "a".repeat(64);
const OTHER = "b".repeat(64);

describe("computeBatchRootStatus", () => {
  it("reports missing when neither root is recorded", () => {
    expect(computeBatchRootStatus(null, null)).toBe("missing");
  });

  it("reports pending when only one side has arrived", () => {
    expect(computeBatchRootStatus(ROOT, null)).toBe("pending");
    expect(computeBatchRootStatus(null, ROOT)).toBe("pending");
  });

  it("treats an empty string as not recorded", () => {
    expect(computeBatchRootStatus("", "")).toBe("missing");
    expect(computeBatchRootStatus(ROOT, "")).toBe("pending");
  });

  it("reports match only for identical roots and mismatch otherwise", () => {
    expect(computeBatchRootStatus(ROOT, ROOT)).toBe("match");
    expect(computeBatchRootStatus(ROOT, OTHER)).toBe("mismatch");
  });
});

describe("getMismatchReason", () => {
  it("has no reason when neither root is recorded", () => {
    expect(getMismatchReason(null, null)).toBeNull();
  });

  it("explains a missing expected or observed root", () => {
    expect(getMismatchReason(null, ROOT)).toMatch(/Expected root not available/);
    expect(getMismatchReason(ROOT, null)).toMatch(/Observed root not available/);
  });

  it("has no reason when the roots match (regression: previously reported a hash difference)", () => {
    expect(getMismatchReason(ROOT, ROOT)).toBeNull();
  });

  it("reports a structural mismatch when root lengths differ", () => {
    expect(getMismatchReason(ROOT, "c".repeat(10))).toMatch(/structural mismatch/);
  });

  it("reports a hash difference for same-length, different roots", () => {
    expect(getMismatchReason(ROOT, OTHER)).toMatch(/Root hash differs/);
  });
});
