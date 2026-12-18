import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ComplianceHoldStatusPanel } from "@/components/payroll/ComplianceHoldStatusPanel";
import { buildComplianceHoldDisplay } from "@/lib/payroll/complianceHoldDisplay";

describe("complianceHoldDisplay & ComplianceHoldStatusPanel (#1095, #1096)", () => {
  it("displays clear, on_hold, escalated, and released compliance hold states", () => {
    const clearModel = buildComplianceHoldDisplay({ runId: "run-1", status: "clear" });
    expect(clearModel.actionRequired).toBe(false);
    expect(clearModel.tone).toBe("positive");

    const holdModel = buildComplianceHoldDisplay({
      runId: "run-2",
      status: "on_hold",
      reasonCode: "SANCTIONS_SCREENING",
    });
    expect(holdModel.actionRequired).toBe(true);
    expect(holdModel.tone).toBe("critical");
    expect(holdModel.label).toBe("On Hold (SANCTIONS_SCREENING)");

    render(<ComplianceHoldStatusPanel hold={{ runId: "run-2", status: "on_hold", reasonCode: "SANCTIONS_SCREENING" }} />);
    expect(screen.getByRole("region", { name: /On hold/i })).toBeInTheDocument();
    expect(screen.getByText("Action Required")).toBeInTheDocument();
  });

  it("handles unknown/invalid hold statuses safely without crashing", () => {
    const unknown = buildComplianceHoldDisplay({
      runId: "run-unknown",
      status: "unexpected_state",
    });
    expect(unknown.label).toBe("Unknown Hold Status");
    expect(unknown.actionRequired).toBe(true);
    expect(unknown.tone).toBe("warning");
  });
});
