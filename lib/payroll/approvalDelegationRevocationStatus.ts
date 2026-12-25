/**
 * Approval delegation revocation status (#1071, #1073).
 *
 * When a delegated approval is revoked (not just expired), the dashboard must
 * clearly display that the delegation was explicitly terminated, distinguish it
 * from natural expiry, and provide actionable information about when and why
 * the revocation occurred.
 *
 * This module handles:
 * - Detecting when a delegated approval has been revoked
 * - Computing revocation status and effective dates
 * - Generating user-friendly, privacy-safe warnings and messages
 *
 * Privacy: warnings name only the delegate role and timestamps. They
 * never include payroll amounts, employee data, or wallet contents.
 */

export interface RevocationRecord {
  /** True when the delegation was revoked before its natural expiry. */
  revoked: boolean;
  /** ISO timestamp when the revocation occurred, when known. */
  revokedAt?: string;
  /** Label of who revoked it, when recorded. */
  revokedBy?: string;
  /** Privacy-safe reason for revocation, when provided. */
  reason?: string;
}

export type DelegationRevocationStatus = "active" | "revoked" | "pending_revocation";

export interface ApprovalDelegationRevocationStatus {
  /** Current state of the delegation (active, revoked, or pending revocation). */
  status: DelegationRevocationStatus;
  /** True when the delegation is no longer functional. */
  isRevoked: boolean;
  /** Effective date when revocation took effect, or null if not revoked. */
  revokedAt: string | null;
  /** Who performed the revocation, when recorded. */
  revokedBy: string | null;
  /** Privacy-safe, actionable message for the UI, or null when active. */
  message: string | null;
  /** Warning code for programmatic handling, or null when active. */
  warningCode: "DELEGATION_REVOKED" | "PENDING_REVOCATION" | null;
}

function privacySafeDelegateName(value: string | null | undefined): string {
  const name = value?.trim();
  if (!name || name.length > 64 || /[@$]|[\d]{4,}/.test(name)) {
    return "delegate";
  }
  return name;
}

function privacySafeRevocationReason(value: string | null | undefined): string | null {
  const reason = value?.trim();
  if (
    !reason ||
    reason.length > 120 ||
    /\$|USD|amount|salary|payment|employee|[\d]{2,}/i.test(reason)
  ) {
    return null;
  }
  return reason;
}

/**
 * Determines whether a delegated approval has been revoked and computes
 * the revocation status with actionable messaging.
 *
 * @param revocation The revocation record from the delegation metadata.
 * @param delegateName Human-readable name or label of the delegate.
 * @returns Structured revocation status with messaging.
 */
export function evaluateApprovalDelegationRevocation(
  revocation: RevocationRecord | null | undefined,
  delegateName: string = "delegate",
): ApprovalDelegationRevocationStatus {
  if (!revocation || !revocation.revoked) {
    return {
      status: "active",
      isRevoked: false,
      revokedAt: null,
      revokedBy: null,
      message: null,
      warningCode: null,
    };
  }

  const revokedAt = revocation.revokedAt || null;
  const revokedBy = revocation.revokedBy || null;
  const reason = privacySafeRevocationReason(revocation.reason);
  const reasonText = reason ? ` (${reason})` : "";
  const safeDelegateName = privacySafeDelegateName(delegateName);

  let message = `This delegated approval for ${safeDelegateName} has been revoked`;
  if (revokedAt) {
    message += ` on ${formatDate(revokedAt)}`;
  }
  if (revokedBy) {
    message += ` by ${revokedBy}`;
  }
  message += reasonText + ". Reinstate the delegation if needed.";

  return {
    status: "revoked",
    isRevoked: true,
    revokedAt,
    revokedBy,
    message,
    warningCode: "DELEGATION_REVOKED",
  };
}

/**
 * Checks if a delegated approval is pending revocation (marked for revocation
 * but not yet effective).
 *
 * @param delegation Delegation record with optional pending revocation metadata.
 * @returns Revocation status if pending, or null/active status otherwise.
 */
export function checkPendingRevocation(
  delegation: { pendingRevocation?: boolean; pendingRevocationAt?: string } | null | undefined,
): ApprovalDelegationRevocationStatus {
  if (!delegation || !delegation.pendingRevocation) {
    return {
      status: "active",
      isRevoked: false,
      revokedAt: null,
      revokedBy: null,
      message: null,
      warningCode: null,
    };
  }

  const pendingAt = delegation.pendingRevocationAt ? formatDate(delegation.pendingRevocationAt) : "soon";

  return {
    status: "pending_revocation",
    isRevoked: false,
    revokedAt: null,
    revokedBy: null,
    message: `This delegation is pending revocation and will expire ${pendingAt}.`,
    warningCode: "PENDING_REVOCATION",
  };
}

/**
 * Formats a timestamp for display in user-facing messages.
 * Falls back to the original string if parsing fails.
 */
function formatDate(value: string): string {
  try {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
  } catch {
    return value;
  }
}

/**
 * Combines revocation status with expiry information to give a complete picture
 * of a delegated approval's lifecycle state.
 */
export interface DelegationLifecycleStatus extends ApprovalDelegationRevocationStatus {
  /** Approval's natural expiry date (independent of revocation). */
  expiresAt: string | null;
  /** True if revoked before natural expiry, false if still active. */
  revokedEarly: boolean;
}

export function evaluateDelegationLifecycle(
  revocation: RevocationRecord | null | undefined,
  expiresAt: string | null | undefined,
  delegateName?: string,
): DelegationLifecycleStatus {
  const revocationStatus = evaluateApprovalDelegationRevocation(revocation, delegateName);
  const revokedAtTime =
    revocationStatus.revokedAt ? Date.parse(revocationStatus.revokedAt) : NaN;
  const expiresAtTime = expiresAt ? Date.parse(expiresAt) : NaN;
  const revokedEarly =
    revocationStatus.isRevoked &&
    Number.isFinite(revokedAtTime) &&
    Number.isFinite(expiresAtTime) &&
    revokedAtTime < expiresAtTime;

  return {
    ...revocationStatus,
    expiresAt: expiresAt || null,
    revokedEarly,
  };
}
