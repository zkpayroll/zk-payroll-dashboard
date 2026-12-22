import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import {
  AssetDecimalPrecisionFeedback,
  getAssetDecimalPrecisionInputProps,
} from "@/components/payroll/AssetDecimalPrecisionFeedback";
import {
  validateAssetDecimalPrecision,
  validateStellarAmountPrecision,
} from "@/lib/assets/assetDecimalPrecisionValidation";
import PayrollCreatePage from "@/app/payroll/create/page";
import { useCompanyWarningsStore } from "@/stores/companyWarnings";

describe("AssetDecimalPrecisionFeedback (#1144)", () => {
  it("shows a success label and message for a valid amount", () => {
    render(
      <AssetDecimalPrecisionFeedback
        id="fb"
        result={validateStellarAmountPrecision("100.25", "USDC")}
      />,
    );
    const fb = screen.getByTestId("asset-decimal-precision-feedback");
    expect(fb).toHaveAttribute("id", "fb");
    expect(fb).toHaveAttribute("role", "status");
    expect(fb).toHaveAttribute("aria-live", "polite");
    expect(fb).toHaveAttribute("data-status", "valid");
    expect(fb).toHaveTextContent("Precision OK:");
    expect(fb).toHaveTextContent("USDC settles up to 7 decimal places.");
  });

  it("explains too many decimal places without echoing the amount", () => {
    render(
      <AssetDecimalPrecisionFeedback
        id="fb"
        result={validateStellarAmountPrecision("4821.123456789", "USDC")}
      />,
    );
    const fb = screen.getByTestId("asset-decimal-precision-feedback");
    expect(fb).toHaveAttribute("data-severity", "error");
    expect(fb).toHaveTextContent("Too many decimal places:");
    expect(fb).toHaveTextContent("Remove 2 digits after the decimal point.");
    expect(fb.textContent).not.toContain("4821");
  });

  it("shows a warning when asset precision is unavailable", () => {
    render(
      <AssetDecimalPrecisionFeedback
        id="fb"
        result={validateAssetDecimalPrecision("10", undefined, { assetCode: "USDC" })}
      />,
    );
    const fb = screen.getByTestId("asset-decimal-precision-feedback");
    expect(fb).toHaveAttribute("data-severity", "warning");
    expect(fb).toHaveTextContent("Precision unavailable:");
    expect(fb).toHaveTextContent("Select a supported asset or reload the asset details");
  });

  it.each([
    ["abc", "Invalid amount:"],
    ["-1", "Negative amount:"],
    ["0", "Zero amount:"],
    ["922337203685.4775808", "Amount too large:"],
  ])("labels %s as %s", (amount, label) => {
    render(
      <AssetDecimalPrecisionFeedback id="fb" result={validateStellarAmountPrecision(amount, "XLM")} />,
    );
    expect(screen.getByTestId("asset-decimal-precision-feedback")).toHaveTextContent(label);
  });

  it("keeps an empty live region in the DOM while there is no amount", () => {
    render(<AssetDecimalPrecisionFeedback id="fb" result={validateStellarAmountPrecision("", "XLM")} />);
    const fb = screen.getByTestId("asset-decimal-precision-feedback");
    expect(fb).toBeInTheDocument();
    expect(fb).toBeEmptyDOMElement();
  });

  it("can show the empty hint when hideWhenEmpty is false", () => {
    render(
      <AssetDecimalPrecisionFeedback
        id="fb"
        hideWhenEmpty={false}
        result={validateStellarAmountPrecision("", "XLM")}
      />,
    );
    expect(screen.getByTestId("asset-decimal-precision-feedback")).toHaveTextContent("No amount yet:");
  });

  describe("getAssetDecimalPrecisionInputProps", () => {
    it("marks the input invalid only for error severities", () => {
      expect(getAssetDecimalPrecisionInputProps(validateStellarAmountPrecision("1", "XLM"), "fb")).toEqual({
        "aria-invalid": undefined,
        "aria-describedby": "fb",
      });
      expect(
        getAssetDecimalPrecisionInputProps(validateStellarAmountPrecision("1.123456789", "XLM"), "fb")["aria-invalid"],
      ).toBe(true);
      expect(
        getAssetDecimalPrecisionInputProps(validateStellarAmountPrecision("1", ""), "fb")["aria-invalid"],
      ).toBeUndefined();
    });
  });
});

describe("Payroll create page — adjustment limit precision feedback (#1144)", () => {
  let sessionCalls = 0;

  beforeEach(() => {
    sessionCalls = 0;
    useCompanyWarningsStore.getState().setCompanyState({ isPaused: false });
    global.fetch = vi.fn(async () => {
      sessionCalls += 1;
      return { ok: true, status: 200, json: async () => ({ role: "operator" }) };
    }) as unknown as typeof fetch;
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function limitInput() {
    return screen.getByLabelText("Post-submission adjustment limit") as HTMLInputElement;
  }

  function fill(asset: string, limit: string) {
    fireEvent.change(screen.getByTestId("asset-symbol-input"), { target: { value: asset } });
    fireEvent.change(screen.getByLabelText(/External batch reference/i), {
      target: { value: `BATCH-${Math.random().toString(36).slice(2, 8).toUpperCase()}` },
    });
    fireEvent.change(limitInput(), { target: { value: limit } });
  }

  it("describes the limit input with the feedback and reports unavailable precision before an asset is chosen", () => {
    render(<PayrollCreatePage />);
    fireEvent.change(limitInput(), { target: { value: "10.5" } });

    const fb = screen.getByTestId("asset-decimal-precision-feedback");
    expect(limitInput().getAttribute("aria-describedby")).toContain(fb.id);
    expect(fb).toHaveAttribute("data-status", "precision_unavailable");
    expect(limitInput()).not.toHaveAttribute("aria-invalid");
  });

  it("flags too many decimals inline and blocks submission", async () => {
    render(<PayrollCreatePage />);
    fill("usdc", "10.123456789");

    const fb = screen.getByTestId("asset-decimal-precision-feedback");
    expect(fb).toHaveAttribute("data-status", "too_many_decimals");
    expect(fb).toHaveTextContent("USDC supports at most 7 decimal places");
    expect(limitInput()).toHaveAttribute("aria-invalid", "true");

    fireEvent.submit(screen.getByTestId("payroll-create-submit").closest("form") as HTMLFormElement);
    const error = await screen.findByTestId("payroll-create-error");
    expect(error).toHaveTextContent("Remove 2 digits after the decimal point.");
    expect(error.textContent).not.toContain("10.123456789");
    expect(screen.queryByTestId("payroll-create-success")).not.toBeInTheDocument();
  });

  it("accepts a limit at exactly 7 decimals", async () => {
    render(<PayrollCreatePage />);
    fill("XLM", "10.1234567");
    expect(screen.getByTestId("asset-decimal-precision-feedback")).toHaveAttribute("data-status", "valid");

    fireEvent.submit(screen.getByTestId("payroll-create-submit").closest("form") as HTMLFormElement);
    expect(await screen.findByTestId("payroll-create-success")).toBeInTheDocument();
    expect(sessionCalls).toBeGreaterThan(0);
  });

  it("allows an empty or zero limit", async () => {
    render(<PayrollCreatePage />);
    fill("XLM", "0");
    expect(screen.getByTestId("asset-decimal-precision-feedback")).toHaveAttribute("data-status", "valid");
    fireEvent.change(limitInput(), { target: { value: "" } });
    expect(screen.getByTestId("asset-decimal-precision-feedback")).toBeEmptyDOMElement();

    fireEvent.submit(screen.getByTestId("payroll-create-submit").closest("form") as HTMLFormElement);
    expect(await screen.findByTestId("payroll-create-success")).toBeInTheDocument();
  });
});
