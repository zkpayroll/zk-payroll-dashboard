/**
 * Validation rules for batch execution progress snapshots.
 * Ensures counters, phase transitions, timestamps, and privacy boundaries hold.
 */

import type { BatchExecutionPhase, BatchExecutionProgressSnapshot } from "./batchExecutionProgress";

export interface BatchProgressValidationResult {
  isValid: boolean;
  errors: string[];
  warnings: string[];
}

const VALID_PHASES: ReadonlySet<string> = new Set([
  "queued",
  "proving",
  "submitting",
  "confirming",
  "completed",
  "partial_failure",
  "failed",
]);

const SENSITIVE_KEYS: ReadonlySet<string> = new Set([
  "salary",
  "salaries",
  "amount",
  "employeename",
  "proof",
  "zkproof",
  "witness",
]);

export function validateBatchExecutionProgress(
  snapshot: BatchExecutionProgressSnapshot & Record<string, unknown>,
): BatchProgressValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!snapshot || typeof snapshot !== "object") {
    return {
      isValid: false,
      errors: ["Invalid batch execution progress snapshot"],
      warnings: [],
    };
  }

  if (!snapshot.batchId || typeof snapshot.batchId !== "string" || snapshot.batchId.trim() === "") {
    errors.push("Batch progress snapshot missing batchId");
  }

  if (!VALID_PHASES.has(snapshot.phase)) {
    errors.push(`Unsupported batch execution phase: ${String(snapshot.phase)}`);
  }

  for (const key of Object.keys(snapshot)) {
    if (SENSITIVE_KEYS.has(key.toLowerCase())) {
      errors.push(`Batch progress snapshot must not contain sensitive field "${key}"`);
    }
  }

  const counts = [
    ["totalItems", snapshot.totalItems],
    ["processedItems", snapshot.processedItems],
    ["succeededItems", snapshot.succeededItems],
    ["failedItems", snapshot.failedItems],
  ] as const;

  for (const [name, val] of counts) {
    if (typeof val !== "number" || !Number.isInteger(val) || val < 0) {
      errors.push(`${name} must be a non-negative integer`);
    }
  }

  if (errors.length === 0) {
    if (snapshot.processedItems !== snapshot.succeededItems + snapshot.failedItems) {
      errors.push("processedItems must equal succeededItems + failedItems");
    }
    if (snapshot.processedItems > snapshot.totalItems) {
      errors.push("processedItems cannot exceed totalItems");
    }

    const phase = snapshot.phase as BatchExecutionPhase;
    if (phase === "completed") {
      if (snapshot.processedItems !== snapshot.totalItems) {
        errors.push('Phase "completed" requires processedItems === totalItems');
      }
      if (snapshot.failedItems > 0) {
        errors.push('Phase "completed" cannot have failedItems > 0');
      }
    }

    if (phase === "partial_failure" && snapshot.failedItems === 0) {
      errors.push('Phase "partial_failure" requires failedItems > 0');
    }

    if (snapshot.totalItems === 0 && phase !== "queued" && phase !== "failed") {
      warnings.push("Batch has totalItems = 0");
    }
  }

  if (snapshot.startedAt && snapshot.updatedAt) {
    const startMs = Date.parse(snapshot.startedAt);
    const updateMs = Date.parse(snapshot.updatedAt);
    if (Number.isNaN(startMs) || Number.isNaN(updateMs)) {
      errors.push("Invalid startedAt or updatedAt timestamp");
    } else if (updateMs < startMs) {
      errors.push("updatedAt cannot precede startedAt");
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
  };
}
