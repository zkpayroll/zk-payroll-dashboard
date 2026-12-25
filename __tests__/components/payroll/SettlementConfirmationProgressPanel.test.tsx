import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { SettlementConfirmationProgressPanel } from "@/components/payroll/SettlementConfirmationProgressPanel";

describe("SettlementConfirmationProgressPanel", () => {
  const NOW = 1_750_000_000_000;
  const ONE_SECOND = 1_000;
  const ONE_MINUTE = 60_000;

  describe("rendering — basic display", () => {
    it("renders the panel with heading and batch ID", () => {
      render(
        <SettlementConfirmationProgressPanel
          input={{
            batchId: "batch_001",
            now: NOW,
          }}
        />,
      );

      expect(screen.getByRole("region")).toBeInTheDocument();
      expect(
        screen.getByText("Settlement Confirmation Progress"),
      ).toBeInTheDocument();
      expect(screen.getByText(/batch_001/)).toBeInTheDocument();
    });

    it("renders progress bar with percentage", () => {
      render(
        <SettlementConfirmationProgressPanel
          input={{
            batchId: "batch_progress_bar",
            currentStage: "in_flight",
            submittedAt: NOW - 10 * ONE_SECOND,
            now: NOW,
          }}
        />,
      );

      const progressBar = screen.getByRole("progressbar");
      expect(progressBar).toHaveAttribute("aria-valuenow", "40");
      expect(screen.getByTestId("settlement-progress-badge")).toHaveTextContent(
        "40%",
      );
    });

    it("renders current stage message", () => {
      render(
        <SettlementConfirmationProgressPanel
          input={{
            batchId: "batch_msg",
            currentStage: "submitted",
            submittedAt: NOW - 5 * ONE_SECOND,
            now: NOW,
          }}
        />,
      );

      expect(
        screen.getByTestId("settlement-current-stage-message"),
      ).toHaveTextContent("settlement has been submitted");
    });

    it("renders next action guidance", () => {
      render(
        <SettlementConfirmationProgressPanel
          input={{
            batchId: "batch_action",
            currentStage: "pending_submission",
            now: NOW,
          }}
        />,
      );

      expect(screen.getByTestId("settlement-next-action")).toHaveTextContent(
        "submit the settlement",
      );
    });
  });

  describe("rendering — stage timeline", () => {
    it("renders all stages in timeline", () => {
      render(
        <SettlementConfirmationProgressPanel
          input={{
            batchId: "batch_timeline",
            currentStage: "reconciling",
            submittedAt: NOW - ONE_MINUTE,
            confirmedAt: NOW - 30 * ONE_SECOND,
            reconciliationStartedAt: NOW - 10 * ONE_SECOND,
            now: NOW,
          }}
        />,
      );

      expect(screen.getByText("Progress Timeline")).toBeInTheDocument();
      expect(
        screen.getByTestId("settlement-stage-dot-pending_submission"),
      ).toBeInTheDocument();
      expect(
        screen.getByTestId("settlement-stage-dot-submitted"),
      ).toBeInTheDocument();
      expect(
        screen.getByTestId("settlement-stage-dot-in_flight"),
      ).toBeInTheDocument();
      expect(
        screen.getByTestId("settlement-stage-dot-confirmed_on_chain"),
      ).toBeInTheDocument();
      expect(
        screen.getByTestId("settlement-stage-dot-reconciling"),
      ).toBeInTheDocument();
    });

    it("marks reached stages as visually distinct", () => {
      const { container } = render(
        <SettlementConfirmationProgressPanel
          input={{
            batchId: "batch_reached",
            currentStage: "in_flight",
            submittedAt: NOW - 10 * ONE_SECOND,
            now: NOW,
          }}
        />,
      );

      const submittedDot = screen.getByTestId("settlement-stage-dot-submitted");
      const reconcilingDot = screen.getByTestId(
        "settlement-stage-dot-reconciling",
      );

      expect(submittedDot.className).toContain("bg-");
      expect(reconcilingDot.className).toContain("bg-gray-100");
    });
  });

  describe("rendering — timing information", () => {
    it("displays elapsed time when submission has started", () => {
      render(
        <SettlementConfirmationProgressPanel
          input={{
            batchId: "batch_elapsed",
            currentStage: "in_flight",
            submittedAt: NOW - 30 * ONE_SECOND,
            now: NOW,
          }}
        />,
      );

      expect(screen.getByText(/Elapsed:/)).toBeInTheDocument();
      expect(screen.getByText(/30s/)).toBeInTheDocument();
    });

    it("displays estimated remaining time for non-terminal stages", () => {
      render(
        <SettlementConfirmationProgressPanel
          input={{
            batchId: "batch_remaining",
            currentStage: "submitted",
            submittedAt: NOW - 5 * ONE_SECOND,
            now: NOW,
          }}
        />,
      );

      expect(screen.getByText(/Est\. remaining:/)).toBeInTheDocument();
    });

    it("does not display remaining time for terminal stages", () => {
      const { container } = render(
        <SettlementConfirmationProgressPanel
          input={{
            batchId: "batch_terminal",
            currentStage: "reconciliation_complete",
            reconciliationCompletedAt: NOW - 2 * ONE_SECOND,
            now: NOW,
          }}
        />,
      );

      expect(container.textContent).not.toContain("Est. remaining");
    });
  });

  describe("rendering — severity styling", () => {
    it("applies info styling for in-flight stages", () => {
      const { container } = render(
        <SettlementConfirmationProgressPanel
          input={{
            batchId: "batch_info",
            currentStage: "submitted",
            submittedAt: NOW - 5 * ONE_SECOND,
            now: NOW,
          }}
        />,
      );

      const panel = container.querySelector("[data-severity='info']");
      expect(panel).toBeInTheDocument();
    });

    it("applies warning styling for reconciling stage", () => {
      const { container } = render(
        <SettlementConfirmationProgressPanel
          input={{
            batchId: "batch_warning",
            currentStage: "reconciling",
            reconciliationStartedAt: NOW - 10 * ONE_SECOND,
            now: NOW,
          }}
        />,
      );

      const panel = container.querySelector("[data-severity='warning']");
      expect(panel).toBeInTheDocument();
    });

    it("applies success styling for reconciliation_complete", () => {
      const { container } = render(
        <SettlementConfirmationProgressPanel
          input={{
            batchId: "batch_success",
            currentStage: "reconciliation_complete",
            reconciliationCompletedAt: NOW - 2 * ONE_SECOND,
            now: NOW,
          }}
        />,
      );

      const panel = container.querySelector("[data-severity='success']");
      expect(panel).toBeInTheDocument();
    });

    it("applies error styling for settlement_failed", () => {
      const { container } = render(
        <SettlementConfirmationProgressPanel
          input={{
            batchId: "batch_error",
            currentStage: "settlement_failed",
            submittedAt: NOW - 10 * ONE_SECOND,
            now: NOW,
          }}
        />,
      );

      const panel = container.querySelector("[data-severity='error']");
      expect(panel).toBeInTheDocument();
    });
  });

  describe("rendering — progress messages", () => {
    it("displays payment confirmation count when available", () => {
      render(
        <SettlementConfirmationProgressPanel
          input={{
            batchId: "batch_payments",
            currentStage: "confirmed_on_chain",
            paymentCount: 150,
            confirmedPaymentCount: 150,
            confirmedAt: NOW - 5 * ONE_SECOND,
            now: NOW,
          }}
        />,
      );

      expect(
        screen.getByTestId("settlement-current-stage-message"),
      ).toHaveTextContent("150 of 150 payments");
    });

    it("displays summary with progress percentage", () => {
      render(
        <SettlementConfirmationProgressPanel
          input={{
            batchId: "batch_pct",
            currentStage: "in_flight",
            submittedAt: NOW - 10 * ONE_SECOND,
            now: NOW,
          }}
        />,
      );

      expect(screen.getByText(/40% complete/)).toBeInTheDocument();
    });
  });

  describe("rendering — privacy notice", () => {
    it("displays privacy safety notice", () => {
      render(
        <SettlementConfirmationProgressPanel
          input={{
            batchId: "batch_privacy",
            now: NOW,
          }}
        />,
      );

      expect(
        screen.getByText(
          /Privacy safe.*no salary.*employee.*proof data exposed/,
        ),
      ).toBeInTheDocument();
    });
  });

  describe("rendering — accessibility", () => {
    it("uses appropriate ARIA roles", () => {
      render(
        <SettlementConfirmationProgressPanel
          input={{
            batchId: "batch_a11y",
            currentStage: "reconciling",
            now: NOW,
          }}
        />,
      );

      expect(screen.getByRole("region")).toBeInTheDocument();
      expect(screen.getByRole("progressbar")).toBeInTheDocument();
    });

    it("sets progress bar attributes correctly", () => {
      render(
        <SettlementConfirmationProgressPanel
          input={{
            batchId: "batch_a11y_progress",
            currentStage: "in_flight",
            submittedAt: NOW - 10 * ONE_SECOND,
            now: NOW,
          }}
        />,
      );

      const progressBar = screen.getByRole("progressbar");
      expect(progressBar).toHaveAttribute("aria-valuenow", "40");
      expect(progressBar).toHaveAttribute("aria-valuemin", "0");
      expect(progressBar).toHaveAttribute("aria-valuemax", "100");
    });

    it("uses labelledby for heading association", () => {
      const { container } = render(
        <SettlementConfirmationProgressPanel
          input={{
            batchId: "batch_a11y_heading",
            now: NOW,
          }}
        />,
      );

      const section = container.querySelector(
        '[aria-labelledby="settlement-progress-heading"]',
      );
      expect(section).toBeInTheDocument();
    });
  });

  describe("rendering — optional CSS class", () => {
    it("applies custom className", () => {
      const { container } = render(
        <SettlementConfirmationProgressPanel
          input={{
            batchId: "batch_custom",
            now: NOW,
          }}
          className="custom-class-123"
        />,
      );

      const section = container.querySelector(
        "[data-testid='settlement-confirmation-progress-panel']",
      );
      expect(section).toHaveClass("custom-class-123");
    });
  });

  describe("rendering — stage data attributes", () => {
    it("sets stage data attributes for testing/debugging", () => {
      const { container } = render(
        <SettlementConfirmationProgressPanel
          input={{
            batchId: "batch_data",
            currentStage: "reconciling",
            now: NOW,
          }}
        />,
      );

      const panel = container.querySelector(
        "[data-testid='settlement-confirmation-progress-panel']",
      );
      expect(panel).toHaveAttribute("data-stage", "reconciling");
      expect(panel).toHaveAttribute("data-severity", "warning");
      expect(panel).toHaveAttribute("data-progress", "85");
    });
  });

  describe("rendering — null/undefined input", () => {
    it("renders safely with undefined input", () => {
      const { container } = render(
        <SettlementConfirmationProgressPanel input={undefined} />,
      );

      expect(
        container.querySelector(
          "[data-testid='settlement-confirmation-progress-panel']",
        ),
      ).toBeInTheDocument();
      expect(screen.getByText(/unknown-batch/)).toBeInTheDocument();
      expect(screen.getByText(/10% complete/)).toBeInTheDocument();
    });

    it("renders safely with null input", () => {
      const { container } = render(
        <SettlementConfirmationProgressPanel input={null} />,
      );

      expect(
        container.querySelector(
          "[data-testid='settlement-confirmation-progress-panel']",
        ),
      ).toBeInTheDocument();
      expect(screen.getByText(/unknown-batch/)).toBeInTheDocument();
    });
  });

  describe("#1141 — unavailable state and callbacks", () => {
    it("shows a warning and a do-not-resubmit action for an unrecognized stage", () => {
      render(
        <SettlementConfirmationProgressPanel
          input={{ batchId: "batch_unknown", currentStage: "on_hold", now: NOW }}
        />,
      );
      const panel = screen.getByTestId("settlement-confirmation-progress-panel");
      expect(panel).toHaveAttribute("data-severity", "warning");
      expect(panel).toHaveAttribute("data-stage-recognized", "false");
      expect(screen.getByTestId("settlement-current-stage-message")).toHaveTextContent(
        /not recognized/,
      );
      expect(screen.getByTestId("settlement-next-action")).toHaveTextContent(/Do not resubmit/);
      expect(screen.queryByText(/Confirm Payroll Run/)).not.toBeInTheDocument();
      expect(screen.queryByText(/on_hold/)).not.toBeInTheDocument();
    });

    it("calls onProgressChange once per stage, including terminal stages", () => {
      const onProgressChange = vi.fn();
      const { rerender } = render(
        <SettlementConfirmationProgressPanel
          input={{ batchId: "batch_cb", currentStage: "submitted", now: NOW }}
          onProgressChange={onProgressChange}
        />,
      );
      expect(onProgressChange).toHaveBeenCalledTimes(1);
      expect(onProgressChange).toHaveBeenLastCalledWith("submitted");

      rerender(
        <SettlementConfirmationProgressPanel
          input={{ batchId: "batch_cb", currentStage: "submitted", now: NOW + ONE_SECOND }}
          onProgressChange={onProgressChange}
        />,
      );
      expect(onProgressChange).toHaveBeenCalledTimes(1);

      rerender(
        <SettlementConfirmationProgressPanel
          input={{ batchId: "batch_cb", currentStage: "failed", now: NOW + ONE_MINUTE }}
          onProgressChange={onProgressChange}
        />,
      );
      expect(onProgressChange).toHaveBeenCalledTimes(2);
      expect(onProgressChange).toHaveBeenLastCalledWith("settlement_failed");
      expect(screen.getByRole("alert")).toBeInTheDocument();
    });

    it("does not show elapsed time for a submission time in the future", () => {
      render(
        <SettlementConfirmationProgressPanel
          input={{
            batchId: "batch_skew",
            currentStage: "submitted",
            submittedAt: NOW + ONE_MINUTE,
            now: NOW,
          }}
        />,
      );
      expect(screen.queryByText(/Elapsed:/)).not.toBeInTheDocument();
    });
  });
});
