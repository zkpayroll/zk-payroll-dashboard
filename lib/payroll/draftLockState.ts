/**
 * Payroll draft locking state validation.
 *
 * Lock metadata is operational identity only. It must never include employee,
 * salary, proof, or payroll payload data.
 */

export type PayrollDraftLockStatus =
  | "unlocked"
  | "locked"
  | "expired"
  | "invalid";

export interface PayrollDraftLockInput {
  isLocked?: boolean;
  lockedBy?: string;
  lockedAt?: string;
  lockExpiresAt?: string;
  lockReason?: string;
}

export type PayrollDraftLockIssueCode =
  | "MISSING_LOCK_OWNER"
  | "MISSING_LOCK_TIME"
  | "INVALID_LOCK_TIME"
  | "MISSING_LOCK_EXPIRY"
  | "INVALID_LOCK_EXPIRY"
  | "LOCK_EXPIRED";

export interface PayrollDraftLockIssue {
  code: PayrollDraftLockIssueCode;
  message: string;
}

export interface PayrollDraftLockState {
  status: PayrollDraftLockStatus;
  isLocked: boolean;
  isExpired: boolean;
  isValid: boolean;
  lockedBy: string | null;
  lockedAt: string | null;
  lockExpiresAt: string | null;
  issues: PayrollDraftLockIssue[];
}

function validTimestamp(value: string | null | undefined): number | null {
  if (!value?.trim()) return null;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : null;
}

function privacySafeIdentity(value: string | null | undefined): string | null {
  const identity = value?.trim();
  if (!identity) return null;
  if (identity.length > 64 || /[@$]/.test(identity) || /\d{4,}/.test(identity)) {
    return "another operator";
  }
  return identity;
}

export function evaluatePayrollDraftLockState(
  lock: PayrollDraftLockInput,
  now: number = Date.now(),
): PayrollDraftLockState {
  if (!lock.isLocked) {
    return {
      status: "unlocked",
      isLocked: false,
      isExpired: false,
      isValid: true,
      lockedBy: null,
      lockedAt: null,
      lockExpiresAt: null,
      issues: [],
    };
  }

  const issues: PayrollDraftLockIssue[] = [];
  const lockedBy = lock.lockedBy?.trim() || null;
  const lockedAt = lock.lockedAt?.trim() || null;
  const lockExpiresAt = lock.lockExpiresAt?.trim() || null;
  const lockedAtTime = validTimestamp(lockedAt);
  const lockExpiresAtTime = validTimestamp(lockExpiresAt);

  if (!lockedBy) {
    issues.push({
      code: "MISSING_LOCK_OWNER",
      message: "Lock owner is missing.",
    });
  }
  if (!lockedAt) {
    issues.push({
      code: "MISSING_LOCK_TIME",
      message: "Lock time is missing.",
    });
  } else if (lockedAtTime === null) {
    issues.push({
      code: "INVALID_LOCK_TIME",
      message: "Lock time is invalid.",
    });
  }
  if (!lockExpiresAt) {
    issues.push({
      code: "MISSING_LOCK_EXPIRY",
      message: "Lock expiry is missing.",
    });
  } else if (lockExpiresAtTime === null) {
    issues.push({
      code: "INVALID_LOCK_EXPIRY",
      message: "Lock expiry is invalid.",
    });
  }

  const isExpired =
    lockExpiresAtTime !== null &&
    lockExpiresAtTime <= now &&
    lockedAtTime !== null &&
    lockedAtTime <= now;

  if (isExpired) {
    issues.push({
      code: "LOCK_EXPIRED",
      message: "Draft lock has expired.",
    });
  }

  if (issues.length > 0 && isExpired) {
    return {
      status: "expired",
      isLocked: false,
      isExpired: true,
      isValid: false,
      lockedBy: privacySafeIdentity(lockedBy),
      lockedAt,
      lockExpiresAt,
      issues,
    };
  }

  if (issues.length > 0) {
    return {
      status: "invalid",
      isLocked: false,
      isExpired: false,
      isValid: false,
      lockedBy: privacySafeIdentity(lockedBy),
      lockedAt,
      lockExpiresAt,
      issues,
    };
  }

  return {
    status: "locked",
    isLocked: true,
    isExpired: false,
    isValid: true,
    lockedBy: privacySafeIdentity(lockedBy),
    lockedAt,
    lockExpiresAt,
    issues: [],
  };
}

export function validatePayrollDraftLockState(
  lock: PayrollDraftLockInput,
  now: number = Date.now(),
): PayrollDraftLockState {
  return evaluatePayrollDraftLockState(lock, now);
}

export function resolvePayrollDraftLockState(
  lock: PayrollDraftLockInput,
  now: number = Date.now(),
): PayrollDraftLockState {
  return evaluatePayrollDraftLockState(lock, now);
}

export function isPayrollDraftLocked(
  lock: PayrollDraftLockInput,
  now: number = Date.now(),
): boolean {
  return evaluatePayrollDraftLockState(lock, now).isLocked;
}

export function formatPayrollDraftLockDescription(
  lock: PayrollDraftLockInput,
  now: number = Date.now(),
): string | null {
  const state = evaluatePayrollDraftLockState(lock, now);
  if (state.status === "locked") {
    return state.lockedBy
      ? `Locked by ${state.lockedBy}`
      : "Locked";
  }
  if (state.status === "expired") return "Draft lock expired";
  if (state.status === "invalid") return "Draft lock needs attention";
  return null;
}
