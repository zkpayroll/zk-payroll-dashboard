import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ApprovalRevocationActivityItem } from "@/components/features/activity/ApprovalRevocationActivityItem";
import {
  formatApprovalRevocationActivity,
  validateApprovalRevocationEvent,
} from "@/lib/payroll/approvalRevocationActivity";

describe("approvalRevocationActivity (#791)", () => {
  it("formats and renders a revoked approval activity item without exposing private payroll data", () => {
    const event = {
      id: "act-1",
      runId: "run-99",
      revokedByRole: "treasury_admin",
      revokedAt: "2026-06-10T12:00:00Z",
      reasonCode: "POLICY_UPDATE",
      scope: "run" as const,
      outcome: "revoked" as const,
    };

    const formatted = formatApprovalRevocationActivity(event);
    expect(formatted.title).toBe("Run approval revoked");
    expect(formatted.badgeLabel).toBe("Approval Revoked");

    render(
      <ul>
        <ApprovalRevocationActivityItem event={event} />
      </ul>,
    );
    expect(screen.getByText("Run approval revoked")).toBeInTheDocument();
    expect(screen.getByText("Approval Revoked")).toBeInTheDocument();
  });

  it("handles rejected revocation outcomes cleanly", () => {
    const formatted = formatApprovalRevocationActivity({
      id: "act-2",
      runId: "run-100",
      revokedByRole: "reviewer",
      revokedAt: "2026-06-10T12:05:00Z",
      reasonCode: "DUPLICATE_REQUEST",
      scope: "signer",
      outcome: "rejected",
    });

    expect(formatted.isRejected).toBe(true);
    expect(formatted.title).toBe("Signer approval revocation rejected");
    expect(formatted.badgeLabel).toBe("Revocation Rejected");
  });

  it("rejects invalid timestamps and sensitive payroll/employee/proof fields", () => {
    const bad = validateApprovalRevocationEvent({
      id: "act-3",
      runId: "run-101",
      revokedByRole: "admin",
      revokedAt: "not-a-date",
      reasonCode: "MANUAL_HOLD",
      salary: 8000,
      proof: "0xsecret",
    });

    expect(bad.valid).toBe(false);
    expect(bad.errors).toContain("Invalid or missing revokedAt timestamp");
    expect(bad.errors.some((e) => e.includes("salary"))).toBe(true);
    expect(bad.errors.some((e) => e.includes("proof"))).toBe(true);
  });
});
