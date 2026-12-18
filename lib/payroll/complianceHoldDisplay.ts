/**
 * Display model and operational guidance for compliance hold status.
 * Safely handles invalid/unknown states and never exposes private payroll data.
 */

export interface ComplianceHoldDisplayModel {
  label: string;
  tone: "positive" | "warning" | "critical" | "neutral";
  actionRequired: boolean;
  guidance: string;
  ariaLabel: string;
}

export interface ComplianceHoldDisplayInput {
  runId: string;
  status: string;
  reasonCode?: string;
}

export function buildComplianceHoldDisplay(
  input: ComplianceHoldDisplayInput,
): ComplianceHoldDisplayModel {
  switch (input.status) {
    case "clear":
      return {
        label: "Compliance Clear",
        tone: "positive",
        actionRequired: false,
        guidance: "No compliance hold is active on this payroll run.",
        ariaLabel: `Compliance status for ${input.runId}: Clear`,
      };
    case "pending_review":
      return {
        label: "Pending Compliance Review",
        tone: "warning",
        actionRequired: true,
        guidance: "Execution is paused until a compliance reviewer completes sign-off.",
        ariaLabel: `Compliance status for ${input.runId}: Pending review`,
      };
    case "on_hold":
      return {
        label: input.reasonCode ? `On Hold (${input.reasonCode})` : "On Compliance Hold",
        tone: "critical",
        actionRequired: true,
        guidance: "Payroll execution is blocked. Resolve the compliance hold before retrying.",
        ariaLabel: `Compliance status for ${input.runId}: On hold`,
      };
    case "escalated":
      return {
        label: input.reasonCode ? `Escalated (${input.reasonCode})` : "Escalated Hold",
        tone: "critical",
        actionRequired: true,
        guidance: "Escalated compliance hold requires administrator resolution.",
        ariaLabel: `Compliance status for ${input.runId}: Escalated`,
      };
    case "released":
      return {
        label: "Hold Released",
        tone: "positive",
        actionRequired: false,
        guidance: "Compliance hold has been released; run may proceed to execution.",
        ariaLabel: `Compliance status for ${input.runId}: Released`,
      };
    default:
      return {
        label: "Unknown Hold Status",
        tone: "warning",
        actionRequired: true,
        guidance: "Unrecognized compliance state. Verify hold status before executing payroll.",
        ariaLabel: `Compliance status for ${input.runId}: Unknown`,
      };
  }
}
