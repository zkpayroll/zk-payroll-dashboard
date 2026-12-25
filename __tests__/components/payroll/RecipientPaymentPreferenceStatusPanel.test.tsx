import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { RecipientPaymentPreferenceStatusPanel } from "@/components/payroll/RecipientPaymentPreferenceStatusPanel";
import {
  MOCK_RECIPIENT_PAYMENT_PREFERENCES,
  validateRecipientPaymentPreferences,
  type RecipientPaymentPreference,
} from "@/lib/payroll/recipientPaymentPreferenceWarnings";

const NOW = Date.parse("2026-12-01T00:00:00Z");

const ready: RecipientPaymentPreference = {
  id: "recipient-1",
  preferredAsset: "USDC",
  isVerified: true,
  isActive: true,
  fallbackAsset: "XLM",
  settlementSchedule: "standard",
};

describe("RecipientPaymentPreferenceStatusPanel (#1135, #1136)", () => {
  it("reports every recipient ready when nothing needs attention", () => {
    render(<RecipientPaymentPreferenceStatusPanel preferences={[ready]} companyDefaultAsset="USDC" />);
    const panel = screen.getByTestId("recipient-payment-preference-status-panel");
    expect(panel).toHaveAttribute("role", "status");
    expect(panel).toHaveAttribute("data-blocked-count", "0");
    expect(screen.getByTestId("recipient-preference-summary")).toHaveTextContent(
      "All 1 recipient payment preference are valid.",
    );
    expect(screen.getByText("1/1 ready")).toBeInTheDocument();
    expect(screen.getByRole("status", { name: "Recipient Payment Preference Status" })).toBe(panel);
  });

  it("shows a pending verification badge for an unverified preference", () => {
    render(
      <RecipientPaymentPreferenceStatusPanel
        preferences={[{ ...ready, isVerified: false }]}
        companyDefaultAsset="USDC"
      />,
    );
    const item = screen.getByTestId("preference-validation-item-0");
    expect(within(item).getByText("Pending verification")).toBeInTheDocument();
    expect(screen.getByTestId("recipient-payment-preference-status-panel")).toHaveAttribute(
      "data-warning-count",
      "1",
    );
  });

  it("alerts and lists blocked recipients before warnings", () => {
    render(
      <RecipientPaymentPreferenceStatusPanel
        preferences={MOCK_RECIPIENT_PAYMENT_PREFERENCES}
        companyDefaultAsset="USDC"
      />,
    );
    const panel = screen.getByRole("alert");
    expect(panel).toHaveAttribute("data-blocked-count", "2");
    const items = screen.getAllByTestId(/^preference-validation-item-/);
    const badges = items.map((item) => item.querySelector("span")?.textContent);
    // emp_004 (missing asset → invalid) and emp_005 (inactive) come first.
    expect(badges.slice(0, 2).sort()).toEqual(["Inactive", "Invalid"]);
    expect(badges.slice(2)).toContain("Pending verification");
  });

  it("blocks a preferred asset outside the supported allowlist without echoing it", () => {
    render(
      <RecipientPaymentPreferenceStatusPanel
        preferences={[{ ...ready, preferredAsset: "SECRETCOIN" }]}
      />,
    );
    const item = screen.getByTestId("preference-validation-item-0");
    expect(within(item).getByText("Invalid")).toBeInTheDocument();
    expect(item).toHaveTextContent("not a supported payroll asset (USDC, XLM, EURC)");
    expect(item.textContent).not.toContain("SECRETCOIN");
  });

  it("shows an unavailable state when preferences could not be loaded", () => {
    render(<RecipientPaymentPreferenceStatusPanel preferences={null} />);
    const panel = screen.getByRole("alert");
    expect(panel).toHaveAttribute("data-unavailable", "true");
    expect(screen.getByTestId("recipient-preference-summary")).toHaveTextContent(
      "could not be loaded",
    );
    expect(screen.queryByText(/ready$/)).not.toBeInTheDocument();
  });

  it("treats an omitted list as empty rather than unavailable", () => {
    render(<RecipientPaymentPreferenceStatusPanel />);
    expect(screen.getByTestId("recipient-preference-summary")).toHaveTextContent(
      "No recipient payment preferences to validate.",
    );
    expect(screen.getByTestId("recipient-payment-preference-status-panel")).not.toHaveAttribute(
      "data-unavailable",
    );
  });

  it("renders pre-computed validations", () => {
    const validations = validateRecipientPaymentPreferences(
      [{ ...ready, isActive: false }],
      "USDC",
      NOW,
    );
    render(<RecipientPaymentPreferenceStatusPanel validations={validations} />);
    expect(screen.getByText("Inactive")).toBeInTheDocument();
  });

  it("never renders wallet addresses", () => {
    const address = "GDQP2KPQGKIHYJGXNUIYOMHARUARCA7DJT5FO2FFOOKY3B2WSQHG4W37";
    const { container } = render(
      <RecipientPaymentPreferenceStatusPanel
        preferences={[{ ...ready, id: address, isVerified: false }]}
      />,
    );
    expect(container.textContent).not.toContain(address);
  });

  it("gives each panel its own heading id", () => {
    render(
      <>
        <RecipientPaymentPreferenceStatusPanel preferences={[ready]} />
        <RecipientPaymentPreferenceStatusPanel preferences={[ready]} />
      </>,
    );
    const panels = screen.getAllByTestId("recipient-payment-preference-status-panel");
    expect(panels[0].getAttribute("aria-labelledby")).not.toBe(
      panels[1].getAttribute("aria-labelledby"),
    );
  });
});
