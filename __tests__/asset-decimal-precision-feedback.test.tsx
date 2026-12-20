import React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { RoundingInfoTooltip } from "@/components/features/payroll/RoundingInfoTooltip";
import MultiAssetPayrollReview from "@/components/features/payroll/MultiAssetPayrollReview";
import MultiAssetReconciliationView from "@/components/features/payroll/MultiAssetReconciliation";
import {
  describeAssetRounding,
  formatAssetAmount,
  STELLAR_ASSET_DECIMALS,
} from "@/lib/payroll/multiAsset";
import { analyzeTreasuryReplenishmentReadiness } from "@/lib/treasury/replenishmentReadiness";
import type { MultiAssetPayrollRun, MultiAssetReconciliation } from "@/types/models";

describe("Asset Decimal Precision Feedback (#1146)", () => {
  describe("RoundingInfoTooltip interactions and copy", () => {
    it("opens on hover and closes on mouse leave", () => {
      render(<RoundingInfoTooltip assetCode="USDC" paymentCount={5} />);

      const button = screen.getByRole("button", { name: "Rounding details for USDC" });
      const wrapper = button.parentElement!;

      expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();

      fireEvent.mouseEnter(wrapper);
      const tooltip = screen.getByRole("tooltip");
      expect(tooltip).toHaveTextContent("How USDC amounts are rounded");
      expect(tooltip).toHaveTextContent("7 decimal places");
      expect(tooltip).toHaveTextContent("0.0000001 USDC");
      expect(tooltip).toHaveTextContent("Across 5 payments");

      fireEvent.mouseLeave(wrapper);
      expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    });

    it("toggles via click and closes on blur", () => {
      render(<RoundingInfoTooltip assetCode="XLM" paymentCount={1} />);

      const button = screen.getByRole("button", { name: "Rounding details for XLM" });
      fireEvent.click(button);
      expect(button).toHaveAttribute("aria-expanded", "true");
      expect(screen.getByRole("tooltip")).toHaveTextContent(
        "With a single payment, rounding affects at most half of one stroop.",
      );

      fireEvent.blur(button);
      expect(button).toHaveAttribute("aria-expanded", "false");
      expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    });

    it("explains 2-to-7 decimal display formatting without leaking amounts", () => {
      const explanation = describeAssetRounding("EURC", 3);
      expect(STELLAR_ASSET_DECIMALS).toBe(7);
      expect(explanation.details.join(" ")).toContain(
        "Totals are shown with at least 2 and at most 7 decimals",
      );
      expect(formatAssetAmount(12.3, "EURC")).toContain("EURC");
      expect(formatAssetAmount(12.12345678, "EURC")).toMatch(/12\.1234568 EURC/);
    });
  });

  describe("MultiAssetPayrollReview precision warning and tooltips", () => {
    function buildRun(totalAmount: number): MultiAssetPayrollRun {
      return {
        id: "mar_precision_1",
        companyId: "company_001",
        createdAt: "2026-07-01T10:00:00Z",
        status: "ready",
        totalEmployees: 2,
        assetGroups: [
          {
            asset: { code: "USDC", issuer: "GISSUER" },
            employees: [
              {
                employeeId: "emp_1",
                name: "Alice",
                address: "GA1",
                amount: totalAmount / 2,
                salaryCommitment: "0x1",
              },
              {
                employeeId: "emp_2",
                name: "Bob",
                address: "GB2",
                amount: totalAmount / 2,
                salaryCommitment: "0x2",
              },
            ],
            totalAmount,
            transactionCount: 2,
            status: "funded",
            treasuryReadiness: {
              asset: { code: "USDC", issuer: "GISSUER" },
              requiredAmount: totalAmount,
              availableBalance: totalAmount + 100,
              isFunded: true,
              shortfall: 0,
            },
          },
        ],
      };
    }

    it("warns when aggregate payout total exceeds Number.MAX_SAFE_INTEGER", () => {
      const unsafeTotal = Number.MAX_SAFE_INTEGER + 10;
      render(<MultiAssetPayrollReview run={buildRun(unsafeTotal)} onSubmit={vi.fn()} />);

      expect(
        screen.getByText(/Aggregate payout total exceeds safe precision/i),
      ).toBeInTheDocument();
    });

    it("does not display the unsafe precision warning for safe totals", () => {
      render(<MultiAssetPayrollReview run={buildRun(5000)} onSubmit={vi.fn()} />);

      expect(
        screen.queryByText(/Aggregate payout total exceeds safe precision/i),
      ).not.toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: "Rounding details for USDC" }),
      ).toBeInTheDocument();
    });
  });

  describe("MultiAssetReconciliation rounding dust and drift feedback", () => {
    function buildReconciliationFixture(
      roundingDust: number,
      roundingDriftExceeded: boolean,
    ): MultiAssetReconciliation {
      return {
        runId: "mar_recon_1",
        generatedAt: "2026-07-01T12:00:00Z",
        canExportAudit: !roundingDriftExceeded,
        groups: [
          {
            asset: { code: "USDC", issuer: "GISSUER" },
            status: "complete",
            entries: [
              {
                employeeId: "emp_1",
                name: "Alice",
                assetCode: "USDC",
                expectedAmount: 100.1234567,
                confirmedAmount: 100.1234567,
                status: "confirmed",
                txHash: "txhash1234567890",
                confirmedAt: "2026-07-01T12:00:00Z",
              },
            ],
            totalExpected: 100.1234567,
            totalConfirmed: 100.1234567,
            discrepancyCount: 0,
            roundingDust,
            roundingDriftExceeded,
          },
        ],
      };
    }

    it("shows benign rounding dust badge when dust exceeds display threshold within bound", () => {
      render(
        <MultiAssetReconciliationView
          reconciliation={buildReconciliationFixture(0.0000003, false)}
          onExportAudit={vi.fn()}
        />,
      );

      const badge = screen.getByText(/Rounding dust:/);
      expect(badge).toBeInTheDocument();
      expect(badge).toHaveAttribute(
        "title",
        "Expected rounding dust from independently rounding each payment to the nearest stroop.",
      );
      expect(screen.getByRole("button", { name: /Export audit CSV/i })).toBeInTheDocument();
    });

    it("omits rounding dust badge when dust is within 1e-7 display threshold", () => {
      render(
        <MultiAssetReconciliationView
          reconciliation={buildReconciliationFixture(0.00000005, false)}
        />,
      );

      expect(screen.queryByText(/Rounding dust:/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/Rounding drift exceeded/i)).not.toBeInTheDocument();
    });

    it("flags rounding drift exceeded and blocks audit export when bound is breached", () => {
      render(
        <MultiAssetReconciliationView
          reconciliation={buildReconciliationFixture(0.01, true)}
          onExportAudit={vi.fn()}
        />,
      );

      const badge = screen.getByText(/Rounding drift exceeded:/);
      expect(badge).toBeInTheDocument();
      expect(badge).toHaveAttribute(
        "title",
        "Rounding dust exceeds the expected per-payment stroop bound — investigate before exporting the audit trail.",
      );
      expect(screen.getByText("Not available")).toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: /Export audit CSV/i }),
      ).not.toBeInTheDocument();
    });
  });

  describe("Treasury replenishment 7-decimal precision validation", () => {
    const validPolicy = {
      minReservePercentage: 10,
      minReserveFixedAmount: 500,
      replenishThresholdPercentage: 15,
      shortfallAction: "warn" as const,
    };

    it("rejects inputs with more than 7 decimal places without echoing the entered figure", () => {
      const result = analyzeTreasuryReplenishmentReadiness({
        assetCode: "USDC",
        availableBalance: "1234.12345678",
        nextPayrollObligation: "500",
        policy: validPolicy,
      });

      expect(result.kind).toBe("invalid");
      if (result.kind !== "invalid") return;
      expect(result.issues[0]?.message).toContain(
        "has more than 7 decimal places, which Stellar assets do not support",
      );
      expect(result.issues[0]?.message).not.toContain("1234.12345678");
    });

    it("accepts exact 7-decimal precision amounts", () => {
      const result = analyzeTreasuryReplenishmentReadiness({
        assetCode: "USDC",
        availableBalance: "1234.1234567",
        nextPayrollObligation: "500.0000001",
        policy: validPolicy,
      });

      expect(result.kind).toBe("ready");
    });
  });
});
