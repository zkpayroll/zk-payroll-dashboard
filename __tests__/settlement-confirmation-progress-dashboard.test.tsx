import React from "react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import PayrollDashboardPage from "@/app/payroll/page";
import TransactionDetailDrawer from "@/components/features/transactions/TransactionDetailDrawer";
import type { PayrollTransaction } from "@/types";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
    replace: vi.fn(),
  }),
  usePathname: () => "/payroll",
  useParams: () => ({ id: "tx_001" }),
}));

describe("Dashboard Settlement Confirmation Progress Display (#1140, #1142)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("PayrollDashboardPage integration", () => {
    it("displays settlement confirmation progress for the active pending run by default", () => {
      render(<PayrollDashboardPage />);

      const section = screen.getByTestId("payroll-settlement-progress-section");
      expect(section).toBeInTheDocument();

      const panel = screen.getByTestId("settlement-confirmation-progress-panel");
      expect(panel).toHaveAttribute("data-stage", "in_flight");
      expect(panel).toHaveAttribute("data-progress", "40");
      expect(panel).toHaveTextContent("tx_003");
    });

    it("switches the displayed settlement confirmation progress when selecting another run", async () => {
      const user = userEvent.setup();
      render(<PayrollDashboardPage />);

      await user.click(screen.getByTestId("inspect-settlement-progress-tx_001"));
      let panel = screen.getByTestId("settlement-confirmation-progress-panel");
      expect(panel).toHaveAttribute("data-stage", "reconciliation_complete");
      expect(panel).toHaveAttribute("data-progress", "100");
      expect(panel).toHaveTextContent("tx_001");

      await user.click(screen.getByTestId("inspect-settlement-progress-tx_005"));
      panel = screen.getByTestId("settlement-confirmation-progress-panel");
      expect(panel).toHaveAttribute("data-stage", "settlement_failed");
      expect(panel).toHaveAttribute("data-severity", "error");
      expect(panel).toHaveAttribute("data-progress", "0");
    });

    it("never exposes salary amounts or employee identifiers in the settlement progress panel", () => {
      render(<PayrollDashboardPage />);

      const panel = screen.getByTestId("settlement-confirmation-progress-panel");
      expect(panel.textContent).not.toMatch(/\$|\bemp_[a-zA-Z0-9_-]+\b|0xzkproof/i);
    });
  });

  describe("TransactionDetailDrawer integration", () => {
    const baseTx: PayrollTransaction = {
      id: "tx_drawer_001",
      companyId: "company_001",
      timestamp: "2025-02-28T09:01:00Z",
      createdAt: "2025-02-28T09:00:00Z",
      totalAmount: 9500,
      employeeCount: 4,
      proof: "0xzkproof_secret_drawer_payload",
      status: "verified",
      reconciliationStatus: "matched",
      reconciliationDetails: {
        processedCount: 4,
        totalCount: 4,
        lastReconciliedAt: "2025-02-28T09:02:00Z",
      },
      txHash: "abc123def456",
    };

    it("renders settlement confirmation progress inside TransactionDetailDrawer for verified runs", () => {
      render(
        <TransactionDetailDrawer
          transaction={baseTx}
          open={true}
          onOpenChange={vi.fn()}
        />,
      );

      const panel = screen.getByTestId("settlement-confirmation-progress-panel");
      expect(panel).toHaveAttribute("data-stage", "reconciliation_complete");
      expect(panel).toHaveAttribute("data-progress", "100");
      expect(panel.textContent).not.toContain("0xzkproof_secret_drawer_payload");
    });

    it("renders failed settlement confirmation progress when transaction failed", () => {
      render(
        <TransactionDetailDrawer
          transaction={{
            ...baseTx,
            id: "tx_drawer_failed",
            status: "failed",
            reconciliationStatus: "failed",
          }}
          open={true}
          onOpenChange={vi.fn()}
        />,
      );

      const panel = screen.getByTestId("settlement-confirmation-progress-panel");
      expect(panel).toHaveAttribute("data-stage", "settlement_failed");
      expect(panel).toHaveAttribute("data-severity", "error");
    });
  });
});
