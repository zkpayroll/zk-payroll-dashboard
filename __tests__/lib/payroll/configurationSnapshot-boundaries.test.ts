/**
 * Boundary coverage for payroll configuration snapshots (#1026).
 * A snapshot is immutable, tied to its policy version and compiled digest,
 * and must be rejected when any of those are inconsistent. Only policy
 * configuration is involved; no salary, employee or proof data.
 */
import { describe, expect, it } from "vitest";
import {
  createPayrollConfigurationSnapshot,
  validatePayrollConfigurationSnapshot,
} from "@/lib/payroll/configurationSnapshot";
import { DEFAULT_PAYROLL_POLICY } from "@/stores/payrollPolicy";

const CAPTURED_AT = "2026-12-18T12:00:00.000Z";

function freshPolicy() {
  return structuredClone(DEFAULT_PAYROLL_POLICY);
}

describe("createPayrollConfigurationSnapshot boundaries", () => {
  it("returns a frozen snapshot that is unaffected by later edits to the source policy", () => {
    const policy = freshPolicy();
    const result = createPayrollConfigurationSnapshot(policy, CAPTURED_AT);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(Object.isFrozen(result.snapshot)).toBe(true);
    expect(Object.isFrozen(result.snapshot.policy)).toBe(true);
    expect(Object.isFrozen(result.snapshot.policy.timing)).toBe(true);

    const originalHours = result.snapshot.policy.timing.settlementWindowHours;
    policy.timing.settlementWindowHours = originalHours + 999;
    expect(result.snapshot.policy.timing.settlementWindowHours).toBe(
      originalHours,
    );
  });

  it("rejects an unparseable capture time", () => {
    const result = createPayrollConfigurationSnapshot(
      freshPolicy(),
      "not-a-time",
    );
    expect(result.ok).toBe(false);
  });

  it("rejects a non-object policy", () => {
    expect(createPayrollConfigurationSnapshot(null, CAPTURED_AT).ok).toBe(
      false,
    );
    expect(createPayrollConfigurationSnapshot([], CAPTURED_AT).ok).toBe(false);
  });
});

describe("validatePayrollConfigurationSnapshot boundaries", () => {
  it("accepts a snapshot it created (round trip)", () => {
    const created = createPayrollConfigurationSnapshot(
      freshPolicy(),
      CAPTURED_AT,
    );
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const validated = validatePayrollConfigurationSnapshot(
      JSON.parse(JSON.stringify(created.snapshot)),
    );
    expect(validated.ok).toBe(true);
  });

  it("rejects a snapshot whose version differs from its policy version", () => {
    const created = createPayrollConfigurationSnapshot(
      freshPolicy(),
      CAPTURED_AT,
    );
    if (!created.ok) throw new Error("setup failed");

    const mismatched = {
      ...JSON.parse(JSON.stringify(created.snapshot)),
      version: created.snapshot.version + 1,
    };
    expect(validatePayrollConfigurationSnapshot(mismatched).ok).toBe(false);
  });

  it("rejects a snapshot whose compiled digest was tampered with", () => {
    const created = createPayrollConfigurationSnapshot(
      freshPolicy(),
      CAPTURED_AT,
    );
    if (!created.ok) throw new Error("setup failed");

    const tampered = {
      ...JSON.parse(JSON.stringify(created.snapshot)),
      compiledDigest: "0".repeat(64),
    };
    expect(validatePayrollConfigurationSnapshot(tampered).ok).toBe(false);
  });

  it("rejects a snapshot with a missing or unparseable capture time", () => {
    const created = createPayrollConfigurationSnapshot(
      freshPolicy(),
      CAPTURED_AT,
    );
    if (!created.ok) throw new Error("setup failed");

    const noTime = {
      ...JSON.parse(JSON.stringify(created.snapshot)),
      capturedAt: undefined,
    };
    expect(validatePayrollConfigurationSnapshot(noTime).ok).toBe(false);
    const badTime = {
      ...JSON.parse(JSON.stringify(created.snapshot)),
      capturedAt: "yesterday",
    };
    expect(validatePayrollConfigurationSnapshot(badTime).ok).toBe(false);
  });
});
