import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { PayrollRunArchivalStatusBadge } from "@/components/payroll/PayrollRunArchivalStatusBadge";
import { evaluatePayrollRunArchivalStatus } from "@/lib/payroll/payrollRunArchivalStatus";

describe("PayrollRunArchivalStatusBadge", () => {
  it("renders an archived badge for archived runs", () => {
    render(
      <PayrollRunArchivalStatusBadge
        run={{ status: "archived", isArchived: true, archivedAt: "2025-02-01T10:00:00Z" }}
      />,
    );

    const badge = screen.getByTestId("payroll-run-archival-status-badge");
    expect(badge).toHaveTextContent("Archived");
    expect(badge).toHaveAttribute("data-status", "archived");
    expect(badge).toHaveAttribute("data-variant", "neutral");
  });

  it("renders a danger badge for disputed runs", () => {
    render(<PayrollRunArchivalStatusBadge run={{ status: "disputed", isDisputed: true }} />);

    const badge = screen.getByTestId("payroll-run-archival-status-badge");
    expect(badge).toHaveTextContent("Disputed");
    expect(badge).toHaveAttribute("data-variant", "danger");
  });

  it("renders a warning badge while settlement is pending", () => {
    render(
      <PayrollRunArchivalStatusBadge
        run={{ status: "finalized", isArchived: true, settlementPending: true }}
      />,
    );

    const badge = screen.getByTestId("payroll-run-archival-status-badge");
    expect(badge).toHaveTextContent("Settlement Pending");
    expect(badge).toHaveAttribute("data-variant", "warning");
  });

  it("renders an unknown badge when no run is provided", () => {
    render(<PayrollRunArchivalStatusBadge run={null} />);

    const badge = screen.getByTestId("payroll-run-archival-status-badge");
    expect(badge).toHaveTextContent("Unknown");
    expect(badge).toHaveAttribute("data-status", "unknown");
  });

  it("shows the privacy-safe description when requested", () => {
    render(
      <PayrollRunArchivalStatusBadge
        run={{ status: "finalized", isArchived: false }}
        showDescription
      />,
    );

    const description = screen.getByTestId("payroll-run-archival-status-description");
    expect(description).toHaveTextContent(/eligible for archival/i);
    expect(description.textContent).not.toMatch(/\$|salary|employee/i);
  });

  it("hides the description by default", () => {
    render(<PayrollRunArchivalStatusBadge run={{ status: "verified" }} />);
    expect(screen.queryByTestId("payroll-run-archival-status-description")).not.toBeInTheDocument();
  });

  it("accepts a pre-evaluated view", () => {
    const view = evaluatePayrollRunArchivalStatus({ status: "completed" });
    render(<PayrollRunArchivalStatusBadge view={view} />);

    const badge = screen.getByTestId("payroll-run-archival-status-badge");
    expect(badge).toHaveTextContent("Completed");
    expect(badge).toHaveAttribute("data-status", "completed");
  });

  it("applies size and custom class names", () => {
    const { container } = render(
      <PayrollRunArchivalStatusBadge run={{ status: "active" }} size="lg" className="custom-badge" />,
    );

    const badge = screen.getByTestId("payroll-run-archival-status-badge");
    expect(badge.className).toContain("text-sm");
    expect(container.querySelector(".custom-badge")).toBeInTheDocument();
  });
});
