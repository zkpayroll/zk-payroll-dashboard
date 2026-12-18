/**
 * Settlement retry guidance validation module (#1057).
 *
 * Validates both the inputs supplied to settlement/payout batch retry guidance
 * evaluation and the resulting guidance payloads before they are surfaced to
 * operators. Ensures invalid states are caught predictably, invariants hold
 * across all outcomes, and sensitive payroll, salary, employee, or proof data
 * never leaks into errors, logs, or UI guidance.
 */

import {
  DEFAULT_PAYOUT_BATCH_MAX_RETRIES,
  evaluatePayoutBatchRetryGuidance,
  type PayoutBatchRetryEvaluationInput,
  type PayoutBatchRetryGuidance,
  type PayoutBatchRetryReasonCode,
  type RetryDecisionOutcome,
} from "@/lib/payroll/payoutBatchRetryGuidance";
import { validateSettlementReceiptId } from "@/lib/validation/settlementReceipt";

export type SettlementRetryValidationSeverity = "error" | "warning";

export type SettlementRetryInputIssueCode =
  | "PAYROLL_ID_MISSING"
  | "PAYROLL_ID_INVALID"
  | "PAYROLL_ID_SENSITIVE_DATA"
  | "ATTEMPT_INVALID"
  | "MAX_ATTEMPTS_INVALID"
  | "MAX_ATTEMPTS_OUT_OF_RANGE"
  | "ATTEMPT_EXCEEDS_MAX"
  | "RECEIPT_ID_INVALID"
  | "TRANSACTION_HASH_INVALID"
  | "STATUS_UNRECOGNIZED"
  | "RECONCILIATION_STATUS_UNRECOGNIZED"
  | "PAUSE_REASON_SENSITIVE_DATA"
  | "PAUSE_REASON_TOO_LONG"
  | "DISCREPANCIES_INVALID"
  | "DISCREPANCIES_SENSITIVE_DATA"
  | "CONFLICTING_SETTLEMENT_STATE"
  | "TIMESTAMP_INVALID"
  | "COOLDOWN_INVALID";

export type SettlementRetryOutputIssueCode =
  | "GUIDANCE_MISSING"
  | "OUTCOME_INVALID"
  | "REASON_INVALID"
  | "RETRY_FLAG_INCONSISTENT"
  | "ATTEMPT_BOUNDS_INVALID"
  | "SETTLED_RETRY_INVARIANT_VIOLATION"
  | "MAX_ATTEMPTS_INVARIANT_VIOLATION"
  | "GUIDANCE_COPY_EMPTY"
  | "REMEDIATION_HREF_UNSAFE"
  | "GUIDANCE_SENSITIVE_DATA_LEAK";

export interface SettlementRetryValidationIssue<
  TCode extends string = string,
> {
  code: TCode;
  field: string;
  severity: SettlementRetryValidationSeverity;
  message: string;
}

export interface SettlementRetryGuidanceInput
  extends PayoutBatchRetryEvaluationInput {
  /** Optional cooldown window in seconds between retry attempts. */
  cooldownSeconds?: number;
  /** Optional epoch ms of the previous settlement attempt. */
  lastAttemptAt?: number | null;
  /** Optional current epoch ms for deterministic timing validation. */
  now?: number;
}

export interface SettlementRetryValidationResult<
  TCode extends string = string,
> {
  isValid: boolean;
  issues: SettlementRetryValidationIssue<TCode>[];
  errors: SettlementRetryValidationIssue<TCode>[];
  warnings: SettlementRetryValidationIssue<TCode>[];
}

export interface ValidatedSettlementRetryGuidanceResult {
  inputValidation: SettlementRetryValidationResult<SettlementRetryInputIssueCode>;
  outputValidation: SettlementRetryValidationResult<SettlementRetryOutputIssueCode>;
  guidance: PayoutBatchRetryGuidance;
}

/** Upper safety bound for configurable maximum settlement retry attempts. */
export const MAX_SETTLEMENT_RETRY_ATTEMPTS_LIMIT = 10;

/** Maximum safe length for operator-facing pause reason strings. */
export const MAX_PAUSE_REASON_LENGTH = 240;

/** Safe opaque payroll run identifier pattern. */
const SAFE_PAYROLL_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_.:-]{1,127}$/;

/** Standard 64-hex transaction hash (with optional 0x prefix). */
const TRANSACTION_HASH_PATTERN = /^(?:0x)?[0-9a-fA-F]{64}$/;

/** Relative dashboard path starting with a single `/` (disallows `//` protocol-relative URLs). */
const SAFE_RELATIVE_HREF_PATTERN = /^\/(?!\/)[^\s]*$/;

const VALID_SETTLEMENT_STATUSES: ReadonlySet<string> = new Set([
  "pending",
  "processing",
  "reconciling",
  "failed",
  "verified",
  "settled",
  "cancelled",
]);

const VALID_RECONCILIATION_STATUSES: ReadonlySet<string> = new Set([
  "pending",
  "matched",
  "failed",
  "skipped",
]);

const VALID_OUTCOMES: ReadonlySet<RetryDecisionOutcome> = new Set([
  "allowed",
  "blocked",
  "deferred",
]);

const VALID_REASONS: ReadonlySet<PayoutBatchRetryReasonCode> = new Set([
  "CONTRACT_PAUSED",
  "PAYOUT_TOKEN_PAUSED",
  "ALREADY_SETTLED",
  "COMPANY_INACTIVE",
  "RUN_CANCELLED",
  "TREASURY_INSUFFICIENT",
  "APPROVAL_REJECTED",
  "COMPLIANCE_HOLD",
  "EXPIRED_PROOF",
  "DUPLICATE_BATCH",
  "RECONCILIATION_FAILED",
  "DISCREPANCIES_FOUND",
  "MAX_ATTEMPTS_EXCEEDED",
  "RETRY_WITHIN_POLICY",
]);

/**
 * Patterns indicating sensitive payroll, employee, wallet, or secret material
 * that must never appear in retry guidance inputs or rendered outputs.
 */
const SENSITIVE_DATA_PATTERNS: readonly RegExp[] = [
  /[$£€¥]\s?\d/,
  /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i,
  /\bG[A-Z2-7]{55}\b/,
  /\bS[A-Z2-7]{55}\b/,
  /\b\d{3}-\d{2}-\d{4}\b/,
  /\b(?:private[_-]?key|secret[_-]?key|seed[_-]?phrase|mnemonic)\b/i,
];

/**
 * Returns true if the supplied string matches any sensitive data pattern
 * (currency amounts, email addresses, Stellar public/secret keys, SSNs, or
 * credential keywords).
 */
export function containsSensitiveSettlementData(value: string): boolean {
  return SENSITIVE_DATA_PATTERNS.some((pattern) => pattern.test(value));
}

function toValidationResult<TCode extends string>(
  issues: SettlementRetryValidationIssue<TCode>[],
): SettlementRetryValidationResult<TCode> {
  const errors = issues.filter((issue) => issue.severity === "error");
  const warnings = issues.filter((issue) => issue.severity === "warning");
  return {
    isValid: errors.length === 0,
    issues,
    errors,
    warnings,
  };
}

/**
 * Validates settlement retry guidance evaluation input before computing
 * operator guidance. Pure function: never throws, never mutates inputs, and
 * never echoes sensitive values in validation messages.
 */
export function validateSettlementRetryGuidanceInput(
  input: SettlementRetryGuidanceInput | null | undefined,
): SettlementRetryValidationResult<SettlementRetryInputIssueCode> {
  const issues: SettlementRetryValidationIssue<SettlementRetryInputIssueCode>[] =
    [];

  if (!input || typeof input !== "object") {
    issues.push({
      code: "PAYROLL_ID_MISSING",
      field: "payrollId",
      severity: "error",
      message: "Settlement retry guidance input is missing a payroll identifier.",
    });
    return toValidationResult(issues);
  }

  // 1. Payroll ID validation
  if (typeof input.payrollId !== "string" || input.payrollId.trim().length === 0) {
    issues.push({
      code: "PAYROLL_ID_MISSING",
      field: "payrollId",
      severity: "error",
      message: "Payroll identifier is required to evaluate settlement retry guidance.",
    });
  } else {
    const trimmedId = input.payrollId.trim();
    if (containsSensitiveSettlementData(trimmedId)) {
      issues.push({
        code: "PAYROLL_ID_SENSITIVE_DATA",
        field: "payrollId",
        severity: "error",
        message:
          "Payroll identifier appears to contain sensitive data and was rejected.",
      });
    } else if (!SAFE_PAYROLL_ID_PATTERN.test(trimmedId)) {
      issues.push({
        code: "PAYROLL_ID_INVALID",
        field: "payrollId",
        severity: "error",
        message:
          "Payroll identifier must be an opaque alphanumeric identifier (2-128 characters).",
      });
    }
  }

  // 2. Attempt and maxAttempts validation
  let resolvedMaxAttempts = DEFAULT_PAYOUT_BATCH_MAX_RETRIES;
  if (input.maxAttempts !== undefined) {
    if (
      typeof input.maxAttempts !== "number" ||
      !Number.isFinite(input.maxAttempts) ||
      !Number.isInteger(input.maxAttempts)
    ) {
      issues.push({
        code: "MAX_ATTEMPTS_INVALID",
        field: "maxAttempts",
        severity: "error",
        message: "Maximum retry attempts must be a finite whole number.",
      });
    } else if (
      input.maxAttempts < 1 ||
      input.maxAttempts > MAX_SETTLEMENT_RETRY_ATTEMPTS_LIMIT
    ) {
      issues.push({
        code: "MAX_ATTEMPTS_OUT_OF_RANGE",
        field: "maxAttempts",
        severity: "error",
        message: `Maximum retry attempts must be between 1 and ${MAX_SETTLEMENT_RETRY_ATTEMPTS_LIMIT}.`,
      });
    } else {
      resolvedMaxAttempts = input.maxAttempts;
    }
  }

  if (input.attempt !== undefined) {
    if (
      typeof input.attempt !== "number" ||
      !Number.isFinite(input.attempt) ||
      !Number.isInteger(input.attempt) ||
      input.attempt < 1
    ) {
      issues.push({
        code: "ATTEMPT_INVALID",
        field: "attempt",
        severity: "error",
        message: "Retry attempt number must be a positive whole number (>= 1).",
      });
    } else if (input.attempt > resolvedMaxAttempts) {
      issues.push({
        code: "ATTEMPT_EXCEEDS_MAX",
        field: "attempt",
        severity: "warning",
        message: `Retry attempt ${input.attempt} exceeds the configured maximum of ${resolvedMaxAttempts}; guidance will defer further retries.`,
      });
    }
  }

  // 3. Receipt ID validation (when provided)
  if (input.receiptId !== undefined && input.receiptId !== null) {
    if (typeof input.receiptId !== "string" || input.receiptId.trim().length === 0) {
      issues.push({
        code: "RECEIPT_ID_INVALID",
        field: "receiptId",
        severity: "error",
        message: "Settlement receipt ID must be a non-empty identifier when provided.",
      });
    } else if (containsSensitiveSettlementData(input.receiptId)) {
      issues.push({
        code: "RECEIPT_ID_INVALID",
        field: "receiptId",
        severity: "error",
        message: "Settlement receipt ID contains disallowed sensitive data.",
      });
    } else {
      const receiptValidation = validateSettlementReceiptId(input.receiptId);
      if (!receiptValidation.isValid) {
        issues.push({
          code: "RECEIPT_ID_INVALID",
          field: "receiptId",
          severity: "warning",
          message:
            receiptValidation.message ??
            "Settlement receipt ID does not match the expected rcpt_<identifier> format.",
        });
      }
    }
  }

  // 4. Transaction Hash validation (when provided)
  if (input.transactionHash !== undefined && input.transactionHash !== null) {
    if (
      typeof input.transactionHash !== "string" ||
      !TRANSACTION_HASH_PATTERN.test(input.transactionHash.trim())
    ) {
      issues.push({
        code: "TRANSACTION_HASH_INVALID",
        field: "transactionHash",
        severity: "error",
        message:
          "Transaction hash must be a 64-character hexadecimal string (optional 0x prefix).",
      });
    }
  }

  // 5. Status & Reconciliation Status validation
  if (input.status !== undefined && input.status !== null) {
    if (
      typeof input.status !== "string" ||
      !VALID_SETTLEMENT_STATUSES.has(input.status)
    ) {
      issues.push({
        code: "STATUS_UNRECOGNIZED",
        field: "status",
        severity: "error",
        message: "Payroll settlement status is unrecognized.",
      });
    }
  }

  if (
    input.reconciliationStatus !== undefined &&
    input.reconciliationStatus !== null
  ) {
    if (
      typeof input.reconciliationStatus !== "string" ||
      !VALID_RECONCILIATION_STATUSES.has(input.reconciliationStatus)
    ) {
      issues.push({
        code: "RECONCILIATION_STATUS_UNRECOGNIZED",
        field: "reconciliationStatus",
        severity: "error",
        message: "Reconciliation status is unrecognized.",
      });
    }
  }

  // 6. Pause reason privacy & length checks
  if (input.pauseReason !== undefined && input.pauseReason !== null) {
    if (typeof input.pauseReason !== "string") {
      issues.push({
        code: "PAUSE_REASON_TOO_LONG",
        field: "pauseReason",
        severity: "error",
        message: "Contract pause reason must be a plain text string.",
      });
    } else {
      if (containsSensitiveSettlementData(input.pauseReason)) {
        issues.push({
          code: "PAUSE_REASON_SENSITIVE_DATA",
          field: "pauseReason",
          severity: "error",
          message:
            "Contract pause reason contains sensitive information and cannot be surfaced.",
        });
      }
      if (input.pauseReason.length > MAX_PAUSE_REASON_LENGTH) {
        issues.push({
          code: "PAUSE_REASON_TOO_LONG",
          field: "pauseReason",
          severity: "warning",
          message: `Contract pause reason exceeds ${MAX_PAUSE_REASON_LENGTH} characters and should be summarized.`,
        });
      }
    }
  }

  // 7. Discrepancies array validation
  if (input.discrepancies !== undefined && input.discrepancies !== null) {
    if (!Array.isArray(input.discrepancies)) {
      issues.push({
        code: "DISCREPANCIES_INVALID",
        field: "discrepancies",
        severity: "error",
        message: "Reconciliation discrepancies must be provided as a list of summary strings.",
      });
    } else {
      const hasNonString = input.discrepancies.some(
        (item) => typeof item !== "string",
      );
      if (hasNonString) {
        issues.push({
          code: "DISCREPANCIES_INVALID",
          field: "discrepancies",
          severity: "error",
          message: "All reconciliation discrepancy entries must be strings.",
        });
      } else if (
        input.discrepancies.some((item) => containsSensitiveSettlementData(item))
      ) {
        issues.push({
          code: "DISCREPANCIES_SENSITIVE_DATA",
          field: "discrepancies",
          severity: "error",
          message:
            "Reconciliation discrepancy entries must not contain sensitive payroll or wallet data.",
        });
      }
    }
  }

  // 8. Timing & Cooldown validation
  if (input.cooldownSeconds !== undefined) {
    if (
      typeof input.cooldownSeconds !== "number" ||
      !Number.isFinite(input.cooldownSeconds) ||
      input.cooldownSeconds < 0
    ) {
      issues.push({
        code: "COOLDOWN_INVALID",
        field: "cooldownSeconds",
        severity: "error",
        message: "Retry cooldown duration must be a finite non-negative number of seconds.",
      });
    }
  }

  if (input.lastAttemptAt !== undefined && input.lastAttemptAt !== null) {
    const nowMs =
      typeof input.now === "number" && Number.isFinite(input.now)
        ? input.now
        : Date.now();
    if (
      typeof input.lastAttemptAt !== "number" ||
      !Number.isFinite(input.lastAttemptAt) ||
      input.lastAttemptAt <= 0
    ) {
      issues.push({
        code: "TIMESTAMP_INVALID",
        field: "lastAttemptAt",
        severity: "error",
        message: "Last attempt timestamp must be a valid positive epoch millisecond value.",
      });
    } else if (input.lastAttemptAt > nowMs) {
      issues.push({
        code: "TIMESTAMP_INVALID",
        field: "lastAttemptAt",
        severity: "warning",
        message:
          "Last attempt timestamp is in the future relative to the evaluation clock.",
      });
    }
  }

  // 9. Cross-field state consistency warnings
  if (input.isSettled && (input.status === "failed" || input.status === "cancelled")) {
    issues.push({
      code: "CONFLICTING_SETTLEMENT_STATE",
      field: "status",
      severity: "warning",
      message:
        "Batch is marked settled while status indicates a non-settled state; settlement safety will take precedence.",
    });
  }

  return toValidationResult(issues);
}

/**
 * Validates a computed `PayoutBatchRetryGuidance` object for structural
 * correctness, decision invariants, safe navigation links, and privacy safety.
 */
export function validateSettlementRetryGuidanceOutput(
  guidance: PayoutBatchRetryGuidance | null | undefined,
): SettlementRetryValidationResult<SettlementRetryOutputIssueCode> {
  const issues: SettlementRetryValidationIssue<SettlementRetryOutputIssueCode>[] =
    [];

  if (!guidance || typeof guidance !== "object") {
    issues.push({
      code: "GUIDANCE_MISSING",
      field: "guidance",
      severity: "error",
      message: "Settlement retry guidance payload is missing.",
    });
    return toValidationResult(issues);
  }

  if (!VALID_OUTCOMES.has(guidance.outcome)) {
    issues.push({
      code: "OUTCOME_INVALID",
      field: "outcome",
      severity: "error",
      message: "Settlement retry guidance outcome is unrecognized.",
    });
  }

  if (!VALID_REASONS.has(guidance.reason)) {
    issues.push({
      code: "REASON_INVALID",
      field: "reason",
      severity: "error",
      message: "Settlement retry guidance reason code is unrecognized.",
    });
  }

  // Outcome vs canRetry invariant
  if (guidance.outcome === "allowed" && !guidance.canRetry) {
    issues.push({
      code: "RETRY_FLAG_INCONSISTENT",
      field: "canRetry",
      severity: "error",
      message: "Allowed retry guidance must set canRetry to true.",
    });
  }
  if (
    (guidance.outcome === "blocked" || guidance.outcome === "deferred") &&
    guidance.canRetry
  ) {
    issues.push({
      code: "RETRY_FLAG_INCONSISTENT",
      field: "canRetry",
      severity: "error",
      message: "Blocked or deferred retry guidance must set canRetry to false.",
    });
  }

  // Attempt bounds invariant
  if (
    !Number.isFinite(guidance.attempt) ||
    guidance.attempt < 1 ||
    !Number.isFinite(guidance.maxAttempts) ||
    guidance.maxAttempts < 1 ||
    !Number.isFinite(guidance.remainingAttempts) ||
    guidance.remainingAttempts < 0 ||
    guidance.remainingAttempts > guidance.maxAttempts
  ) {
    issues.push({
      code: "ATTEMPT_BOUNDS_INVALID",
      field: "attempt",
      severity: "error",
      message: "Retry attempt counters violate valid policy bounds.",
    });
  }

  // Duplicate payout safety invariant
  if (
    guidance.reason === "ALREADY_SETTLED" &&
    (guidance.canRetry ||
      guidance.outcome !== "blocked" ||
      guidance.remainingAttempts !== 0)
  ) {
    issues.push({
      code: "SETTLED_RETRY_INVARIANT_VIOLATION",
      field: "reason",
      severity: "error",
      message:
        "Already-settled batches must always be blocked with zero remaining attempts.",
    });
  }

  // Max attempts deferred invariant
  if (
    guidance.reason === "MAX_ATTEMPTS_EXCEEDED" &&
    (guidance.canRetry ||
      guidance.outcome !== "deferred" ||
      guidance.remainingAttempts !== 0)
  ) {
    issues.push({
      code: "MAX_ATTEMPTS_INVARIANT_VIOLATION",
      field: "reason",
      severity: "error",
      message:
        "Exhausted retry attempts must be deferred with zero remaining attempts.",
    });
  }

  // Operator-facing copy checks
  if (
    typeof guidance.title !== "string" ||
    guidance.title.trim().length === 0 ||
    typeof guidance.message !== "string" ||
    guidance.message.trim().length === 0 ||
    typeof guidance.guidance !== "string" ||
    guidance.guidance.trim().length === 0 ||
    !Array.isArray(guidance.nextSteps) ||
    guidance.nextSteps.length === 0
  ) {
    issues.push({
      code: "GUIDANCE_COPY_EMPTY",
      field: "guidance",
      severity: "error",
      message:
        "Settlement retry guidance must include non-empty title, message, guidance text, and next steps.",
    });
  }

  // Safe relative remediation link check
  if (
    guidance.remediationHref !== undefined &&
    (typeof guidance.remediationHref !== "string" ||
      !SAFE_RELATIVE_HREF_PATTERN.test(guidance.remediationHref))
  ) {
    issues.push({
      code: "REMEDIATION_HREF_UNSAFE",
      field: "remediationHref",
      severity: "error",
      message: "Remediation link must be a safe internal dashboard path.",
    });
  }

  // Privacy leak check across operator-facing strings
  const textFields = [
    guidance.payrollId,
    guidance.title,
    guidance.message,
    guidance.guidance,
    ...(Array.isArray(guidance.nextSteps) ? guidance.nextSteps : []),
  ].filter((value): value is string => typeof value === "string");

  if (textFields.some((text) => containsSensitiveSettlementData(text))) {
    issues.push({
      code: "GUIDANCE_SENSITIVE_DATA_LEAK",
      field: "guidance",
      severity: "error",
      message:
        "Settlement retry guidance contains sensitive data and must not be displayed.",
    });
  }

  return toValidationResult(issues);
}

/**
 * Validates retry guidance inputs, evaluates privacy-safe settlement retry
 * guidance (scrubbing any sensitive pause reason if present), and validates
 * the resulting output invariants.
 */
export function evaluateValidatedSettlementRetryGuidance(
  input: SettlementRetryGuidanceInput,
): ValidatedSettlementRetryGuidanceResult {
  const inputValidation = validateSettlementRetryGuidanceInput(input);

  // Strip potentially sensitive pauseReason before evaluating operator-facing guidance
  const sanitizedInput: PayoutBatchRetryEvaluationInput = {
    ...input,
    payrollId:
      typeof input?.payrollId === "string" &&
      SAFE_PAYROLL_ID_PATTERN.test(input.payrollId.trim()) &&
      !containsSensitiveSettlementData(input.payrollId.trim())
        ? input.payrollId.trim()
        : "unknown-payroll",
    pauseReason:
      typeof input?.pauseReason === "string" &&
      !containsSensitiveSettlementData(input.pauseReason)
        ? input.pauseReason.slice(0, MAX_PAUSE_REASON_LENGTH)
        : null,
  };

  const guidance = evaluatePayoutBatchRetryGuidance(sanitizedInput);
  const outputValidation = validateSettlementRetryGuidanceOutput(guidance);

  return {
    inputValidation,
    outputValidation,
    guidance,
  };
}
