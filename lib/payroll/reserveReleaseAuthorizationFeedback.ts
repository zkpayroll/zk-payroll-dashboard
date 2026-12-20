/**
 * Reserve release authorization feedback (#1215, #1216).
 *
 * Combines the role gate (treasury controls are admin-only — see
 * `lib/auth/roles.ts` ROUTE_ROLE_RULES and NAVIGATION_ITEMS) with
 * `validateReserveRelease` so the dashboard can render one consistent
 * authorization outcome for a treasury reserve release: who may release,
 * whether the amount is safe, and what the operator should do next.
 *
 * Privacy: feedback carries the actor role, asset label, and aggregate
 * treasury amounts only — never employee data, wallet contents, or
 * per-recipient detail.
 */

import type { UserRole } from "@/types";
import type { PayrollObligation, TreasuryBalance } from "@/stores/treasury";
import {
  validateReserveRelease,
  type ReserveReleaseValidationResult,
} from "@/lib/treasury/reserveReleaseValidation";

export type ReserveReleaseAuthorizationDecision =
  | "authorized"
  | "denied_role"
  | "denied_validation"
  | "invalid_input";

export interface ReserveReleaseAuthorizationInput {
  /** Role of the actor attempting the release. */
  role?: UserRole | string | null;
  /** Treasury balance snapshot for the asset being released. */
  balance?: TreasuryBalance | null;
  /** Amount to release from the reserve. */
  releaseAmount?: number;
  /** Optional locked payroll obligation the release applies to. */
  obligation?: PayrollObligation;
}

export interface ReserveReleaseAuthorizationValidation {
  /** True only when the release may proceed for this actor. */
  isValid: boolean;
  decision: ReserveReleaseAuthorizationDecision;
  /** Privacy-safe, actionable errors; empty when authorized. */
  errors: string[];
  /** Present when amount validation ran (role permitted). */
  validation: ReserveReleaseValidationResult | null;
}

export type ReserveReleaseFeedbackStatus =
  | "authorized"
  | "role_denied"
  | "validation_blocked"
  | "invalid_input";

export type ReserveReleaseFeedbackTone = "positive" | "warning" | "critical";

export interface ReserveReleaseAuthorizationSummary {
  status: ReserveReleaseFeedbackStatus;
  decision: ReserveReleaseAuthorizationDecision;
  /** Short label suitable for a badge or panel heading. */
  displayLabel: string;
  tone: ReserveReleaseFeedbackTone;
  /** Privacy-safe, actionable guidance for the operator. */
  guidance: string;
  authorized: boolean;
}

/** Treasury reserve releases are restricted to admin roles. */
export function canReleaseTreasuryReserve(
  role: UserRole | string | null | undefined,
): boolean {
  return role === "admin";
}

function decisionForStatus(
  status: ReserveReleaseFeedbackStatus,
): ReserveReleaseAuthorizationDecision {
  switch (status) {
    case "authorized":
      return "authorized";
    case "role_denied":
      return "denied_role";
    case "validation_blocked":
      return "denied_validation";
    default:
      return "invalid_input";
  }
}

/**
 * Validates whether `role` may release `releaseAmount` from the reserve held
 * in `balance`.
 *
 * Evaluation order:
 * 1. Structural input checks (balance present, amount is a number).
 * 2. Role gate — non-admin actors are denied before amount validation runs,
 *    so unauthorized users never see validation detail.
 * 3. Amount validation via `validateReserveRelease`.
 */
export function validateReserveReleaseAuthorization(
  input: ReserveReleaseAuthorizationInput,
): ReserveReleaseAuthorizationValidation {
  const errors: string[] = [];

  if (!input || typeof input !== "object") {
    return {
      isValid: false,
      decision: "invalid_input",
      errors: ["Reserve release input is missing."],
      validation: null,
    };
  }

  if (!input.balance || typeof input.balance !== "object") {
    errors.push("Treasury balance is required before a reserve release can be evaluated.");
  }
  if (typeof input.releaseAmount !== "number") {
    errors.push("Release amount must be a number.");
  }
  if (errors.length > 0) {
    return {
      isValid: false,
      decision: "invalid_input",
      errors,
      validation: null,
    };
  }

  if (!canReleaseTreasuryReserve(input.role)) {
    const roleLabel = typeof input.role === "string" && input.role.trim()
      ? input.role.trim()
      : "this role";
    return {
      isValid: false,
      decision: "denied_role",
      errors: [
        `Reserve releases are restricted to Admin roles. ${roleLabel} has read-only treasury visibility — contact an administrator.`,
      ],
      validation: null,
    };
  }

  const validation = validateReserveRelease(
    input.balance!,
    input.releaseAmount!,
    input.obligation,
  );

  if (validation.riskLevel === "blocked") {
    return {
      isValid: false,
      decision: "denied_validation",
      errors: [validation.message],
      validation,
    };
  }

  return {
    isValid: true,
    decision: "authorized",
    errors: [],
    validation,
  };
}

const STATUS_META: Record<
  ReserveReleaseFeedbackStatus,
  { displayLabel: string; tone: ReserveReleaseFeedbackTone }
> = {
  authorized: { displayLabel: "Release Authorized", tone: "positive" },
  role_denied: { displayLabel: "Release Not Authorized", tone: "critical" },
  validation_blocked: { displayLabel: "Release Blocked", tone: "warning" },
  invalid_input: { displayLabel: "Invalid Release Request", tone: "critical" },
};

const GUIDANCE: Record<ReserveReleaseFeedbackStatus, string> = {
  authorized: "The reserve release passed role and amount checks and can proceed.",
  role_denied:
    "Treasury reserve releases are admin-only. Ask an administrator to perform the release, or request the treasury role.",
  validation_blocked:
    "The requested release failed amount validation. Adjust the amount or obligation and try again.",
  invalid_input:
    "The release request is incomplete. Provide a treasury balance and a numeric release amount.",
};

/**
 * Computes the display summary for reserve release authorization feedback.
 * Safe to call with partial input — malformed requests render as
 * `invalid_input` rather than throwing.
 */
export function computeReserveReleaseAuthorizationSummary(
  input: ReserveReleaseAuthorizationInput,
): ReserveReleaseAuthorizationSummary {
  const result = validateReserveReleaseAuthorization(input);

  let status: ReserveReleaseFeedbackStatus;
  if (result.isValid) {
    status = "authorized";
  } else {
    switch (result.decision) {
      case "denied_role":
        status = "role_denied";
        break;
      case "denied_validation":
        status = "validation_blocked";
        break;
      default:
        status = "invalid_input";
    }
  }

  const meta = STATUS_META[status];
  const guidance =
    result.errors[0] ??
    (status === "authorized" && result.validation
      ? result.validation.message
      : GUIDANCE[status]);

  return {
    status,
    decision: decisionForStatus(status),
    displayLabel: meta.displayLabel,
    tone: meta.tone,
    guidance,
    authorized: result.isValid,
  };
}
