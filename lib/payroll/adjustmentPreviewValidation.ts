/**
 * Validation for payroll adjustment preview results (#1069).
 *
 * A preview can arrive from a cache, a store or another service, so the UI
 * must not assume it is well formed. `validateAdjustmentPreviewResult` checks
 * the shape, that the status/counts/canSubmit fields agree with the findings,
 * and that nothing sensitive is present.
 *
 * Errors name the offending *field* only. They never include the value, so a
 * result that leaks a salary cannot leak it again through its own error.
 */

import {
  ADJUSTMENT_PREVIEW_FINDING_CODES,
  MAX_PREVIEW_FINDINGS,
  MAX_PREVIEW_IDENTIFIER_LENGTH,
  MAX_PREVIEW_TEXT_LENGTH,
  type AdjustmentPreviewResult,
} from "@/lib/payroll/adjustmentPreviewResult";

export interface AdjustmentPreviewValidation {
  valid: boolean;
  /** Field-level messages. Never contain values from the candidate. */
  errors: string[];
}

const STATUSES = ["ready", "needs_attention", "blocked"] as const;
const SEVERITIES = ["error", "warning", "info"] as const;
const TIERS = ["none", "senior_review", "executive_review"] as const;
const MAX_DEPTH = 6;

/** Keys that must never appear anywhere in a preview, however nested. */
const SENSITIVE_KEY =
  /salary|wage|amount|payout|memo|note|secret|seed|salt|witness|proof|private|ssn|password|token|issuer|requestedBy|employeeName|^name$/i;

/** Values that look like secrets or raw amounts, wherever they appear. */
const SENSITIVE_VALUE: RegExp[] = [
  /\bS[A-Z2-7]{55}\b/, // Stellar secret seed
  /\b(?:0x)?[0-9a-fA-F]{40,}\b/, // full hash / key material
  /\b\d[\d,]*(?:\.\d+)?\s?(?:USDC|EURC|XLM|USD|EUR)\b/i, // amount with an asset
  /[$€£]\s?\d/, // currency symbol amount
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function oneOf<T extends string>(list: readonly T[], value: unknown): value is T {
  return typeof value === "string" && (list as readonly string[]).includes(value);
}

function isNonNegativeInt(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function scanForSensitiveData(value: unknown, path: string, errors: string[], depth = 0): void {
  if (depth > MAX_DEPTH) {
    errors.push(`${path} is nested too deeply.`);
    return;
  }
  if (typeof value === "string") {
    if (SENSITIVE_VALUE.some((pattern) => pattern.test(value))) {
      errors.push(`${path} contains data that looks sensitive.`);
    }
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => scanForSensitiveData(item, `${path}[${index}]`, errors, depth + 1));
    return;
  }
  if (isRecord(value)) {
    for (const [key, child] of Object.entries(value)) {
      if (SENSITIVE_KEY.test(key)) errors.push(`${path} has a field that is not allowed in a preview.`);
      // Keys are attacker-controlled text too, so they are never echoed into a path.
      scanForSensitiveData(child, `${path}.<field>`, errors, depth + 1);
    }
  }
}

function checkText(value: unknown, field: string, max: number, errors: string[]): void {
  if (typeof value !== "string" || value.trim().length === 0) {
    errors.push(`${field} must be a non-empty string.`);
  } else if (value.length > max) {
    errors.push(`${field} is too long.`);
  }
}

export function validateAdjustmentPreviewResult(candidate: unknown): AdjustmentPreviewValidation {
  const errors: string[] = [];

  if (!isRecord(candidate)) {
    return { valid: false, errors: ["Preview result must be an object."] };
  }
  const r = candidate as Partial<Record<keyof AdjustmentPreviewResult, unknown>>;

  for (const field of ["amendmentId", "employeeReference", "period", "assetCode"] as const) {
    checkText(r[field], field, MAX_PREVIEW_IDENTIFIER_LENGTH, errors);
  }
  checkText(r.summary, "summary", MAX_PREVIEW_TEXT_LENGTH, errors);

  if (!oneOf(STATUSES, r.status)) errors.push("status is not a recognised value.");
  if (typeof r.canSubmit !== "boolean") errors.push("canSubmit must be a boolean.");
  else if (oneOf(STATUSES, r.status) && r.canSubmit !== (r.status !== "blocked")) {
    errors.push("canSubmit does not match status.");
  }

  if (!isRecord(r.versionTransition)) {
    errors.push("versionTransition must be an object.");
  } else {
    if (!isNonNegativeInt(r.versionTransition.from)) errors.push("versionTransition.from must be a whole number.");
    if (!isNonNegativeInt(r.versionTransition.to)) errors.push("versionTransition.to must be a whole number.");
  }

  if (!isRecord(r.commitments)) {
    errors.push("commitments must be an object.");
  } else {
    checkText(r.commitments.previous, "commitments.previous", MAX_PREVIEW_IDENTIFIER_LENGTH, errors);
    checkText(r.commitments.next, "commitments.next", MAX_PREVIEW_IDENTIFIER_LENGTH, errors);
  }

  let errorFindings = 0;
  let warningFindings = 0;
  let infoFindings = 0;
  let findingsUsable = false;
  if (!Array.isArray(r.findings)) {
    errors.push("findings must be a list.");
  } else if (r.findings.length > MAX_PREVIEW_FINDINGS) {
    errors.push("findings has too many entries.");
  } else {
    findingsUsable = true;
    r.findings.forEach((entry, index) => {
      if (!isRecord(entry)) {
        findingsUsable = false;
        errors.push(`findings[${index}] must be an object.`);
        return;
      }
      if (!oneOf(ADJUSTMENT_PREVIEW_FINDING_CODES, entry.code)) {
        findingsUsable = false;
        errors.push(`findings[${index}].code is not a recognised value.`);
      }
      if (!oneOf(SEVERITIES, entry.severity)) {
        findingsUsable = false;
        errors.push(`findings[${index}].severity is not a recognised value.`);
      } else if (entry.severity === "error") errorFindings += 1;
      else if (entry.severity === "warning") warningFindings += 1;
      else infoFindings += 1;
      checkText(entry.message, `findings[${index}].message`, MAX_PREVIEW_TEXT_LENGTH, errors);
      checkText(entry.action, `findings[${index}].action`, MAX_PREVIEW_TEXT_LENGTH, errors);
    });
  }

  if (!isRecord(r.counts)) {
    errors.push("counts must be an object.");
  } else if (findingsUsable) {
    if (r.counts.errors !== errorFindings || r.counts.warnings !== warningFindings || r.counts.info !== infoFindings) {
      errors.push("counts do not match findings.");
    }
  }

  let escalationTier: string | null = null;
  if (r.escalation !== null && r.escalation !== undefined) {
    if (!isRecord(r.escalation)) {
      errors.push("escalation must be an object or null.");
    } else {
      if (!oneOf(TIERS, r.escalation.tier)) errors.push("escalation.tier is not a recognised value.");
      else escalationTier = r.escalation.tier;
      checkText(r.escalation.label, "escalation.label", MAX_PREVIEW_TEXT_LENGTH, errors);
      if (
        typeof r.escalation.hoursLate !== "number" ||
        !Number.isFinite(r.escalation.hoursLate) ||
        r.escalation.hoursLate < 0
      ) {
        errors.push("escalation.hoursLate must be a number of zero or more.");
      }
    }
  } else if (r.escalation === undefined) {
    errors.push("escalation must be an object or null.");
  }

  // Status must follow from the findings, or the badge could say "ready" over an error.
  if (findingsUsable && oneOf(STATUSES, r.status)) {
    const expected =
      errorFindings > 0
        ? "blocked"
        : warningFindings > 0 || (escalationTier !== null && escalationTier !== "none")
          ? "needs_attention"
          : "ready";
    if (r.status !== expected) errors.push("status does not match findings.");
  }

  scanForSensitiveData(candidate, "result", errors);

  return { valid: errors.length === 0, errors };
}

/** Type guard form, for callers that only need the narrowed result. */
export function isValidAdjustmentPreviewResult(candidate: unknown): candidate is AdjustmentPreviewResult {
  return validateAdjustmentPreviewResult(candidate).valid;
}
