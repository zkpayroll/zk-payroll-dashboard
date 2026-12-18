import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import PayrollConfigurationSnapshotPanel from "@/components/features/payroll/PayrollConfigurationSnapshotPanel";
import {
  createPayrollConfigurationSnapshot,
  validatePayrollConfigurationSnapshot,
} from "@/lib/payroll/configurationSnapshot";
import { DEFAULT_PAYROLL_POLICY } from "@/stores/payrollPolicy";

describe("payroll configuration snapshots", () => {
  it("captures an immutable, displayable copy of a valid saved policy", () => {
    const policy = structuredClone(DEFAULT_PAYROLL_POLICY);
    const result = createPayrollConfigurationSnapshot(
      policy,
      "2026-12-18T12:00:00.000Z",
    );

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    policy.timing.settlementWindowHours = 48;
    expect(result.snapshot.policy.timing.settlementWindowHours).toBe(24);
    expect(result.snapshot.version).toBe(DEFAULT_PAYROLL_POLICY.version);
    expect(Object.isFrozen(result.snapshot.policy.timing)).toBe(true);

    render(<PayrollConfigurationSnapshotPanel value={result.snapshot} />);
    expect(screen.getByTestId("payroll-configuration-snapshot")).toHaveTextContent(
      "Payroll configuration snapshot",
    );
    expect(screen.getByText("Settlement window")).toBeInTheDocument();
    expect(screen.getByText("24 hours")).toBeInTheDocument();
  });

  it("rejects invalid policies and tampered snapshot configuration", () => {
    const invalidPolicy = {
      ...DEFAULT_PAYROLL_POLICY,
      timing: { ...DEFAULT_PAYROLL_POLICY.timing, settlementWindowHours: 0 },
    };
    expect(createPayrollConfigurationSnapshot(invalidPolicy).ok).toBe(false);

    const result = createPayrollConfigurationSnapshot(DEFAULT_PAYROLL_POLICY);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const tampered = {
      ...result.snapshot,
      policy: {
        ...result.snapshot.policy,
        timing: {
          ...result.snapshot.policy.timing,
          settlementWindowHours: 48,
        },
      },
    };
    expect(validatePayrollConfigurationSnapshot(tampered).ok).toBe(false);

    render(<PayrollConfigurationSnapshotPanel value={tampered} />);
    expect(
      screen.getByTestId("payroll-configuration-snapshot-invalid"),
    ).toHaveTextContent(/snapshot is invalid/i);
  });

  it("does not include input values in validation errors", () => {
    const result = createPayrollConfigurationSnapshot({
      privateRecord: "employee-123",
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.message).not.toContain("employee-123");
  });
});
