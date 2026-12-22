import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import RecipientPaymentPreferenceWarning from "@/components/payroll/RecipientPaymentPreferenceWarning";
import PayrollDraftLockBadge from "@/components/payroll/PayrollDraftLockBadge";
import ApprovalDelegationRevocationStatus from "@/components/payroll/ApprovalDelegationRevocationStatus";

describe("payroll status warnings", () => {
  it("renders recipient payment preference warnings", () => {
    render(
      <RecipientPaymentPreferenceWarning
        preference={{
          id: "recipient-1",
          label: "Payroll recipient",
          preferredAsset: "USDC",
          isVerified: false,
          isActive: true,
        }}
      />,
    );

    expect(screen.getByTestId("recipient-payment-preference-warning")).toBeInTheDocument();
    expect(screen.getByTestId("payment-preference-unverified_preference")).toBeInTheDocument();
  });

  it("renders active payroll draft lock state", () => {
    render(
      <PayrollDraftLockBadge
        lock={{
          isLocked: true,
          lockedBy: "operator-1",
          lockedAt: "2026-12-18T17:30:00.000Z",
          lockExpiresAt: "2026-12-18T18:30:00.000Z",
        }}
        now={Date.parse("2026-12-18T18:00:00.000Z")}
      />,
    );

    expect(screen.getByTestId("payroll-draft-lock-state")).toHaveTextContent(
      "Locked by operator-1",
    );
  });

  it("renders revoked delegation status without sensitive reason details", () => {
    render(
      <ApprovalDelegationRevocationStatus
        revocation={{
          revoked: true,
          reason: "Fraud detected: $50,000 discrepancy",
        }}
        delegateName="Approver",
      />,
    );

    expect(screen.getByTestId("approval-delegation-revocation-status")).toHaveTextContent(
      "has been revoked",
    );
    expect(screen.getByTestId("approval-delegation-revocation-status")).not.toHaveTextContent(
      "50,000",
    );
  });
});
