import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Users,
  Loader2,
  Clock,
  Shield,
  FileText,
  Circle,
  CheckCircle2,
  XCircle,
  RefreshCcw,
  RotateCcw,
  Lock,
} from "lucide-react";
import { useEmployeeStore } from "@/stores/employees";
import { usePeriodCloseStore } from "@/stores/periodClose";
import { MOCK_EMPLOYEES, MOCK_PAYROLL_RUNS } from "@/lib/api/mockData";
import type { Employee } from "@/types";
import { evaluateEmployeeCommitmentEditLock } from "@/lib/employees/commitmentReplacementReview";
import {
  buildCommitmentVersionHistory,
  type SalaryCommitmentVersion,
} from "@/lib/employees/salaryCommitmentVersionRecovery";
import EmptyState from "@/components/ui/EmptyState";
import EmployeeAuditSidebar from "./EmployeeAuditSidebar";
import { CommitmentReplacementDialog } from "./CommitmentReplacementDialog";
import { SalaryCommitmentVersionWarning } from "./SalaryCommitmentVersionWarning";
import { CommitmentVersionRecoveryDialog } from "./CommitmentVersionRecoveryDialog";

function deriveStatus(e: Employee): "active" | "inactive" | "pending" {
  if (e.status) return e.status;
  if (!e.isActive) return "inactive";
  if (!e.lastPayment) return "pending";
  return "active";
}

const STATUS_BADGE: Record<string, string> = {
  active: "bg-green-100 text-green-800",
  inactive: "bg-gray-100 text-gray-600",
  pending: "bg-yellow-100 text-yellow-800",
};

const PAYROLL_STATUS_ICON: Record<string, typeof CheckCircle2> = {
  verified: CheckCircle2,
  pending: Clock,
  failed: XCircle,
};

const PAYROLL_STATUS_COLOR: Record<string, string> = {
  verified: "text-green-600",
  pending: "text-yellow-600",
  failed: "text-red-600",
};

function EmployeeDetailPageContent({ employeeId }: { employeeId: string }) {
  const router = useRouter();
  const { employees: storedEmployees, isLoading, commitmentReplacementLog } = useEmployeeStore();
  const closedPayrollRunIds = usePeriodCloseStore((s) => s.closedPayrollRunIds);
  const [isReplacementDialogOpen, setIsReplacementDialogOpen] = useState(false);
  const [pendingCommitment, setPendingCommitment] = useState("");
  const [isRecoveryDialogOpen, setIsRecoveryDialogOpen] = useState(false);
  const [selectedRecoveryVersion, setSelectedRecoveryVersion] = useState<SalaryCommitmentVersion | null>(null);

  const employees =
    storedEmployees.length > 0 ? storedEmployees : MOCK_EMPLOYEES;

  const employee = useMemo(
    () => employees.find((e) => e.id === employeeId),
    [employees, employeeId],
  );

  const commitmentHistory = useMemo(
    () => (employee ? buildCommitmentVersionHistory(employee, commitmentReplacementLog) : []),
    [employee, commitmentReplacementLog],
  );

  const payrollActivity = useMemo(
    () => MOCK_PAYROLL_RUNS.filter((run) => run.employeeIds.includes(employeeId)),
    [employeeId],
  );

  const commitmentEditLock = useMemo(
    () => evaluateEmployeeCommitmentEditLock(employeeId, payrollActivity, closedPayrollRunIds),
    [employeeId, payrollActivity, closedPayrollRunIds],
  );

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-16 gap-2 text-gray-500">
        <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
        <span className="text-sm">Loading employee details…</span>
      </div>
    );
  }

  if (!employee) {
    return (
      <section aria-labelledby="employee-not-found-heading">
        <div className="bg-white rounded-lg shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b">
            <button
              type="button"
              onClick={() => router.push("/employees")}
              className="inline-flex items-center gap-1.5 text-sm text-gray-600 hover:text-gray-900 transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              Back to employees
            </button>
          </div>
          <EmptyState
            icon={Users}
            title="Employee not found"
            description="The employee you're looking for doesn't exist or has been removed."
            action={{
              label: "View all employees",
              onClick: () => router.push("/employees"),
            }}
          />
        </div>
      </section>
    );
  }

  const status = deriveStatus(employee);

  return (
    <section aria-labelledby="employee-detail-heading" className="space-y-6">
      <div className="bg-white rounded-lg shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b flex items-center justify-between">
          <button
            type="button"
            onClick={() => router.push("/employees")}
            className="inline-flex items-center gap-1.5 text-sm text-gray-600 hover:text-gray-900 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to employees
          </button>
        </div>

        <div className="px-6 py-5">
          <div className="flex items-center gap-4 mb-4">
            <div className="w-12 h-12 rounded-full bg-indigo-100 flex items-center justify-center">
              <span className="text-lg font-semibold text-indigo-700">
                {employee.name
                  .split(" ")
                  .map((n) => n[0])
                  .join("")
                  .slice(0, 2)}
              </span>
            </div>
            <div>
              <h2
                id="employee-detail-heading"
                className="text-xl font-semibold text-gray-900"
              >
                {employee.name}
              </h2>
              {employee.email && (
                <p className="text-sm text-gray-500">{employee.email}</p>
              )}
            </div>
            <span
              className={`ml-auto px-3 py-1 text-xs font-medium rounded-full ${STATUS_BADGE[status]}`}
            >
              {status}
            </span>
          </div>

          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div>
              <dt className="text-gray-500">Department</dt>
              <dd className="font-medium text-gray-900">
                {employee.department ?? "—"}
              </dd>
            </div>
            <div>
              <dt className="text-gray-500">Start Date</dt>
              <dd className="font-medium text-gray-900">
                {new Date(employee.startDate).toLocaleDateString()}
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-gray-500">Stellar Address</dt>
              <dd className="font-mono text-xs text-gray-900 break-all">
                {employee.address}
              </dd>
            </div>
          </dl>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
      <div className="lg:col-span-2 space-y-6">
      <div className="bg-white rounded-lg shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-gray-500" aria-hidden="true" />
            <h3 className="text-sm font-medium text-gray-900">
              Salary Commitment History
            </h3>
          </div>
          <button
            type="button"
            data-testid="open-commitment-replacement"
            disabled={commitmentEditLock.isLocked}
            title={commitmentEditLock.reason ?? "Replace salary commitment"}
            onClick={() => {
              if (commitmentEditLock.isLocked) return;
              // Regenerated commitment hash the operator is reviewing before
              // it replaces the current one — in a real integration this
              // comes from the proof-generation pipeline, never typed by a
              // human, and never derived from the raw salary value here.
              setPendingCommitment(`${employee.salaryCommitment}_replacement`);
              setIsReplacementDialogOpen(true);
            }}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 hover:text-indigo-800 disabled:text-gray-400 disabled:cursor-not-allowed transition-colors"
          >
            {commitmentEditLock.isLocked ? (
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <RefreshCcw className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            {commitmentEditLock.isLocked ? "Commitment Locked" : "Replace Commitment"}
          </button>
        </div>

        {commitmentEditLock.isLocked && commitmentEditLock.reason && (
          <div
            data-testid="commitment-period-lock-banner"
            role="status"
            className="px-6 py-3 bg-amber-50 border-b border-amber-200 flex items-start gap-2.5 text-xs text-amber-900"
          >
            <Lock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="font-semibold">Pay Period Closed — Commitment Editing Locked</p>
              <p className="mt-0.5 text-amber-800">{commitmentEditLock.reason}</p>
            </div>
          </div>
        )}

        <SalaryCommitmentVersionWarning
          version={employee.salaryCommitmentVersion}
        />

        {commitmentHistory.length === 0 ? (
          <div className="px-6 py-8 text-center text-sm text-gray-500">
            No commitment records available.
          </div>
        ) : (
          <table className="w-full text-left">
            <caption className="sr-only">Salary commitment history</caption>
            <thead className="bg-gray-50">
              <tr>
                <th
                  scope="col"
                  className="px-6 py-3 text-xs font-medium text-gray-600 uppercase"
                >
                  Version
                </th>
                <th
                  scope="col"
                  className="px-6 py-3 text-xs font-medium text-gray-600 uppercase"
                >
                  Status
                </th>
                <th
                  scope="col"
                  className="px-6 py-3 text-xs font-medium text-gray-600 uppercase"
                >
                  Commitment Hash
                </th>
                <th
                  scope="col"
                  className="px-6 py-3 text-xs font-medium text-gray-600 uppercase"
                >
                  Date
                </th>
                <th
                  scope="col"
                  className="px-6 py-3 text-xs font-medium text-gray-600 uppercase text-right"
                >
                  Action
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {commitmentHistory.map((entry) => {
                const isRecoverable = entry.status === "superseded";
                return (
                  <tr key={entry.id}>
                    <td className="px-6 py-3 text-sm font-semibold text-gray-900">
                      v{entry.version}
                    </td>
                    <td className="px-6 py-3">
                      {entry.status === "active" && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-800">
                          <Circle className="w-2 h-2 fill-green-500 text-green-500" aria-hidden="true" />
                          Active
                        </span>
                      )}
                      {entry.status === "restored" && (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-indigo-100 text-indigo-800">
                          <RotateCcw className="w-2.5 h-2.5 text-indigo-600" aria-hidden="true" />
                          Restored (v{entry.restoredFromVersion})
                        </span>
                      )}
                      {entry.status === "superseded" && (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-600">
                          Superseded
                        </span>
                      )}
                    </td>
                    <td className="px-6 py-3 font-mono text-xs text-gray-600">
                      {entry.commitmentPreview || entry.commitment}
                    </td>
                    <td className="px-6 py-3 text-sm text-gray-600">
                      {new Date(entry.createdAt).toLocaleDateString()}
                    </td>
                    <td className="px-6 py-3 text-sm text-right">
                      {isRecoverable ? (
                        <button
                          type="button"
                          data-testid={`recover-version-${entry.version}`}
                          disabled={commitmentEditLock.isLocked}
                          title={commitmentEditLock.reason ?? `Recover commitment version ${entry.version}`}
                          onClick={() => {
                            if (commitmentEditLock.isLocked) return;
                            setSelectedRecoveryVersion(entry);
                            setIsRecoveryDialogOpen(true);
                          }}
                          className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 hover:text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-200 px-2.5 py-1 rounded disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                          aria-label={`Recover commitment version ${entry.version}`}
                        >
                          <RotateCcw className="w-3 h-3" aria-hidden="true" />
                          Recover
                        </button>
                      ) : (
                        <span className="text-xs text-gray-400 font-medium">Current</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      <div className="bg-white rounded-lg shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b flex items-center gap-2">
          <FileText className="w-4 h-4 text-gray-500" aria-hidden="true" />
          <h3 className="text-sm font-medium text-gray-900">
            Payroll Activity
          </h3>
        </div>

        {payrollActivity.length === 0 ? (
          <div className="px-6 py-8 text-center text-sm text-gray-500">
            No payroll activity found for this employee.
          </div>
        ) : (
          <table className="w-full text-left">
            <caption className="sr-only">Payroll activity</caption>
            <thead className="bg-gray-50">
              <tr>
                <th
                  scope="col"
                  className="px-6 py-3 text-xs font-medium text-gray-600 uppercase"
                >
                  Run ID
                </th>
                <th
                  scope="col"
                  className="px-6 py-3 text-xs font-medium text-gray-600 uppercase"
                >
                  Status
                </th>
                <th
                  scope="col"
                  className="px-6 py-3 text-xs font-medium text-gray-600 uppercase"
                >
                  Total Amount
                </th>
                <th
                  scope="col"
                  className="px-6 py-3 text-xs font-medium text-gray-600 uppercase"
                >
                  Date
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {payrollActivity.map((run) => {
                const StatusIcon = PAYROLL_STATUS_ICON[run.status] ?? Clock;
                const statusColor = PAYROLL_STATUS_COLOR[run.status] ?? "text-gray-600";
                return (
                  <tr key={run.id}>
                    <td className="px-6 py-3 font-mono text-xs text-gray-900">
                      {run.id}
                    </td>
                    <td className="px-6 py-3">
                      <span
                        className={`inline-flex items-center gap-1.5 text-sm ${statusColor}`}
                      >
                        <StatusIcon className="w-3.5 h-3.5" aria-hidden="true" />
                        {run.status}
                      </span>
                    </td>
                    <td className="px-6 py-3 text-sm font-medium text-gray-900">
                      ${run.totalAmount.toLocaleString()}
                    </td>
                    <td className="px-6 py-3 text-sm text-gray-600">
                      {new Date(run.createdAt).toLocaleDateString()}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
      </div>

      <EmployeeAuditSidebar employee={employee} />
      </div>

      <CommitmentReplacementDialog
        isOpen={isReplacementDialogOpen}
        employee={employee}
        nextCommitment={pendingCommitment}
        isPayPeriodClosed={commitmentEditLock.isLocked}
        closedPeriodRunIds={commitmentEditLock.lockedRunIds}
        onCancel={() => setIsReplacementDialogOpen(false)}
        onConfirmed={() => setIsReplacementDialogOpen(false)}
      />

      <CommitmentVersionRecoveryDialog
        isOpen={isRecoveryDialogOpen}
        employee={employee}
        targetVersion={selectedRecoveryVersion}
        versionHistory={commitmentHistory}
        onCancel={() => {
          setIsRecoveryDialogOpen(false);
          setSelectedRecoveryVersion(null);
        }}
        onConfirmed={() => {
          setIsRecoveryDialogOpen(false);
          setSelectedRecoveryVersion(null);
        }}
      />
    </section>
  );
}

export default EmployeeDetailPageContent;
