/**
 * Settlement confirmation progress validation (#1139).
 *
 * Validates inputs and outputs for settlement confirmation progress tracking
 * so malformed timestamps, unrecognized stages, conflicting counts, or unsafe
 * identifiers are caught without exposing salary, employee, or proof data.
 */

import {
  evaluateSettlementConfirmationProgress,
  type SettlementConfirmationProgress,
  type SettlementConfirmationProgressInput,
  type SettlementConfirmationSeverity,
  type SettlementConfirmationStage,
} from "@/lib/payroll/settlementConfirmationProgress";

export type SettlementProgressValidationSeverity = "error" | "warning";

export type SettlementProgressInputIssueCode =
  | "INPUT_MISSING"
  | "BATCH_ID_MISSING"
  | "BATCH_ID_INVALID"
  | "BATCH_ID_SENSITIVE_DATA"
  | "STAGE_UNRECOGNIZED"
  | "STATUS_UNRECOGNIZED"
  | "RECONCILIATION_STATUS_UNRECOGNIZED"
  | "TIMESTAMP_INVALID"
  | "TIMESTAMP_IN_FUTURE"
  | "TIMESTAMP_ORDER_INVALID"
  | "PAYMENT_COUNT_INVALID"
  | "CONFIRMED_COUNT_EXCEEDS_TOTAL"
  | "CONFLICTING_TERMINAL_STATE";

export type SettlementProgressOutputIssueCode =
  | "OUTPUT_MISSING"
  | "STAGE_INVALID"
  | "SEVERITY_INVALID"
  | "PROGRESS_PERCENT_OUT_OF_RANGE"
  | "SUMMARY_EMPTY"
  | "STAGES_EMPTY"
  | "ELAPSED_NEGATIVE"
  | "SENSITIVE_DATA_LEAK";

export interface SettlementProgressValidationIssue<TCode extends string = string> {
  code: TCode;
  field: string;
  severity: SettlementProgressValidationSeverity;
  message: string;
}

export interface SettlementProgressValidationResult<TCode extends string = string> {
  isValid: boolean;
  issues: SettlementProgressValidationIssue<TCode>[];
  errors: SettlementProgressValidationIssue<TCode>[];
  warnings: SettlementProgressValidationIssue<TCode>[];
}

export interface ValidatedSettlementConfirmationProgress {
  inputValidation: SettlementProgressValidationResult<SettlementProgressInputIssueCode>;
  outputValidation: SettlementProgressValidationResult<SettlementProgressOutputIssueCode>;
  progress: SettlementConfirmationProgress;
}

const SAFE_BATCH_ID_PATTERN = /^[a-zA-Z0-9._:-]{1,64}$/;
const SENSITIVE_PATTERN =
  /(@|\$\d|secret|private.?key|salary|0xzkproof|[GS][A-Z2-7]{55})/i;

const VALID_STAGES = new Set<string>([
  "pending_submission",
  "pending",
  "submitted",
  "in_flight",
  "processing",
  "confirmed_on_chain",
  "confirmed",
  "finalized",
  "settled",
  "reconciling",
  "reconciliation_pending",
  "reconciliation_complete",
  "reconciliation_matched",
  "settlement_failed",
  "failed",
]);

const VALID_STATUSES = new Set<string>([
  "pending",
  "submitted",
  "settled",
  "failed",
  "cancelled",
  "reconciling",
  "confirmed_on_chain",
]);

const VALID_RECONCILIATION_STATUSES = new Set<string>([
  "pending",
  "matched",
  "mismatched",
  "failed",
]);

const VALID_OUTPUT_STAGES = new Set<SettlementConfirmationStage>([
  "pending_submission",
  "submitted",
  "in_flight",
  "confirmed_on_chain",
  "reconciling",
  "reconciliation_complete",
  "settlement_failed",
]);

const VALID_SEVERITIES = new Set<SettlementConfirmationSeverity>([
  "info",
  "warning",
  "error",
  "success",
]);

function finalize<TCode extends string>(
  issues: SettlementProgressValidationIssue<TCode>[],
): SettlementProgressValidationResult<TCode> {
  const errors = issues.filter((issue) => issue.severity === "error");
  const warnings = issues.filter((issue) => issue.severity === "warning");
  return {
    isValid: errors.length === 0,
    issues,
    errors,
    warnings,
  };
}

function isValidEpochMs(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

export function validateSettlementConfirmationProgressInput(
  input: SettlementConfirmationProgressInput | null | undefined,
): SettlementProgressValidationResult<SettlementProgressInputIssueCode> {
  const issues: SettlementProgressValidationIssue<SettlementProgressInputIssueCode>[] = [];

  if (!input || typeof input !== "object") {
    issues.push({
      code: "INPUT_MISSING",
      field: "input",
      severity: "error",
      message: "Settlement confirmation progress input is required.",
    });
    return finalize(issues);
  }

  if (typeof input.batchId !== "string" || !input.batchId.trim()) {
    issues.push({
      code: "BATCH_ID_MISSING",
      field: "batchId",
      severity: "error",
      message: "A batch identifier is required.",
    });
  } else {
    const trimmed = input.batchId.trim();
    if (SENSITIVE_PATTERN.test(trimmed)) {
      issues.push({
        code: "BATCH_ID_SENSITIVE_DATA",
        field: "batchId",
        severity: "error",
        message: "Batch identifier must not contain sensitive or personal data.",
      });
    } else if (!SAFE_BATCH_ID_PATTERN.test(trimmed)) {
      issues.push({
        code: "BATCH_ID_INVALID",
        field: "batchId",
        severity: "error",
        message: "Batch identifier contains unsupported characters or exceeds length limits.",
      });
    }
  }

  if (
    input.currentStage !== undefined &&
    input.currentStage !== null &&
    input.currentStage !== ""
  ) {
    const normalized = String(input.currentStage).trim().toLowerCase();
    if (!VALID_STAGES.has(normalized)) {
      issues.push({
        code: "STAGE_UNRECOGNIZED",
        field: "currentStage",
        severity: "error",
        message: "Settlement confirmation stage is not recognized.",
      });
    }
  }

  if (input.status !== undefined && input.status !== null && input.status !== "") {
    const normalized = String(input.status).trim().toLowerCase();
    if (!VALID_STATUSES.has(normalized)) {
      issues.push({
        code: "STATUS_UNRECOGNIZED",
        field: "status",
        severity: "error",
        message: "Settlement status is not recognized.",
      });
    }
  }

  if (
    input.reconciliationStatus !== undefined &&
    input.reconciliationStatus !== null &&
    input.reconciliationStatus !== ""
  ) {
    const normalized = String(input.reconciliationStatus).trim().toLowerCase();
    if (!VALID_RECONCILIATION_STATUSES.has(normalized)) {
      issues.push({
        code: "RECONCILIATION_STATUS_UNRECOGNIZED",
        field: "reconciliationStatus",
        severity: "error",
        message: "Reconciliation status is not recognized.",
      });
    }
  }

  const now =
    input.now !== undefined && input.now !== null
      ? isValidEpochMs(input.now)
        ? input.now
        : null
      : Date.now();

  if (input.now !== undefined && input.now !== null && now === null) {
    issues.push({
      code: "TIMESTAMP_INVALID",
      field: "now",
      severity: "error",
      message: "Reference timestamp must be a finite non-negative epoch millisecond value.",
    });
  }

  const timestampFields: Array<
    ["submittedAt" | "confirmedAt" | "reconciliationStartedAt" | "reconciliationCompletedAt", unknown]
  > = [
    ["submittedAt", input.submittedAt],
    ["confirmedAt", input.confirmedAt],
    ["reconciliationStartedAt", input.reconciliationStartedAt],
    ["reconciliationCompletedAt", input.reconciliationCompletedAt],
  ];

  const validTimestamps: Record<string, number> = {};
  for (const [field, value] of timestampFields) {
    if (value === undefined || value === null) continue;
    if (!isValidEpochMs(value)) {
      issues.push({
        code: "TIMESTAMP_INVALID",
        field,
        severity: "error",
        message: `${field} must be a finite non-negative epoch millisecond value.`,
      });
      continue;
    }
    validTimestamps[field] = value;
    if (now !== null && value > now) {
      issues.push({
        code: "TIMESTAMP_IN_FUTURE",
        field,
        severity: "warning",
        message: `${field} is ahead of the reference timestamp.`,
      });
    }
  }

  const orderChecks: Array<[string, string]> = [
    ["submittedAt", "confirmedAt"],
    ["confirmedAt", "reconciliationStartedAt"],
    ["reconciliationStartedAt", "reconciliationCompletedAt"],
  ];

  for (const [earlier, later] of orderChecks) {
    if (
      validTimestamps[earlier] !== undefined &&
      validTimestamps[later] !== undefined &&
      validTimestamps[later] < validTimestamps[earlier]
    ) {
      issues.push({
        code: "TIMESTAMP_ORDER_INVALID",
        field: later,
        severity: "error",
        message: `${later} cannot precede ${earlier}.`,
      });
    }
  }

  if (input.paymentCount !== undefined) {
    if (
      typeof input.paymentCount !== "number" ||
      !Number.isInteger(input.paymentCount) ||
      input.paymentCount < 0
    ) {
      issues.push({
        code: "PAYMENT_COUNT_INVALID",
        field: "paymentCount",
        severity: "error",
        message: "paymentCount must be a non-negative integer.",
      });
    }
  }

  if (input.confirmedPaymentCount !== undefined) {
    if (
      typeof input.confirmedPaymentCount !== "number" ||
      !Number.isInteger(input.confirmedPaymentCount) ||
      input.confirmedPaymentCount < 0
    ) {
      issues.push({
        code: "PAYMENT_COUNT_INVALID",
        field: "confirmedPaymentCount",
        severity: "error",
        message: "confirmedPaymentCount must be a non-negative integer.",
      });
    }
  }

  if (
    typeof input.paymentCount === "number" &&
    Number.isInteger(input.paymentCount) &&
    input.paymentCount >= 0 &&
    typeof input.confirmedPaymentCount === "number" &&
    Number.isInteger(input.confirmedPaymentCount) &&
    input.confirmedPaymentCount > input.paymentCount
  ) {
    issues.push({
      code: "CONFIRMED_COUNT_EXCEEDS_TOTAL",
      field: "confirmedPaymentCount",
      severity: "error",
      message: "confirmedPaymentCount cannot exceed paymentCount.",
    });
  }

  if (
    input.isCancelled &&
    (input.currentStage === "reconciliation_complete" ||
      input.reconciliationStatus === "matched")
  ) {
    issues.push({
      code: "CONFLICTING_TERMINAL_STATE",
      field: "isCancelled",
      severity: "error",
      message: "A cancelled settlement cannot also be marked reconciliation complete.",
    });
  }

  return finalize(issues);
}

export function validateSettlementConfirmationProgressOutput(
  progress: SettlementConfirmationProgress | null | undefined,
): SettlementProgressValidationResult<SettlementProgressOutputIssueCode> {
  const issues: SettlementProgressValidationIssue<SettlementProgressOutputIssueCode>[] = [];

  if (!progress || typeof progress !== "object") {
    issues.push({
      code: "OUTPUT_MISSING",
      field: "progress",
      severity: "error",
      message: "Settlement confirmation progress payload is missing.",
    });
    return finalize(issues);
  }

  if (!VALID_OUTPUT_STAGES.has(progress.currentStage)) {
    issues.push({
      code: "STAGE_INVALID",
      field: "currentStage",
      severity: "error",
      message: "Evaluated stage is not a supported settlement confirmation stage.",
    });
  }

  if (!VALID_SEVERITIES.has(progress.severity)) {
    issues.push({
      code: "SEVERITY_INVALID",
      field: "severity",
      severity: "error",
      message: "Evaluated severity is not supported.",
    });
  }

  if (
    typeof progress.progressPercent !== "number" ||
    !Number.isFinite(progress.progressPercent) ||
    progress.progressPercent < 0 ||
    progress.progressPercent > 100
  ) {
    issues.push({
      code: "PROGRESS_PERCENT_OUT_OF_RANGE",
      field: "progressPercent",
      severity: "error",
      message: "progressPercent must be between 0 and 100.",
    });
  }

  if (typeof progress.summary !== "string" || !progress.summary.trim()) {
    issues.push({
      code: "SUMMARY_EMPTY",
      field: "summary",
      severity: "error",
      message: "Progress summary message must not be empty.",
    });
  }

  if (!Array.isArray(progress.stages) || progress.stages.length === 0) {
    issues.push({
      code: "STAGES_EMPTY",
      field: "stages",
      severity: "error",
      message: "Progress timeline stages must not be empty.",
    });
  }

  if (typeof progress.elapsedSeconds !== "number" || progress.elapsedSeconds < 0) {
    issues.push({
      code: "ELAPSED_NEGATIVE",
      field: "elapsedSeconds",
      severity: "warning",
      message: "elapsedSeconds should not be negative.",
    });
  }

  const copyToCheck = [progress.batchId, progress.summary, progress.currentStageMessage, progress.nextAction ?? ""].join(" ");
  if (SENSITIVE_PATTERN.test(copyToCheck)) {
    issues.push({
      code: "SENSITIVE_DATA_LEAK",
      field: "progress",
      severity: "error",
      message: "Settlement progress output must not contain sensitive payroll or identity data.",
    });
  }

  return finalize(issues);
}

export function evaluateValidatedSettlementConfirmationProgress(
  input: SettlementConfirmationProgressInput | null | undefined,
): ValidatedSettlementConfirmationProgress {
  const inputValidation = validateSettlementConfirmationProgressInput(input);
  const progress = evaluateSettlementConfirmationProgress(input);
  const outputValidation = validateSettlementConfirmationProgressOutput(progress);

  return {
    inputValidation,
    outputValidation,
    progress,
  };
}
