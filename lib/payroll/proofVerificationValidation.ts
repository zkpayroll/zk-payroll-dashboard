/**
 * Proof verification validation module (#1060).
 *
 * Validates payroll ZK proof verification inputs and lifecycle state before
 * submission or reconciliation so operators receive clear, actionable,
 * privacy-safe diagnostics.
 *
 * Privacy guarantee:
 * Never echoes raw proof payloads, witnesses, salary values, employee
 * identities, wallet addresses, or unvalidated user input strings in error
 * messages, warnings, or summaries. Only opaque codes, normalized valid
 * references, and shortened key fingerprints are surfaced.
 */

import {
  validateProofReference,
  PROOF_REFERENCE_RECOVERY_HINT,
} from "@/lib/validation/proofReference";
import { fingerprintKeyId } from "@/lib/zk/verificationKeyMismatch";
import type { ProofLifecycleState } from "@/stores/proofStatus";

export type ProofVerificationValidationStatus = "valid" | "warning" | "invalid";

export type ProofVerificationIssueSeverity = "error" | "warning";

export type ProofVerificationIssueCode =
  | "PROOF_REFERENCE_EMPTY"
  | "PROOF_REFERENCE_UNSUPPORTED_FORMAT"
  | "PROOF_REFERENCE_MALFORMED"
  | "VERIFICATION_KEY_MISSING"
  | "VERIFICATION_KEY_INVALID"
  | "VERIFICATION_KEY_MISMATCH"
  | "CIRCUIT_VERSION_INVALID"
  | "CIRCUIT_VERSION_MISMATCH"
  | "PROOF_STATUS_EXPIRED"
  | "PROOF_STATUS_FAILED"
  | "PROOF_STATUS_NOT_READY"
  | "PROOF_TIMESTAMP_INVALID"
  | "PROOF_TIMESTAMP_WINDOW_INVALID"
  | "PROOF_EXPIRED"
  | "PROOF_GENERATED_IN_FUTURE"
  | "PUBLIC_SIGNAL_COUNT_INVALID"
  | "PUBLIC_SIGNAL_COUNT_MISMATCH"
  | "PERIOD_FINALIZED";

export interface ProofVerificationValidationIssue {
  code: ProofVerificationIssueCode;
  field:
    | "proofReference"
    | "verificationKeyId"
    | "circuitVersion"
    | "proofStatus"
    | "timestamps"
    | "publicSignalCount"
    | "period";
  severity: ProofVerificationIssueSeverity;
  message: string;
  remediation: string;
}

export interface ProofVerificationValidationInput {
  /** Proof reference ID emitted by the ZK proof pipeline. */
  proofReference?: string | null;
  /** Verification key identifier associated with the proof. */
  verificationKeyId?: string | null;
  /** Verification key identifier currently configured on the verifier. */
  expectedVerificationKeyId?: string | null;
  /** Circuit version used to generate the proof. */
  circuitVersion?: string | null;
  /** Circuit version expected by the verifier. */
  expectedCircuitVersion?: string | null;
  /** Current lifecycle state of the proof. */
  proofStatus?: ProofLifecycleState | null;
  /** ISO-8601 string or epoch ms when the proof was generated. */
  generatedAt?: string | number | null;
  /** ISO-8601 string or epoch ms when the proof expires. */
  expiresAt?: string | number | null;
  /** Reference wall-clock time in epoch ms (defaults to Date.now()). */
  now?: number;
  /** Number of public signals included in the proof. */
  publicSignalCount?: number | null;
  /** Expected number of public signals for the target circuit. */
  expectedPublicSignalCount?: number | null;
  /** True if the payroll period is finalized and immutable. */
  isPeriodFinalized?: boolean;
  /** Require a verificationKeyId to be present. Defaults to false. */
  requireVerificationKey?: boolean;
}

export interface ProofVerificationValidationResult {
  status: ProofVerificationValidationStatus;
  isValid: boolean;
  canProceed: boolean;
  normalizedReference: string | null;
  keyFingerprint: string | null;
  expectedKeyFingerprint: string | null;
  circuitVersion: string | null;
  issues: ProofVerificationValidationIssue[];
  errors: ProofVerificationValidationIssue[];
  warnings: ProofVerificationValidationIssue[];
  summary: string;
  checkedFields: string[];
}

export const PROOF_VERIFICATION_VALIDATION_STATUS_LABELS: Record<
  ProofVerificationValidationStatus,
  string
> = {
  valid: "Verification Ready",
  warning: "Action Recommended",
  invalid: "Validation Failed",
};

/** Safe identifier pattern for circuit versions (no spaces or sensitive punctuation). */
const SAFE_CIRCUIT_VERSION = /^[A-Za-z0-9][A-Za-z0-9_.:-]{1,63}$/;

/** Maximum tolerated forward clock skew for `generatedAt` (5 minutes). */
const MAX_CLOCK_SKEW_MS = 5 * 60 * 1_000;

/** Known proof lifecycle states. */
const VALID_PROOF_STATUSES: ReadonlySet<ProofLifecycleState> = new Set([
  "queued",
  "generating",
  "ready",
  "submitted",
  "verified",
  "failed",
  "expired",
]);

function parseTimestampMs(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") {
    return Number.isFinite(value) && value > 0 ? value : Number.NaN;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return null;
    const parsed = Date.parse(trimmed);
    return Number.isNaN(parsed) ? Number.NaN : parsed;
  }
  return Number.NaN;
}

function normalizeCircuitVersion(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!SAFE_CIRCUIT_VERSION.test(trimmed)) return null;
  return trimmed;
}

function isNonNegativeSafeInteger(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    Number.isInteger(value) &&
    value >= 0
  );
}

/**
 * Validates proof verification parameters and lifecycle state.
 * Pure function: never throws on untrusted input, never mutates arguments,
 * and never leaks sensitive payroll or proof data in output strings.
 */
export function validateProofVerification(
  input: ProofVerificationValidationInput | null | undefined,
): ProofVerificationValidationResult {
  const safeInput: ProofVerificationValidationInput =
    input && typeof input === "object" ? input : {};
  const issues: ProofVerificationValidationIssue[] = [];
  const checkedFields: string[] = [];

  // 1. Proof Reference Validation
  checkedFields.push("proofReference");
  const rawReference =
    typeof safeInput.proofReference === "string" ? safeInput.proofReference : "";
  const refResult = validateProofReference(rawReference);
  let normalizedReference: string | null = null;

  if (refResult.isValid) {
    normalizedReference = refResult.normalized;
  } else if (refResult.reason === "empty") {
    issues.push({
      code: "PROOF_REFERENCE_EMPTY",
      field: "proofReference",
      severity: "error",
      message:
        refResult.message ??
        "Proof reference is required before verification can proceed.",
      remediation: PROOF_REFERENCE_RECOVERY_HINT,
    });
  } else if (refResult.reason === "unsupported_format") {
    issues.push({
      code: "PROOF_REFERENCE_UNSUPPORTED_FORMAT",
      field: "proofReference",
      severity: "error",
      message:
        refResult.message ??
        "This proof reference format is not supported by the current verifier.",
      remediation:
        "Generate a new proof using the current ZK payroll pipeline to obtain a zkp_ref_ reference.",
    });
  } else {
    issues.push({
      code: "PROOF_REFERENCE_MALFORMED",
      field: "proofReference",
      severity: "error",
      message:
        refResult.message ??
        "Proof reference does not match the required zkp_ref_YYYYMMDD_NNN format.",
      remediation: PROOF_REFERENCE_RECOVERY_HINT,
    });
  }

  // 2. Finalized Period Lock Check
  if (safeInput.isPeriodFinalized !== undefined) {
    checkedFields.push("period");
    if (safeInput.isPeriodFinalized) {
      issues.push({
        code: "PERIOD_FINALIZED",
        field: "period",
        severity: "error",
        message:
          "This payroll period has already been finalized and is immutable.",
        remediation:
          "Do not submit or re-verify proofs for a finalized period. Create a new payroll run in an open period instead.",
      });
    }
  }

  // 3. Verification Key Validation & Mismatch Detection
  const hasReportedKey =
    safeInput.verificationKeyId !== undefined &&
    safeInput.verificationKeyId !== null &&
    String(safeInput.verificationKeyId).trim().length > 0;
  const hasExpectedKey =
    safeInput.expectedVerificationKeyId !== undefined &&
    safeInput.expectedVerificationKeyId !== null &&
    String(safeInput.expectedVerificationKeyId).trim().length > 0;

  let keyFingerprint: string | null = null;
  let expectedKeyFingerprint: string | null = null;

  if (safeInput.requireVerificationKey || hasReportedKey || hasExpectedKey) {
    checkedFields.push("verificationKeyId");

    if (safeInput.requireVerificationKey && !hasReportedKey) {
      issues.push({
        code: "VERIFICATION_KEY_MISSING",
        field: "verificationKeyId",
        severity: "error",
        message: "Verification key identifier is required for proof verification.",
        remediation:
          "Confirm the proof metadata includes the verification key identifier configured for this circuit.",
      });
    }

    if (hasReportedKey) {
      keyFingerprint = fingerprintKeyId(safeInput.verificationKeyId);
      if (keyFingerprint === null) {
        issues.push({
          code: "VERIFICATION_KEY_INVALID",
          field: "verificationKeyId",
          severity: "error",
          message:
            "Verification key identifier has an invalid format and was rejected for safety.",
          remediation:
            "Use an opaque alphanumeric verification key identifier without spaces or raw key material.",
        });
      }
    }

    if (hasExpectedKey) {
      expectedKeyFingerprint = fingerprintKeyId(
        safeInput.expectedVerificationKeyId,
      );
      if (expectedKeyFingerprint === null) {
        issues.push({
          code: "VERIFICATION_KEY_INVALID",
          field: "verificationKeyId",
          severity: "error",
          message:
            "Configured verifier key identifier has an invalid format.",
          remediation:
            "Contact your platform administrator to review verifier key configuration.",
        });
      }
    }

    if (
      hasReportedKey &&
      hasExpectedKey &&
      keyFingerprint !== null &&
      expectedKeyFingerprint !== null &&
      String(safeInput.verificationKeyId).trim() !==
        String(safeInput.expectedVerificationKeyId).trim()
    ) {
      issues.push({
        code: "VERIFICATION_KEY_MISMATCH",
        field: "verificationKeyId",
        severity: "error",
        message: `Proof verification key (${keyFingerprint}) does not match the active verifier key (${expectedKeyFingerprint}).`,
        remediation:
          "Do not retry the same proof. Generate a fresh proof against the active circuit verification key or verify key configuration with an administrator.",
      });
    }
  }

  // 4. Circuit Version Validation
  const hasCircuitVersion =
    safeInput.circuitVersion !== undefined &&
    safeInput.circuitVersion !== null &&
    String(safeInput.circuitVersion).trim().length > 0;
  const hasExpectedCircuit =
    safeInput.expectedCircuitVersion !== undefined &&
    safeInput.expectedCircuitVersion !== null &&
    String(safeInput.expectedCircuitVersion).trim().length > 0;

  let circuitVersion: string | null = null;

  if (hasCircuitVersion || hasExpectedCircuit) {
    checkedFields.push("circuitVersion");

    if (hasCircuitVersion) {
      circuitVersion = normalizeCircuitVersion(safeInput.circuitVersion);
      if (circuitVersion === null) {
        issues.push({
          code: "CIRCUIT_VERSION_INVALID",
          field: "circuitVersion",
          severity: "error",
          message: "Proof circuit version identifier is malformed.",
          remediation:
            "Ensure the proof metadata reports a valid circuit version identifier (for example, v1.2.0).",
        });
      }
    }

    const expectedCircuit = hasExpectedCircuit
      ? normalizeCircuitVersion(safeInput.expectedCircuitVersion)
      : null;

    if (hasExpectedCircuit && expectedCircuit === null) {
      issues.push({
        code: "CIRCUIT_VERSION_INVALID",
        field: "circuitVersion",
        severity: "error",
        message: "Expected verifier circuit version identifier is malformed.",
        remediation:
          "Confirm the verifier circuit version setting in administrative configuration.",
      });
    }

    if (
      circuitVersion !== null &&
      expectedCircuit !== null &&
      circuitVersion !== expectedCircuit
    ) {
      issues.push({
        code: "CIRCUIT_VERSION_MISMATCH",
        field: "circuitVersion",
        severity: "error",
        message: `Proof circuit version (${circuitVersion}) does not match the expected verifier circuit (${expectedCircuit}).`,
        remediation:
          "Regenerate the payroll proof using the current circuit version before attempting verification.",
      });
    }
  }

  // 5. Proof Lifecycle State Validation
  if (safeInput.proofStatus !== undefined && safeInput.proofStatus !== null) {
    checkedFields.push("proofStatus");

    if (!VALID_PROOF_STATUSES.has(safeInput.proofStatus)) {
      issues.push({
        code: "PROOF_STATUS_NOT_READY",
        field: "proofStatus",
        severity: "error",
        message: "Proof lifecycle status is unrecognized and cannot be verified.",
        remediation:
          "Refresh proof status and confirm generation completed before verifying.",
      });
    } else if (safeInput.proofStatus === "expired") {
      issues.push({
        code: "PROOF_STATUS_EXPIRED",
        field: "proofStatus",
        severity: "error",
        message: "This zero-knowledge proof has expired and can no longer be verified.",
        remediation:
          "Generate a fresh proof in the Execute workflow before submitting.",
      });
    } else if (safeInput.proofStatus === "failed") {
      issues.push({
        code: "PROOF_STATUS_FAILED",
        field: "proofStatus",
        severity: "error",
        message: "Proof generation failed; verification cannot proceed with an incomplete proof.",
        remediation:
          "Regenerate the proof and confirm it reaches Ready status before verifying.",
      });
    } else if (
      safeInput.proofStatus === "queued" ||
      safeInput.proofStatus === "generating"
    ) {
      issues.push({
        code: "PROOF_STATUS_NOT_READY",
        field: "proofStatus",
        severity: "warning",
        message:
          "Proof generation is still in progress. Verification should wait until the proof is ready.",
        remediation:
          "Wait for proof synthesis to complete before running on-chain verification.",
      });
    }
  }

  // 6. Timestamp & Freshness Validation
  if (
    safeInput.generatedAt !== undefined ||
    safeInput.expiresAt !== undefined
  ) {
    checkedFields.push("timestamps");
    const nowMs =
      typeof safeInput.now === "number" && Number.isFinite(safeInput.now)
        ? safeInput.now
        : Date.now();
    const generatedMs = parseTimestampMs(safeInput.generatedAt);
    const expiresMs = parseTimestampMs(safeInput.expiresAt);

    if (
      (generatedMs !== null && Number.isNaN(generatedMs)) ||
      (expiresMs !== null && Number.isNaN(expiresMs))
    ) {
      issues.push({
        code: "PROOF_TIMESTAMP_INVALID",
        field: "timestamps",
        severity: "error",
        message: "Proof generation or expiration timestamp is invalid.",
        remediation:
          "Re-fetch proof metadata or regenerate the proof with valid timestamps.",
      });
    } else {
      if (
        generatedMs !== null &&
        expiresMs !== null &&
        expiresMs <= generatedMs
      ) {
        issues.push({
          code: "PROOF_TIMESTAMP_WINDOW_INVALID",
          field: "timestamps",
          severity: "error",
          message:
            "Proof validity window is inverted: expiration precedes or equals generation time.",
          remediation:
            "Regenerate the proof so its validity window is well-formed.",
        });
      }

      if (expiresMs !== null && nowMs >= expiresMs) {
        issues.push({
          code: "PROOF_EXPIRED",
          field: "timestamps",
          severity: "error",
          message:
            "Proof expiration timestamp has passed; this proof is no longer valid for verification.",
          remediation:
            "Generate a fresh proof before submitting to the verifier.",
        });
      }

      if (generatedMs !== null && generatedMs > nowMs + MAX_CLOCK_SKEW_MS) {
        issues.push({
          code: "PROOF_GENERATED_IN_FUTURE",
          field: "timestamps",
          severity: "warning",
          message:
            "Proof generation timestamp is ahead of local system time beyond normal clock skew.",
          remediation:
            "Verify system clock synchronization before submitting the proof on-chain.",
        });
      }
    }
  }

  // 7. Public Signal Count Validation (count only — never inspects signal values)
  if (
    safeInput.publicSignalCount !== undefined &&
    safeInput.publicSignalCount !== null
  ) {
    checkedFields.push("publicSignalCount");
    if (!isNonNegativeSafeInteger(safeInput.publicSignalCount)) {
      issues.push({
        code: "PUBLIC_SIGNAL_COUNT_INVALID",
        field: "publicSignalCount",
        severity: "error",
        message:
          "Proof public signal count must be a non-negative whole number.",
        remediation:
          "Re-export proof metadata from the prover and verify circuit output integrity.",
      });
    } else if (
      safeInput.expectedPublicSignalCount !== undefined &&
      safeInput.expectedPublicSignalCount !== null
    ) {
      if (!isNonNegativeSafeInteger(safeInput.expectedPublicSignalCount)) {
        issues.push({
          code: "PUBLIC_SIGNAL_COUNT_INVALID",
          field: "publicSignalCount",
          severity: "error",
          message:
            "Expected circuit public signal count configuration is invalid.",
          remediation:
            "Verify circuit metadata configuration with a platform administrator.",
        });
      } else if (
        safeInput.publicSignalCount !== safeInput.expectedPublicSignalCount
      ) {
        issues.push({
          code: "PUBLIC_SIGNAL_COUNT_MISMATCH",
          field: "publicSignalCount",
          severity: "error",
          message: `Proof contains ${safeInput.publicSignalCount} public signal(s), but the verifier expects ${safeInput.expectedPublicSignalCount}.`,
          remediation:
            "Confirm the proof matches the active payroll circuit version and regenerate if needed.",
        });
      }
    }
  }

  const errors = issues.filter((issue) => issue.severity === "error");
  const warnings = issues.filter((issue) => issue.severity === "warning");

  const status: ProofVerificationValidationStatus =
    errors.length > 0 ? "invalid" : warnings.length > 0 ? "warning" : "valid";

  const summary =
    status === "invalid"
      ? `Proof verification blocked by ${errors.length} validation error${errors.length === 1 ? "" : "s"}. Resolve blocking issues before verifying.`
      : status === "warning"
        ? `Proof metadata passed required checks with ${warnings.length} warning${warnings.length === 1 ? "" : "s"}. Review before proceeding.`
        : "Proof reference and verification metadata passed all validation checks.";

  return {
    status,
    isValid: errors.length === 0,
    canProceed: errors.length === 0,
    normalizedReference,
    keyFingerprint,
    expectedKeyFingerprint,
    circuitVersion,
    issues,
    errors,
    warnings,
    summary,
    checkedFields,
  };
}

/**
 * Convenience predicate indicating whether a validation result has any
 * blocking errors.
 */
export function hasBlockingProofVerificationErrors(
  result: ProofVerificationValidationResult,
): boolean {
  return !result.isValid || result.errors.length > 0;
}
