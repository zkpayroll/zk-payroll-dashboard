"use client";

import { validatePayrollConfigurationSnapshot } from "@/lib/payroll/configurationSnapshot";

function yesNo(value: boolean): string {
  return value ? "Enabled" : "Disabled";
}

export function PayrollConfigurationSnapshotPanel({
  value,
}: {
  value: unknown;
}) {
  const result = validatePayrollConfigurationSnapshot(value);

  if (!result.ok) {
    return (
      <div
        data-testid="payroll-configuration-snapshot-invalid"
        role="alert"
        className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"
      >
        {result.message}
      </div>
    );
  }

  const { snapshot } = result;
  const { policy } = snapshot;
  const sections = [
    {
      title: "Timing",
      values: [
        ["Settlement window", `${policy.timing.settlementWindowHours} hours`],
        ["Cutoff lead time", `${policy.timing.cutoffLeadTimeHours} hours`],
        ["Execution grace period", `${policy.timing.executionGracePeriodHours} hours`],
        ["Automatic settlement", yesNo(policy.timing.autoSettle)],
      ],
    },
    {
      title: "Reserves",
      values: [
        ["Minimum reserve", `${policy.reserves.minReservePercentage}%`],
        ["Fixed reserve floor", policy.reserves.minReserveFixedAmount.toLocaleString()],
        ["Replenishment threshold", `${policy.reserves.replenishThresholdPercentage}%`],
        ["Shortfall action", policy.reserves.shortfallPolicy],
      ],
    },
    {
      title: "Approvals",
      values: [
        ["Required approvals", String(policy.approvals.requiredApprovalsCount)],
        ["Dual approval", yesNo(policy.approvals.requireDualApproval)],
        ["Dual approval threshold", policy.approvals.dualApprovalThreshold.toLocaleString()],
        ["Self-approval", yesNo(policy.approvals.allowSelfApproval)],
        ["Auditor approval", yesNo(policy.approvals.requireAuditorApproval)],
      ],
    },
    {
      title: "Capacity",
      values: [
        ["Maximum batch size", policy.capacity.maxBatchSize.toLocaleString()],
        ["Maximum batch disbursement", policy.capacity.maxTotalDisbursement.toLocaleString()],
        ["Daily disbursement limit", policy.capacity.dailyDisbursementLimit.toLocaleString()],
        ["Maximum consecutive batches", policy.capacity.maxConsecutiveBatches.toLocaleString()],
      ],
    },
    {
      title: "Audit retention",
      values: [
        ["Retention period", `${policy.auditRetention.retentionPeriodDays} days`],
        ["Immutable audit log", yesNo(policy.auditRetention.immutableAuditLog)],
        ["Auditor export sign-off", yesNo(policy.auditRetention.requireAuditorExportSignoff)],
        ["Detailed telemetry", yesNo(policy.auditRetention.detailedTelemetry)],
      ],
    },
  ];

  return (
    <details
      data-testid="payroll-configuration-snapshot"
      open
      className="rounded-lg border border-indigo-200 bg-indigo-50/50"
    >
      <summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-gray-900">
        Payroll configuration snapshot · v{snapshot.version}
      </summary>
      <div className="space-y-4 border-t border-indigo-100 px-4 py-3">
        <p className="text-xs text-gray-600">
          Captured {new Date(snapshot.capturedAt).toLocaleString()} · digest{" "}
          <span className="font-mono">{snapshot.compiledDigest}</span>
        </p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {sections.map((section) => (
            <section key={section.title} aria-label={`${section.title} policy`}>
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-600">
                {section.title}
              </h4>
              <dl className="space-y-1.5">
                {section.values.map(([label, displayValue]) => (
                  <div key={label} className="flex justify-between gap-3 text-xs">
                    <dt className="text-gray-600">{label}</dt>
                    <dd className="text-right font-medium text-gray-900">{displayValue}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </div>
    </details>
  );
}

export default PayrollConfigurationSnapshotPanel;
