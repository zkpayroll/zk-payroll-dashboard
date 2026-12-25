import React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { AdjustmentPreviewResultPanel } from "@/components/payroll/AdjustmentPreviewResultPanel";
import { buildAdjustmentPreviewResult } from "@/lib/payroll/adjustmentPreviewResult";
import { MOCK_AMENDMENTS } from "@/lib/sdk/amendments";

const ready = () => buildAdjustmentPreviewResult({ amendment: MOCK_AMENDMENTS[0] });
const blocked = () => buildAdjustmentPreviewResult({ amendment: { ...MOCK_AMENDMENTS[0], isStale: true, reason: "" } });
const late = () =>
  buildAdjustmentPreviewResult({
    amendment: MOCK_AMENDMENTS[0],
    periodClosedAt: "2025-03-01T00:00:00Z",
    requestedAt: "2025-03-02T03:00:00Z",
    latePolicy: { executionGracePeriodHours: 24 },
  });

describe("AdjustmentPreviewResultPanel", () => {
  it("shows a ready preview with its safe metadata", () => {
    render(<AdjustmentPreviewResultPanel result={ready()} />);
    expect(screen.getByTestId("adjustment-preview-status")).toHaveTextContent("Ready to submit");
    expect(screen.getByTestId("adjustment-preview-summary")).toHaveTextContent("No issues found");
    expect(screen.getByText("Employee #1")).toBeInTheDocument();
    expect(screen.getByText("2025-03")).toBeInTheDocument();
    expect(screen.getByText("USDC")).toBeInTheDocument();
    expect(screen.getByText("v2 → v3")).toBeInTheDocument();
    expect(screen.getByTestId("adjustment-preview-no-findings")).toBeInTheDocument();
    expect(screen.getByTestId("adjustment-preview-result")).toHaveAttribute("data-status", "ready");
  });

  it("lists findings with their severity and next step, errors first", () => {
    render(<AdjustmentPreviewResultPanel result={blocked()} />);
    expect(screen.getByTestId("adjustment-preview-status")).toHaveTextContent("Blocked");
    const items = screen.getByTestId("adjustment-preview-findings").querySelectorAll("li");
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveAttribute("data-severity", "error");
    expect(items[0]).toHaveTextContent("Error:");
    expect(items[0]).toHaveTextContent("Next step:");
    expect(items[1]).toHaveAttribute("data-severity", "info");
    expect(items[1]).toHaveTextContent("Note:");
  });

  it("shows the review tier and lateness for an escalated preview", () => {
    render(<AdjustmentPreviewResultPanel result={late()} />);
    expect(screen.getByTestId("adjustment-preview-status")).toHaveTextContent("Needs attention");
    expect(screen.getByText("Senior Review Required (3h late)")).toBeInTheDocument();
  });

  it("does not show a review tier row when none is required", () => {
    render(
      <AdjustmentPreviewResultPanel
        result={buildAdjustmentPreviewResult({
          amendment: MOCK_AMENDMENTS[0],
          periodClosedAt: "2025-03-01T00:00:00Z",
          requestedAt: "2025-03-01T01:00:00Z",
          latePolicy: { executionGracePeriodHours: 24 },
        })}
      />,
    );
    expect(screen.queryByText("Review required")).not.toBeInTheDocument();
  });

  describe("submit action", () => {
    it("submits a ready preview with its amendment id", () => {
      const onSubmit = vi.fn();
      render(<AdjustmentPreviewResultPanel result={ready()} onSubmit={onSubmit} />);
      fireEvent.click(screen.getByRole("button", { name: "Submit adjustment" }));
      expect(onSubmit).toHaveBeenCalledWith("amd_valid_001");
    });

    it("still allows a preview that only has warnings", () => {
      const onSubmit = vi.fn();
      render(<AdjustmentPreviewResultPanel result={late()} onSubmit={onSubmit} />);
      fireEvent.click(screen.getByRole("button", { name: "Submit adjustment" }));
      expect(onSubmit).toHaveBeenCalledTimes(1);
    });

    it("disables submit for a blocked preview", () => {
      const onSubmit = vi.fn();
      render(<AdjustmentPreviewResultPanel result={blocked()} onSubmit={onSubmit} />);
      const button = screen.getByRole("button", { name: "Submit adjustment" });
      expect(button).toBeDisabled();
      fireEvent.click(button);
      expect(onSubmit).not.toHaveBeenCalled();
    });

    it("renders no button when there is no handler", () => {
      render(<AdjustmentPreviewResultPanel result={ready()} />);
      expect(screen.queryByRole("button")).not.toBeInTheDocument();
    });
  });

  describe("untrusted input", () => {
    it.each([null, undefined, "text", 5, {}, []])("shows a generic notice for %j", (value) => {
      render(<AdjustmentPreviewResultPanel result={value} />);
      expect(screen.getByTestId("adjustment-preview-unavailable")).toHaveAttribute("role", "alert");
      expect(screen.queryByTestId("adjustment-preview-result")).not.toBeInTheDocument();
    });

    it("rejects an inconsistent result rather than showing a misleading badge", () => {
      const tampered = { ...blocked(), status: "ready", canSubmit: true };
      render(<AdjustmentPreviewResultPanel result={tampered} onSubmit={vi.fn()} />);
      expect(screen.getByTestId("adjustment-preview-unavailable")).toBeInTheDocument();
      expect(screen.queryByText("Ready to submit")).not.toBeInTheDocument();
      expect(screen.queryByRole("button")).not.toBeInTheDocument();
    });

    it("renders none of a leaking result, nor the reason it was rejected", () => {
      const leak = "S" + "C".repeat(55);
      const tampered = { ...ready(), summary: `salary ${leak}`, salary: "98765.43" };
      const { container } = render(<AdjustmentPreviewResultPanel result={tampered} />);
      expect(screen.getByTestId("adjustment-preview-unavailable")).toBeInTheDocument();
      expect(container.textContent).not.toContain(leak);
      expect(container.textContent).not.toContain("98765");
      expect(container.textContent).not.toContain("salary");
    });

    it("does not log while rendering good or bad results", () => {
      const spies = (["log", "info", "warn", "error", "debug"] as const).map((m) => vi.spyOn(console, m));
      render(<AdjustmentPreviewResultPanel result={blocked()} />);
      render(<AdjustmentPreviewResultPanel result={{ salary: 1 }} />);
      for (const spy of spies) {
        expect(spy).not.toHaveBeenCalled();
        spy.mockRestore();
      }
    });
  });

  it("exposes a labelled region and conveys status in text, not colour alone", () => {
    render(<AdjustmentPreviewResultPanel result={blocked()} />);
    expect(screen.getByRole("region", { name: "Payroll adjustment preview" })).toBeInTheDocument();
    expect(screen.getByTestId("adjustment-preview-status").textContent).toBe("Blocked");
  });

  it("never prints the full commitment hashes", () => {
    const { container } = render(<AdjustmentPreviewResultPanel result={ready()} />);
    expect(container.textContent).not.toContain(MOCK_AMENDMENTS[0].previousCommitment);
    expect(container.textContent).not.toContain(MOCK_AMENDMENTS[0].nextCommitment);
  });
});
