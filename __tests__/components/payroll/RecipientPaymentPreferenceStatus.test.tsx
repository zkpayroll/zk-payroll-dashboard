import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import {
  RecipientPaymentPreferenceStatusBadge,
  RecipientPaymentPreferenceStatusPanel,
} from "@/components/payroll/RecipientPaymentPreferenceStatus";
import {
  MOCK_RECIPIENT_PAYMENT_PREFERENCES,
  deriveRecipientPaymentPreferenceStatus,
} from "@/lib/payroll/recipientPaymentPreferenceStatus";

const configured = {
  id: "recipient-1",
  preferredAsset: "USDC",
  isVerified: true,
  isActive: true,
  fallbackAsset: "XLM",
};

describe("RecipientPaymentPreferenceStatusBadge (#1136)", () => {
  it("renders the label with the status as data", () => {
    render(
      <RecipientPaymentPreferenceStatusBadge
        status={deriveRecipientPaymentPreferenceStatus({ ...configured, isVerified: false })}
      />,
    );
    const badge = screen.getByTestId("recipient-payment-preference-badge");
    expect(badge).toHaveTextContent("Unverified");
    expect(badge).toHaveAttribute("data-status", "unverified");
  });
});

describe("RecipientPaymentPreferenceStatusPanel (#1136)", () => {
  it("confirms when every recipient is configured", () => {
    render(<RecipientPaymentPreferenceStatusPanel preferences={[configured]} />);
    const summary = screen.getByTestId("recipient-payment-preference-summary");
    expect(summary).toHaveAttribute("role", "status");
    expect(summary).toHaveTextContent("All 1 recipients have a configured payment preference.");
    expect(screen.getByTestId("recipient-payment-preference-panel")).toHaveAttribute("data-ready", "true");
    expect(screen.getByRole("region", { name: "Recipient payment preferences" })).toBeInTheDocument();
  });

  it("mentions warnings that do not block payment", () => {
    render(
      <RecipientPaymentPreferenceStatusPanel
        preferences={[configured, { ...configured, id: "recipient-2", isVerified: false }]}
      />,
    );
    expect(screen.getByTestId("recipient-payment-preference-summary")).toHaveTextContent(
      "All 2 recipients can be paid; 1 has a warning.",
    );
  });

  it("alerts and lists blocking recipients first", () => {
    render(
      <RecipientPaymentPreferenceStatusPanel
        preferences={MOCK_RECIPIENT_PAYMENT_PREFERENCES}
        companyDefaultAsset="USDC"
      />,
    );
    const summary = screen.getByRole("alert");
    expect(summary).toHaveTextContent("1 of 5 recipients need attention before they can be paid.");
    const rows = screen.getAllByTestId("recipient-payment-preference-row");
    expect(rows).toHaveLength(5);
    expect(rows[0]).toHaveAttribute("data-status", "inactive");
    expect(within(rows[0]).getByText(/Next step:/)).toBeInTheDocument();
    expect(screen.getByTestId("recipient-payment-preference-panel")).toHaveAttribute("data-ready", "false");
  });

  it("shows static note labels", () => {
    render(
      <RecipientPaymentPreferenceStatusPanel
        preferences={[{ ...configured, preferredAsset: "EURC", fallbackAsset: undefined }]}
        companyDefaultAsset="USDC"
      />,
    );
    expect(screen.getByText("No fallback asset")).toBeInTheDocument();
    expect(screen.getByText("Differs from company default asset")).toBeInTheDocument();
  });

  it("shows an unavailable state when preferences could not be loaded", () => {
    render(<RecipientPaymentPreferenceStatusPanel preferences={null} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Payment preferences could not be loaded.");
    expect(screen.queryAllByTestId("recipient-payment-preference-row")).toHaveLength(0);
  });

  it("shows an empty state for an empty list", () => {
    render(<RecipientPaymentPreferenceStatusPanel preferences={[]} />);
    expect(screen.getByRole("status")).toHaveTextContent("No recipients to check.");
  });

  it("marks malformed rows as unavailable without echoing their contents", () => {
    render(
      <RecipientPaymentPreferenceStatusPanel
        preferences={[configured, { label: "Ada Okafor", preferredAsset: "USDC" }]}
      />,
    );
    const rows = screen.getAllByTestId("recipient-payment-preference-row");
    expect(rows[0]).toHaveAttribute("data-status", "unavailable");
    expect(screen.queryByText(/Ada Okafor/)).not.toBeInTheDocument();
  });

  it("never renders wallet addresses or raw preferred assets", () => {
    const address = "GDQP2KPQGKIHYJGXNUIYOMHARUARCA7DJT5FO2FFOOKY3B2WSQHG4W37";
    const { container } = render(
      <RecipientPaymentPreferenceStatusPanel
        preferences={[{ ...configured, id: address, preferredAsset: "SECRETCOIN" }]}
      />,
    );
    expect(container.textContent).not.toContain(address);
    expect(container.textContent).not.toContain("SECRETCOIN");
    expect(screen.getByText("Recipient")).toBeInTheDocument();
  });
});
