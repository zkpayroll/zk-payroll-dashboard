import type {
  PayrollConfigurationSnapshot,
  PayrollPolicy,
} from "@/types/policy";
import { compilePayrollPolicy } from "@/lib/sdk/payrollPolicyCompiler";

export type PayrollConfigurationSnapshotResult =
  | { ok: true; snapshot: PayrollConfigurationSnapshot }
  | { ok: false; message: string };

const INVALID_SNAPSHOT_MESSAGE =
  "The payroll configuration snapshot is missing or invalid. Review the saved policy and start a new draft before continuing.";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isPayrollPolicy(value: unknown): value is PayrollPolicy {
  if (!isRecord(value)) return false;
  const { timing, reserves, approvals, capacity, auditRetention } = value;
  if (
    typeof value.id !== "string" ||
    value.id.trim().length === 0 ||
    typeof value.companyId !== "string" ||
    value.companyId.trim().length === 0 ||
    typeof value.version !== "number" ||
    !Number.isInteger(value.version) ||
    value.version < 1 ||
    typeof value.updatedAt !== "string" ||
    !Number.isFinite(Date.parse(value.updatedAt)) ||
    typeof value.updatedBy !== "string" ||
    !isRecord(timing) ||
    !isRecord(reserves) ||
    !isRecord(approvals) ||
    !isRecord(capacity) ||
    !isRecord(auditRetention)
  ) {
    return false;
  }

  return (
    isFiniteNumber(timing.settlementWindowHours) &&
    isFiniteNumber(timing.cutoffLeadTimeHours) &&
    isFiniteNumber(timing.executionGracePeriodHours) &&
    typeof timing.autoSettle === "boolean" &&
    isFiniteNumber(reserves.minReservePercentage) &&
    isFiniteNumber(reserves.minReserveFixedAmount) &&
    isFiniteNumber(reserves.replenishThresholdPercentage) &&
    (reserves.shortfallPolicy === "block" ||
      reserves.shortfallPolicy === "warn" ||
      reserves.shortfallPolicy === "require_approval") &&
    Number.isInteger(approvals.requiredApprovalsCount) &&
    isFiniteNumber(approvals.requiredApprovalsCount) &&
    typeof approvals.requireDualApproval === "boolean" &&
    isFiniteNumber(approvals.dualApprovalThreshold) &&
    typeof approvals.allowSelfApproval === "boolean" &&
    typeof approvals.requireAuditorApproval === "boolean" &&
    Number.isInteger(capacity.maxBatchSize) &&
    isFiniteNumber(capacity.maxBatchSize) &&
    isFiniteNumber(capacity.maxTotalDisbursement) &&
    isFiniteNumber(capacity.dailyDisbursementLimit) &&
    Number.isInteger(capacity.maxConsecutiveBatches) &&
    isFiniteNumber(capacity.maxConsecutiveBatches) &&
    Number.isInteger(auditRetention.retentionPeriodDays) &&
    isFiniteNumber(auditRetention.retentionPeriodDays) &&
    typeof auditRetention.immutableAuditLog === "boolean" &&
    typeof auditRetention.requireAuditorExportSignoff === "boolean" &&
    typeof auditRetention.detailedTelemetry === "boolean"
  );
}

function copyAndFreezePolicy(
  policy: PayrollPolicy,
): PayrollConfigurationSnapshot["policy"] {
  const timing = Object.freeze({ ...policy.timing });
  const reserves = Object.freeze({ ...policy.reserves });
  const approvals = Object.freeze({ ...policy.approvals });
  const capacity = Object.freeze({ ...policy.capacity });
  const auditRetention = Object.freeze({ ...policy.auditRetention });
  return Object.freeze({
    ...policy,
    timing,
    reserves,
    approvals,
    capacity,
    auditRetention,
  });
}

function makeSnapshot(
  policy: PayrollPolicy,
  compiledDigest: string,
  capturedAt: string,
): PayrollConfigurationSnapshot {
  return Object.freeze({
    version: policy.version,
    compiledDigest,
    capturedAt,
    policy: copyAndFreezePolicy(policy),
  });
}

export function createPayrollConfigurationSnapshot(
  policy: unknown,
  capturedAt: string = new Date().toISOString(),
): PayrollConfigurationSnapshotResult {
  if (
    !isPayrollPolicy(policy) ||
    !Number.isFinite(Date.parse(capturedAt))
  ) {
    return { ok: false, message: INVALID_SNAPSHOT_MESSAGE };
  }

  const compiled = compilePayrollPolicy(policy);
  if (!compiled.isValid) {
    return { ok: false, message: INVALID_SNAPSHOT_MESSAGE };
  }

  return {
    ok: true,
    snapshot: makeSnapshot(policy, compiled.compiledDigest, capturedAt),
  };
}

export function validatePayrollConfigurationSnapshot(
  value: unknown,
): PayrollConfigurationSnapshotResult {
  if (
    !isRecord(value) ||
    !isPayrollPolicy(value.policy) ||
    typeof value.version !== "number" ||
    !Number.isInteger(value.version) ||
    value.version !== value.policy.version ||
    typeof value.compiledDigest !== "string" ||
    !Number.isFinite(Date.parse(String(value.capturedAt)))
  ) {
    return { ok: false, message: INVALID_SNAPSHOT_MESSAGE };
  }

  const compiled = compilePayrollPolicy(value.policy);
  if (
    !compiled.isValid ||
    compiled.compiledDigest !== value.compiledDigest
  ) {
    return { ok: false, message: INVALID_SNAPSHOT_MESSAGE };
  }

  return {
    ok: true,
    snapshot: makeSnapshot(
      value.policy,
      compiled.compiledDigest,
      String(value.capturedAt),
    ),
  };
}
