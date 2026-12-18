import type { Employee } from "@/types/models";
import { getIneligibilityReason } from "@/src/payroll/inactiveEmployees";

export interface EmployeeEligibilityStatusEvaluation {
  status: "valid" | "warning" | "invalid";
  eligibleCount: number;
  ineligibleCount: number;
  totalEmployees: number;
  summaryMessage: string;
  suspendedCount: number;
  inactiveCount: number;
  /** Roster entries that were not usable records. Counted only, never described. */
  malformedCount: number;
}

function isUsableEmployee(value: unknown): value is Employee {
  return typeof value === "object" && value !== null && typeof (value as Employee).id === "string";
}

/**
 * Evaluates payroll eligibility across a roster.
 *
 * Messages contain counts only. Names, salaries, addresses and commitments are
 * never placed in the result, so they cannot leak through the UI or logs.
 */
export function evaluateEmployeeEligibilityStatus(
  employees: Employee[]
): EmployeeEligibilityStatusEvaluation {
  const roster: unknown[] = Array.isArray(employees) ? employees : [];
  const evaluation: EmployeeEligibilityStatusEvaluation = {
    status: "valid",
    eligibleCount: 0,
    ineligibleCount: 0,
    totalEmployees: roster.length,
    summaryMessage: "",
    suspendedCount: 0,
    inactiveCount: 0,
    malformedCount: 0,
  };

  for (const entry of roster) {
    if (!isUsableEmployee(entry)) {
      evaluation.malformedCount++;
      continue;
    }
    const reason = getIneligibilityReason(entry);
    if (reason === "suspended") {
      evaluation.suspendedCount++;
      evaluation.ineligibleCount++;
    } else if (reason === "inactive") {
      evaluation.inactiveCount++;
      evaluation.ineligibleCount++;
    } else {
      evaluation.eligibleCount++;
    }
  }

  if (evaluation.malformedCount > 0) {
    // A roster with unreadable records cannot be confirmed as payroll-ready.
    evaluation.status = "invalid";
    evaluation.summaryMessage = `${evaluation.malformedCount} roster ${
      evaluation.malformedCount === 1 ? "record" : "records"
    } could not be checked. Review the roster before running payroll.`;
  } else if (evaluation.ineligibleCount > 0) {
    evaluation.status = "warning";
    evaluation.summaryMessage = `${evaluation.ineligibleCount} of ${evaluation.totalEmployees} employees are ineligible for payroll.`;
  } else if (evaluation.totalEmployees === 0) {
    evaluation.summaryMessage = "No employees found in the roster.";
  } else {
    evaluation.summaryMessage = "All employees are eligible for payroll.";
  }

  return evaluation;
}
