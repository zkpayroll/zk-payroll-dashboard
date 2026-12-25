import { describe, it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import React from "react";
import BeneficiaryChangesView from "@/components/features/beneficiaries/BeneficiaryChangesView";
import { createBeneficiaryChangeRequest } from "@/src/payroll/beneficiaryChangeVerificationWorkflow";

const request = createBeneficiaryChangeRequest({
  id: "bcr-1",
  employeeRef: "emp-ref-1",
  currentAddressMasked: "GBUQ...MD56",
  proposedAddressMasked: "GAAA...HF7E",
  requestedBy: "operator-admin",
});

describe("Recipient change confirmation status (Issue #1212)", () => {
  it("lists every confirmation as pending on a new request", () => {
    render(<BeneficiaryChangesView initialRequests={[request]} />);

    const status = screen.getByTestId("confirmation-status-bcr-1");
    expect(status).toHaveTextContent("Contributor confirmation: Pending");
    expect(status).toHaveTextContent("Two-factor check: Pending");
    expect(status).toHaveTextContent("Second operator approval: Pending");
  });

  it("marks a step confirmed once it is completed", () => {
    render(<BeneficiaryChangesView initialRequests={[request]} />);

    fireEvent.click(screen.getByRole("button", { name: "Confirm as contributor" }));

    const status = screen.getByTestId("confirmation-status-bcr-1");
    expect(status).toHaveTextContent("Contributor confirmation: Confirmed");
    expect(status).toHaveTextContent("Two-factor check: Pending");
  });

  it("keeps the second approval pending when the requester tries to approve", () => {
    render(<BeneficiaryChangesView initialRequests={[request]} operatorId="operator-admin" />);

    fireEvent.click(screen.getByRole("button", { name: "Dual operator sign-off" }));

    expect(screen.getByTestId("confirmation-status-bcr-1")).toHaveTextContent(
      "Second operator approval: Pending",
    );
  });
});
