import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import DashboardEmployeeEligibilityStatusCheck from "@/components/features/dashboard/DashboardEmployeeEligibilityStatusCheck";
import { evaluateEmployeeEligibilityStatus } from "@/lib/employees/employeeEligibilityStatus";
import type { Employee } from "@/types/models";

function makeEmployee(overrides: Partial<Employee> = {}): Employee {
  return {
    id: "e-1",
    address: "G...",
    name: "Test Employee",
    salary: 1000,
    salaryCommitment: "commit-1",
    isActive: true,
    status: "active",
    onboardingStatus: "completed",
    startDate: new Date().toISOString(),
    lifecycleStatus: "active",
    ...overrides,
  } as Employee;
}

describe("DashboardEmployeeEligibilityStatusCheck", () => {
  it("reports ready when all employees are eligible", () => {
    render(<DashboardEmployeeEligibilityStatusCheck employees={[makeEmployee()]} />);

    const section = screen.getByTestId("dashboard-employee-eligibility");
    expect(section).toHaveAttribute("data-status", "valid");
    expect(screen.getByText(/All employees are eligible for payroll/i)).toBeInTheDocument();
  });

  it("reports notice when there are ineligible employees", () => {
    const inactiveEmployee = makeEmployee({
      id: "e-2",
      isActive: false,
      status: "inactive",
      lifecycleStatus: "offboarded",
    });
    
    const suspendedEmployee = makeEmployee({
      id: "e-3",
      isActive: true,
      status: "active",
      lifecycleStatus: "suspended",
    });

    render(<DashboardEmployeeEligibilityStatusCheck employees={[makeEmployee(), inactiveEmployee, suspendedEmployee]} />);

    const section = screen.getByTestId("dashboard-employee-eligibility");
    expect(section).toHaveAttribute("data-status", "warning");
    expect(screen.getByText(/2 of 3 employees are ineligible for payroll/i)).toBeInTheDocument();
    expect(screen.getByText(/1 employee is inactive/i)).toBeInTheDocument();
    expect(screen.getByText(/1 employee is suspended/i)).toBeInTheDocument();
  });

  it("handles empty employee list safely", () => {
    render(<DashboardEmployeeEligibilityStatusCheck employees={[]} />);

    const section = screen.getByTestId("dashboard-employee-eligibility");
    expect(section).toHaveAttribute("data-status", "valid");
    expect(screen.getByText(/No employees found in the roster/i)).toBeInTheDocument();
  });

  it("renders mock data correctly when undefined is passed", () => {
    render(<DashboardEmployeeEligibilityStatusCheck employees={undefined} />);
    const section = screen.getByTestId("dashboard-employee-eligibility");
    expect(section).toHaveAttribute("data-status", "warning");
    expect(screen.getByText(/1 of 2 employees are ineligible for payroll/i)).toBeInTheDocument();
  });
});

describe("evaluateEmployeeEligibilityStatus", () => {
  it("returns valid for eligible employees", () => {
    const result = evaluateEmployeeEligibilityStatus([makeEmployee()]);
    expect(result.status).toBe("valid");
    expect(result.eligibleCount).toBe(1);
    expect(result.ineligibleCount).toBe(0);
  });

  it("returns warning for ineligible employees", () => {
    const result = evaluateEmployeeEligibilityStatus([
      makeEmployee(),
      makeEmployee({ isActive: false, status: "inactive" })
    ]);
    expect(result.status).toBe("warning");
    expect(result.ineligibleCount).toBe(1);
    expect(result.inactiveCount).toBe(1);
  });
});

describe("evaluateEmployeeEligibilityStatus — edge cases", () => {
  it("counts suspended and inactive separately and never double counts one employee", () => {
    const result = evaluateEmployeeEligibilityStatus([
      makeEmployee({ isActive: false, status: "inactive", lifecycleStatus: "suspended" }),
    ]);
    expect(result.ineligibleCount).toBe(1);
    expect(result.ineligibleCount).toBe(result.suspendedCount + result.inactiveCount);
  });

  it("treats a non-array roster as empty instead of throwing", () => {
    const result = evaluateEmployeeEligibilityStatus(null as unknown as Employee[]);
    expect(result.status).toBe("valid");
    expect(result.totalEmployees).toBe(0);
  });

  it("flags malformed records as invalid and counts them without describing them", () => {
    const result = evaluateEmployeeEligibilityStatus([
      makeEmployee(),
      null as unknown as Employee,
      { name: "Secret Name", salary: 9999 } as unknown as Employee,
    ]);
    expect(result.status).toBe("invalid");
    expect(result.malformedCount).toBe(2);
    expect(result.eligibleCount).toBe(1);
    expect(result.summaryMessage).not.toMatch(/Secret|9999/);
  });

  it("keeps employee names and salaries out of the rendered summary", () => {
    render(
      <DashboardEmployeeEligibilityStatusCheck
        employees={[makeEmployee({ name: "Amara Diallo", salary: 4242, isActive: false, status: "inactive" })]}
      />
    );
    const section = screen.getByTestId("dashboard-employee-eligibility");
    expect(section.textContent).not.toMatch(/Amara|4242/);
  });

  it("shows a notice for malformed records in the rendered component", () => {
    render(<DashboardEmployeeEligibilityStatusCheck employees={[null as unknown as Employee]} />);
    expect(screen.getByTestId("dashboard-employee-eligibility")).toHaveAttribute("data-status", "invalid");
    expect(screen.getByText(/1 record could not be checked/i)).toBeInTheDocument();
  });
});
