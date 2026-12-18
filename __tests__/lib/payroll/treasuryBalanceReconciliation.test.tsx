import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { TreasuryReconciliationPanel } from "@/components/payroll/TreasuryReconciliationPanel";
import {
  computeTreasuryReconciliationSummary,
  validateTreasuryReconciliationSnapshot,
} from "@/lib/payroll/treasuryBalanceReconciliation";

describe("treasuryBalanceReconciliation (#1103, #1105, #1106)", () => {
  it("reports reconciled status and renders panel when balances match", () => {
    const snapshot = {
      treasuryId: "trs-1",
      assetCode: "USDC",
      ledgerBalanceStroops: 1_000_000,
      onChainBalanceStroops: 1_000_000,
      pendingOutflowStroops: 0,
      reconciledAt: "2026-06-15T10:00:00Z",
    };

    const summary = computeTreasuryReconciliationSummary(snapshot);
    expect(summary.status).toBe("reconciled");
    expect(summary.hasDrift).toBe(false);

    render(<TreasuryReconciliationPanel snapshot={snapshot} />);
    expect(screen.getByText("Reconciled (USDC)")).toBeInTheDocument();
  });

  it("classifies pending settlements vs unexpected drift accurately", () => {
    const pending = computeTreasuryReconciliationSummary({
      treasuryId: "trs-1",
      assetCode: "USDC",
      ledgerBalanceStroops: 1_000_000,
      onChainBalanceStroops: 900_000,
      pendingOutflowStroops: 100_000,
      reconciledAt: "2026-06-15T10:00:00Z",
    });
    expect(pending.status).toBe("pending_settlement");
    expect(pending.hasDrift).toBe(false);

    const drift = computeTreasuryReconciliationSummary({
      treasuryId: "trs-1",
      assetCode: "USDC",
      ledgerBalanceStroops: 1_000_000,
      onChainBalanceStroops: 750_000,
      pendingOutflowStroops: 50_000,
      reconciledAt: "2026-06-15T10:00:00Z",
    });
    expect(drift.status).toBe("drift_detected");
    expect(drift.hasDrift).toBe(true);
    expect(drift.discrepancyStroops).toBe(-250_000);
  });

  it("rejects negative/NaN balances, sensitive fields, and warns on stale reconciliations", () => {
    const stale = validateTreasuryReconciliationSnapshot(
      {
        treasuryId: "trs-1",
        assetCode: "XLM",
        ledgerBalanceStroops: 500,
        onChainBalanceStroops: 500,
        pendingOutflowStroops: 0,
        reconciledAt: "2026-06-01T00:00:00Z",
      },
      new Date("2026-06-05T00:00:00Z"),
    );
    expect(stale.isValid).toBe(true);
    expect(stale.warnings).toHaveLength(1);

    const invalid = validateTreasuryReconciliationSnapshot({
      treasuryId: "trs-1",
      assetCode: "XLM",
      ledgerBalanceStroops: -10,
      onChainBalanceStroops: Number.NaN,
      pendingOutflowStroops: 0,
      reconciledAt: "invalid",
      salary: 9999,
      proof: "0xsecret",
    });
    expect(invalid.isValid).toBe(false);
    expect(invalid.errors.length).toBeGreaterThanOrEqual(4);
  });
});
