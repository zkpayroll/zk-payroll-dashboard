import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { computeFundingSourceReadiness } from "@/lib/treasury/fundingSourceReadiness";
import { FundingSourceReadinessPanel } from "@/components/payroll/FundingSourceReadinessPanel";

const healthy = {
  treasuryBalance: 100_000,
  projectedPayroll: 50_000,
  walletBalance: 50,
  pendingFundingAmount: null,
  treasuryAddress: "GTREASURYADDRESS1234567890",
  isWalletConnected: true,
  walletPublicKey: "GWALLETADDRESS1234567890",
  companyAdmin: "GWALLETADDRESS1234567890",
  expectedNetwork: "TESTNET" as const,
  currentNetwork: "TESTNET" as const,
  bufferReserve: 25_000,
};

describe("FundingSourceReadinessPanel", () => {
  it("shows the overall status and each source with its message", () => {
    render(
      <FundingSourceReadinessPanel result={computeFundingSourceReadiness(healthy)} />,
    );

    expect(screen.getByTestId("funding-source-overall")).toHaveTextContent("Overall: Ready");
    expect(screen.getByText("Treasury balance")).toBeInTheDocument();
    expect(screen.getByText("Wallet connection")).toBeInTheDocument();
    expect(screen.getByText("Payroll can proceed.")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows a recovery link and shortfall when the treasury is short", () => {
    render(
      <FundingSourceReadinessPanel
        result={computeFundingSourceReadiness({ ...healthy, treasuryBalance: 30_000 })}
      />,
    );

    expect(screen.getByRole("link", { name: "Fund treasury" })).toHaveAttribute(
      "href",
      "/treasury",
    );
    expect(screen.getByTestId("funding-source-shortfall")).toHaveTextContent(
      "Treasury shortfall: $20,000",
    );
    expect(
      screen.getByText("Payroll cannot proceed until blocked sources are resolved."),
    ).toBeInTheDocument();
  });

  it("lists input errors in an alert and renders no sources", () => {
    const { container } = render(
      <FundingSourceReadinessPanel
        result={computeFundingSourceReadiness({ ...healthy, treasuryBalance: Number.NaN })}
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent(
      "treasuryBalance must be a finite, non-negative number.",
    );
    expect(container.querySelector('[aria-label="Funding sources"]')).toBeNull();
    expect(screen.getByTestId("funding-source-readiness")).toHaveAttribute(
      "data-overall",
      "blocked",
    );
  });
});
