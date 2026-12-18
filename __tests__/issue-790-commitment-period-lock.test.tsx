import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import {
  evaluateEmployeeCommitmentEditLock,
  reviewCommitmentReplacement,
} from "@/lib/employees/commitmentReplacementReview";
import { CommitmentReplacementDialog } from "@/components/features/employees/CommitmentReplacementDialog";
import EmployeeDetailPageContent from "@/components/features/employees/EmployeeDetailPageContent";
import { usePeriodCloseStore } from "@/stores/periodClose";
import { MOCK_EMPLOYEES, MOCK_PAYROLL_RUNS } from "@/lib/api/mockData";
import type { Employee, PayrollRun } from "@/types/models";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

const sampleEmployee: Employee = {
  id: "emp_790",
  name: "Dana Engineer",
  email: "dana@example.com",
  address: "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF",
  salary: 12000,
  salaryCommitment: "0x1111111111111111",
  isActive: true,
  startDate: "2026-01-01T00:00:00Z",
};

const sampleRuns: PayrollRun[] = [
  {
    id: "run_open_1",
    companyId: "company_001",
    timestamp: "2026-05-01T00:00:00Z",
    proof: "0xproof1",
    employeeIds: ["emp_790"],
    status: "pending",
    totalAmount: 12000,
    employeeCount: 1,
    createdAt: "2026-05-01T00:00:00Z",
  },
  {
    id: "run_closed_1",
    companyId: "company_001",
    timestamp: "2026-04-01T00:00:00Z",
    proof: "0xproof2",
    employeeIds: ["emp_790"],
    status: "verified",
    totalAmount: 12000,
    employeeCount: 1,
    createdAt: "2026-04-01T00:00:00Z",
  },
  {
    id: "run_other_closed",
    companyId: "company_001",
    timestamp: "2026-04-01T00:00:00Z",
    proof: "0xproof3",
    employeeIds: ["emp_other"],
    status: "verified",
    totalAmount: 9000,
    employeeCount: 1,
    createdAt: "2026-04-01T00:00:00Z",
  },
];

describe("Issue #790 — Lock commitment editing once a pay period closes", () => {
  beforeEach(() => {
    usePeriodCloseStore.setState({ closedPayrollRunIds: [] });
  });

  describe("evaluateEmployeeCommitmentEditLock", () => {
    it("allows editing when no pay period containing the employee is closed", () => {
      const lock = evaluateEmployeeCommitmentEditLock("emp_790", sampleRuns, []);
      expect(lock.isLocked).toBe(false);
      expect(lock.lockedRunIds).toEqual([]);
      expect(lock.reason).toBeNull();
    });

    it("locks editing when a pay period containing the employee is closed without leaking salary", () => {
      const lock = evaluateEmployeeCommitmentEditLock("emp_790", sampleRuns, ["run_closed_1"]);
      expect(lock.isLocked).toBe(true);
      expect(lock.lockedRunIds).toEqual(["run_closed_1"]);
      expect(lock.reason).toContain("run_closed_1");
      expect(lock.reason).not.toContain("12000");
      expect(lock.reason).not.toContain("dana@example.com");
    });

    it("boundary: does not lock when only another employee's pay period is closed", () => {
      const lock = evaluateEmployeeCommitmentEditLock("emp_790", sampleRuns, ["run_other_closed"]);
      expect(lock.isLocked).toBe(false);
      expect(lock.lockedRunIds).toEqual([]);
    });
  });

  describe("reviewCommitmentReplacement", () => {
    it("succeeds when pay period is open", () => {
      const result = reviewCommitmentReplacement({
        employee: sampleEmployee,
        nextCommitment: "0x2222222222222222",
        isPayPeriodClosed: false,
      });
      expect(result.ok).toBe(true);
    });

    it("rejects with PAY_PERIOD_CLOSED when pay period is closed", () => {
      const result = reviewCommitmentReplacement({
        employee: sampleEmployee,
        nextCommitment: "0x2222222222222222",
        isPayPeriodClosed: true,
        closedPeriodRunIds: ["run_closed_1"],
      });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe("PAY_PERIOD_CLOSED");
        expect(result.error.message).toContain("run_closed_1");
        expect(result.error.message).not.toContain("12000");
      }
    });
  });

  describe("CommitmentReplacementDialog & EmployeeDetailPageContent", () => {
    it("disables confirmation button in CommitmentReplacementDialog when pay period is closed", () => {
      render(
        <CommitmentReplacementDialog
          isOpen={true}
          employee={sampleEmployee}
          nextCommitment="0x2222222222222222"
          isPayPeriodClosed={true}
          closedPeriodRunIds={["run_closed_1"]}
          onCancel={vi.fn()}
          onConfirmed={vi.fn()}
        />,
      );

      expect(screen.getByTestId("commitment-replacement-error")).toHaveTextContent("PAY_PERIOD_CLOSED");
      expect(screen.getByRole("button", { name: "Confirm Replacement" })).toBeDisabled();
    });

    it("locks Replace Commitment button and shows lock banner on EmployeeDetailPageContent when period closes", () => {
      const targetEmployee = MOCK_EMPLOYEES[0];
      const employeeRun = MOCK_PAYROLL_RUNS.find((run) =>
        run.employeeIds.includes(targetEmployee.id),
      );
      expect(employeeRun).toBeDefined();

      usePeriodCloseStore.setState({ closedPayrollRunIds: [employeeRun!.id] });

      render(<EmployeeDetailPageContent employeeId={targetEmployee.id} />);

      expect(screen.getByTestId("commitment-period-lock-banner")).toBeInTheDocument();
      expect(screen.getByTestId("open-commitment-replacement")).toBeDisabled();
    });
  });
});
