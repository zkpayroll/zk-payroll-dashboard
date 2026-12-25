/**
 * Reserve release authorization feedback (#1218).
 *
 * Combines the role gate (treasury controls are admin-only, see
 * `lib/auth/roles.ts`) with `validateReserveRelease` so the dashboard can
 * render a single, consistent authorization outcome for a reserve release:
 * who may release, whether the amount is safe, and what the operator should
 * do next.
 *
 * Feedback is privacy-safe: it carries the actor role, asset label, and
 * aggregate amounts only — never employee data, wallet contents, or
 * per-recipient detail.
 */

import type { UserRole } from "@/types";
import type { PayrollObligation, TreasuryBalance } from "@/stores/treasury";
import {
  validateReserveRelease,
  type ReserveReleaseValidationResult,
} from "./reserveReleaseValidation";

export type ReserveReleaseAuthorizationDecision =
  | "authorized"
  | "denied_role"
  | "denied_validation";

export type ReserveReleaseFeedbackTone = "success" | "danger" | "warning";

export interface ReserveReleaseAuthorizationInput {
  /** Role of the actor attempting the release. */
  role: UserRole | string | null | undefined;
  balance: TreasuryBalance;
  releaseAmount: number;
  obligation?: PayrollObligation;
}

export interface ReserveReleaseAuthorizationFeedback {
  decision: ReserveReleaseAuthorizationDecision;
  /** True only when the release may proceed for this actor. */
  authorized: boolean;
  tone: ReserveReleaseFeedbackTone;
  /** Short banner title for the UI. */
  title: string;
  /** Privacy-safe, actionable message for the UI. */
  message: string;
  role: string | null;
  /** Present when the amount itself was evaluated. */
  validation: ReserveReleaseValidationResult | null;
}

/** Treasury reserve releases are restricted to admin roles. */
export function canReleaseTreasuryReserve(
  role: UserRole | string | null | undefined,
): boolean {
  return role === "admin";
}

function deniedRole(role: string | null): ReserveReleaseAuthorizationFeedback {
  return {
    decision: "denied_role",
    authorized: false,
    tone: "danger",
    title: "Release Not Authorized",
    message: role
      ? `Reserve releases are restricted to Admin roles. Your ${role} role has read-only treasury visibility — contact an administrator to release this reservation.`
      : "Reserve releases are restricted to Admin roles. Sign in with an authorized admin wallet to release this reservation.",
    role,
    validation: null,
  };
}

/**
 * Evaluates whether `role` may release `releaseAmount` of the reserve held in
 * `balance`, returning structured feedback for the dashboard.
 *
 * Role denial takes precedence: non-admin actors are denied before any
 * amount validation runs, so unauthorized users never see validation detail.
 */
export function evaluateReserveReleaseAuthorization(
  input: ReserveReleaseAuthorizationInput,
): ReserveReleaseAuthorizationFeedback {
  const role = typeof input.role === "string" ? input.role : null;

  if (!canReleaseTreasuryReserve(role)) {
    return deniedRole(role);
  }

  const validation = validateReserveRelease(
    input.balance,
    input.releaseAmount,
    input.obligation,
  );

  if (validation.riskLevel === "blocked") {
    return {
      decision: "denied_validation",
      authorized: false,
      tone: "danger",
      title: "Release Blocked",
      message: validation.message,
      role,
      validation,
    };
  }

  return {
    decision: "authorized",
    authorized: true,
    tone: "success",
    title: "Release Authorized",
    message: `Release authorized for ${validation.assetLabel}: ${validation.message}`,
    role,
    validation,
  };
}
