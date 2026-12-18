/**
 * Validation rules and checks for paused contract status.
 * Ensures contracts in paused state meet operational requirements.
 */

export interface ContractPauseStateValidation {
  isValid: boolean;
  errors: string[];
  warnings: string[];
}

export interface ContractStateSnapshot {
  contractId: string;
  status: string;
  isPaused?: boolean;
  pausedAt?: string;
  pausedBy?: string;
  pauseReason?: string;
  lastTransactionAt?: string;
  hasOpenTransactions?: boolean;
  txnPendingCount?: number;
}

/**
 * Validates that a paused contract state is consistent and operational.
 * Checks for common issues like orphaned transactions or expired pause durations.
 */
export function validatePausedContractState(
  state: ContractStateSnapshot,
): ContractPauseStateValidation {
  const errors: string[] = [];
  const warnings: string[] = [];

  // If not paused, no validation needed
  if (!state.isPaused) {
    return { isValid: true, errors: [], warnings: [] };
  }

  // Check pause has required metadata
  if (!state.pausedAt) {
    errors.push("Paused contract missing pausedAt timestamp");
  }

  if (!state.pauseReason) {
    warnings.push("Paused contract has no pause reason documented");
  }

  // Check for orphaned transactions
  if (state.hasOpenTransactions && state.txnPendingCount && state.txnPendingCount > 0) {
    warnings.push(
      `Contract has ${state.txnPendingCount} pending transaction(s) while paused. These should be resolved before resuming.`,
    );
  }

  // Check pause duration is reasonable (not excessively long)
  if (state.pausedAt) {
    const pausedTime = new Date(state.pausedAt).getTime();
    const now = new Date().getTime();
    const pausedDurationDays = (now - pausedTime) / (1000 * 60 * 60 * 24);

    if (pausedDurationDays > 90) {
      warnings.push(
        `Contract has been paused for ${Math.floor(pausedDurationDays)} days. Consider reviewing the pause status.`,
      );
    }
  }

  // Check pause was initiated properly
  if (!state.pausedBy) {
    warnings.push("Paused contract is missing initiated-by information");
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
  };
}

/**
 * Validates that operations on a paused contract are allowed.
 * Determines what actions (settlement, modification) are blocked.
 */
export function validateOperationsOnPausedContract(
  status: string,
  operation: "settlement" | "modification" | "query" | "resume",
): {
  allowed: boolean;
  reason?: string;
} {
  if (status !== "paused") {
    return { allowed: true };
  }

  switch (operation) {
    case "settlement":
      return {
        allowed: false,
        reason: "Settlement operations are not allowed on paused contracts",
      };

    case "modification":
      return {
        allowed: false,
        reason: "Contract modifications are blocked while paused",
      };

    case "query":
      return { allowed: true };

    case "resume":
      return { allowed: true };

    default:
      return { allowed: false, reason: "Unknown operation on paused contract" };
  }
}

/**
 * Validates that a contract can transition from paused to active.
 * Checks preconditions for safe resumption.
 */
export function validateContractResumeEligibility(
  state: ContractStateSnapshot,
): {
  eligible: boolean;
  blockers: string[];
  warnings: string[];
} {
  const blockers: string[] = [];
  const warnings: string[] = [];

  if (!state.isPaused) {
    blockers.push("Contract is not currently paused");
    return { eligible: false, blockers, warnings };
  }

  // Validate pause metadata exists
  if (!state.pausedAt) {
    blockers.push("Cannot resume: missing pause timestamp");
  }

  if (!state.pausedBy) {
    warnings.push("No record of who initiated the pause");
  }

  // Check for unresolved transactions
  if (state.hasOpenTransactions && state.txnPendingCount && state.txnPendingCount > 0) {
    blockers.push(
      `Cannot resume: ${state.txnPendingCount} pending transaction(s) must be resolved first`,
    );
  }

  // Check contract is in a stable state
  if (state.lastTransactionAt) {
    const lastTxnTime = new Date(state.lastTransactionAt).getTime();
    const now = new Date().getTime();
    const secondsSinceLastTxn = (now - lastTxnTime) / 1000;

    // Last transaction within last 30 seconds suggests active processing
    if (secondsSinceLastTxn < 30) {
      warnings.push(
        "Recent transaction detected. Wait for settlement to complete before resuming.",
      );
    }
  }

  return {
    eligible: blockers.length === 0,
    blockers,
    warnings,
  };
}

/**
 * Validates bulk operations on contracts with pause status.
 * Used when processing multiple contracts to ensure paused ones are handled correctly.
 */
export function validateBulkPauseHandling(
  contracts: ContractStateSnapshot[],
): {
  safeToProceed: boolean;
  pausedCount: number;
  issues: string[];
} {
  const pausedContracts = contracts.filter((c) => c.isPaused);
  const issues: string[] = [];

  if (pausedContracts.length === 0) {
    return { safeToProceed: true, pausedCount: 0, issues: [] };
  }

  // Warn if majority are paused
  const pausePercentage = (pausedContracts.length / contracts.length) * 100;
  if (pausePercentage > 50) {
    issues.push(
      `${pausedContracts.length} of ${contracts.length} contracts (${Math.round(pausePercentage)}%) are paused. This may indicate a systemic issue.`,
    );
  }

  // Check for orphaned paused contracts
  const orphanedPaused = pausedContracts.filter(
    (c) => !c.pausedBy || !c.pausedAt,
  );
  if (orphanedPaused.length > 0) {
    issues.push(
      `${orphanedPaused.length} paused contract(s) missing metadata. Manual review recommended.`,
    );
  }

  return {
    safeToProceed: issues.length === 0,
    pausedCount: pausedContracts.length,
    issues,
  };
}
