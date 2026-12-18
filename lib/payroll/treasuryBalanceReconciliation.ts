/**
 * Treasury balance reconciliation validation and display model.
 * Uses aggregate treasury balances only; never includes employee, salary, or proof data.
 */

export type TreasuryReconciliationStatus =
  | "reconciled"
  | "pending_settlement"
  | "drift_detected"
  | "stale"
  | "error";

export interface TreasuryReconciliationSnapshot {
  treasuryId: string;
  assetCode: string;
  ledgerBalanceStroops: number;
  onChainBalanceStroops: number;
  pendingOutflowStroops: number;
  reconciledAt: string;
  status?: TreasuryReconciliationStatus;
  [extraKey: string]: unknown;
}

export interface TreasuryReconciliationValidation {
  isValid: boolean;
  errors: string[];
  warnings: string[];
}

export interface TreasuryReconciliationSummary {
  status: TreasuryReconciliationStatus;
  discrepancyStroops: number;
  hasDrift: boolean;
  displayLabel: string;
  tone: "positive" | "warning" | "critical";
  guidance: string;
}

const SENSITIVE_KEYS = new Set([
  "salary",
  "salaries",
  "employeename",
  "employeeemail",
  "proof",
  "zkproof",
  "witness",
]);

export function validateTreasuryReconciliationSnapshot(
  snapshot: TreasuryReconciliationSnapshot,
  now: Date = new Date(),
): TreasuryReconciliationValidation {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!snapshot || typeof snapshot !== "object") {
    return { isValid: false, errors: ["Invalid treasury reconciliation snapshot"], warnings: [] };
  }

  if (!snapshot.treasuryId?.trim()) {
    errors.push("Missing treasuryId");
  }
  if (!snapshot.assetCode?.trim()) {
    errors.push("Missing assetCode");
  }

  for (const key of Object.keys(snapshot)) {
    if (SENSITIVE_KEYS.has(key.toLowerCase())) {
      errors.push(`Sensitive field "${key}" is not allowed in treasury reconciliation`);
    }
  }

  const numericFields = [
    ["ledgerBalanceStroops", snapshot.ledgerBalanceStroops],
    ["onChainBalanceStroops", snapshot.onChainBalanceStroops],
    ["pendingOutflowStroops", snapshot.pendingOutflowStroops],
  ] as const;

  for (const [name, val] of numericFields) {
    if (typeof val !== "number" || !Number.isFinite(val) || val < 0) {
      errors.push(`${name} must be a non-negative finite number`);
    }
  }

  const reconciledMs = Date.parse(snapshot.reconciledAt);
  if (!snapshot.reconciledAt || Number.isNaN(reconciledMs)) {
    errors.push("Invalid or missing reconciledAt timestamp");
  } else {
    const ageHours = (now.getTime() - reconciledMs) / (1000 * 60 * 60);
    if (ageHours > 24) {
      warnings.push(
        `Treasury reconciliation is ${Math.floor(ageHours)} hours old; refresh before execution.`,
      );
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
  };
}

export function computeTreasuryReconciliationSummary(
  snapshot: TreasuryReconciliationSnapshot,
): TreasuryReconciliationSummary {
  const validation = validateTreasuryReconciliationSnapshot(snapshot);
  if (!validation.isValid) {
    return {
      status: "error",
      discrepancyStroops: 0,
      hasDrift: true,
      displayLabel: "Reconciliation Invalid",
      tone: "critical",
      guidance: validation.errors[0] ?? "Invalid reconciliation state",
    };
  }

  const discrepancyStroops = snapshot.onChainBalanceStroops - snapshot.ledgerBalanceStroops;

  if (discrepancyStroops === 0) {
    return {
      status: "reconciled",
      discrepancyStroops: 0,
      hasDrift: false,
      displayLabel: `Reconciled (${snapshot.assetCode})`,
      tone: "positive",
      guidance: "Ledger and on-chain treasury balances match.",
    };
  }

  if (
    snapshot.pendingOutflowStroops > 0 &&
    Math.abs(discrepancyStroops) === snapshot.pendingOutflowStroops
  ) {
    return {
      status: "pending_settlement",
      discrepancyStroops,
      hasDrift: false,
      displayLabel: `Pending Settlement (${snapshot.assetCode})`,
      tone: "warning",
      guidance: "Difference matches in-flight pending settlements.",
    };
  }

  return {
    status: "drift_detected",
    discrepancyStroops,
    hasDrift: true,
    displayLabel: `Drift Detected (${snapshot.assetCode})`,
    tone: "critical",
    guidance: "On-chain balance diverges from ledger balance; investigate before running payroll.",
  };
}
