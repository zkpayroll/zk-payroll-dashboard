/**
 * Proof verification validation module (#1061).
 *
 * Validates proof verification inputs, metadata, freshness, and verification
 * key compatibility before executing or trusting a payroll ZK proof check.
 *
 * Privacy guarantee:
 * Never includes raw proof payloads, witness data, salary amounts, employee
 * identifiers, or user-supplied values in validation errors, summaries, or
 * logs. Only field names, machine-readable issue codes, and generic format
 * guidance are emitted.
 */

import { validateProofReference } from "@/lib/validation/proofReference";

export type ProofVerificationIssueSeverity = "error" | "warning";

export type ProofVerificationIssueCode =
  | "EMPTY_PROOF_REFERENCE"
  | "UNSUPPORTED_PROOF_FORMAT"
  | "INVALID_PROOF_REFERENCE"
  | "MISSING_VERIFICATION_KEY"
  | "INVALID_VERIFICATION_KEY"
  | "VERIFICATION_KEY_MISMATCH"
  | "INVALID_CIRCUIT_VERSION"
  | "CIRCUIT_VERSION_MISMATCH"
  | "INVALID_PUBLIC_INPUT_COUNT"
  | "INVALID_PROOF_TIMESTAMP"
  | "FUTURE_PROOF_TIMESTAMP"
  | "EXPIRED_PROOF"
  | "INVALID_COMMITMENT_ROOT"
  | "PROOF_REVOKED";

export type ProofVerificationField =
  | "proofReference"
  | "verificationKeyId"
  | "circuitVersion"
  | "publicInputCount"
  | "proofGeneratedAt"
  | "commitmentRoot"
  | "status";

export interface ProofVerificationValidationIssue {
  code: ProofVerificationIssueCode;
  field: ProofVerificationField;
  severity: ProofVerificationIssueSeverity;
  message: string;
  remediation: string;
}

export interface ProofVerificationValidationInput {
  /** Proof reference ID (e.g. `zkp_ref_20250228_001`). */
  proofReference?: string | null;
  /** Identifier of the verification key bound to this proof. */
  verificationKeyId?: string | null;
  /** Expected active verification key ID, when enforcing key pinning. */
  expectedVerificationKeyId?: string | null;
  /** Semantic version of the circuit used to generate the proof. */
  circuitVersion?: string | null;
  /** Expected circuit version, when enforcing circuit compatibility. */
  expectedCircuitVersion?: string | null;
  /** Count of public inputs exposed by the proof. */
  publicInputCount?: number;
  /** Unix timestamp (milliseconds) when the proof was generated. */
  proofGeneratedAt?: number | null;
  /** Current wall-clock timestamp (milliseconds), injected for determinism. */
  now?: number;
  /** Maximum permitted proof age in seconds before it is considered expired. */
  maxProofAgeSeconds?: number;
  /** Optional 64-character hex commitment root (with optional `0x` prefix). */
  commitmentRoot?: string | null;
  /** Optional proof lifecycle status. */
  status?: "active" | "pending" | "verified" | "revoked" | "superseded" | string | null;
}

export interface ProofVerificationValidationResult {
  valid: boolean;
  status: "valid" | "invalid";
  normalizedProofReference: string | null;
  issues: ProofVerificationValidationIssue[];
  summary: string;
}

export const MIN_PROOF_PUBLIC_INPUTS = 1;
export const MAX_PROOF_PUBLIC_INPUTS = 64;
export const DEFAULT_MAX_PROOF_AGE_SECONDS = 3_600; // 1 hour
export const PROOF_CLOCK_SKEW_TOLERANCE_MS = 60_000; // 1 minute

const VERIFICATION_KEY_ID_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{2,63}$/;
const CIRCUIT_VERSION_PATTERN = /^\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?$/;
const COMMITMENT_ROOT_PATTERN = /^(?:0x)?[0-9a-fA-F]{64}$/;
const MS_PER_SECOND = 1_000;

/**
 * Checks whether a proof generation timestamp is fresh relative to `now`
 * within the configured maximum age and clock-skew tolerance.
 */
export function isProofFreshForVerification(
  proofGeneratedAt: number | null | undefined,
  now: number,
  maxProofAgeSeconds: number = DEFAULT_MAX_PROOF_AGE_SECONDS,
): boolean {
  if (
    typeof proofGeneratedAt !== "number" ||
    !Number.isFinite(proofGeneratedAt) ||
    proofGeneratedAt <= 0 ||
    typeof now !== "number" ||
    !Number.isFinite(now) ||
    typeof maxProofAgeSeconds !== "number" ||
    !Number.isFinite(maxProofAgeSeconds) ||
    maxProofAgeSeconds <= 0
  ) {
    return false;
  }

  if (proofGeneratedAt - now > PROOF_CLOCK_SKEW_TOLERANCE_MS) {
    return false;
  }

  const ageMs = now - proofGeneratedAt;
  return ageMs <= maxProofAgeSeconds * MS_PER_SECOND;
}

/**
 * Validates proof verification metadata prior to running or accepting a
 * zero-knowledge payroll proof verification. Pure function: never throws and
 * never leaks sensitive values in returned messages.
 */
export function validateProofVerification(
  input: ProofVerificationValidationInput | null | undefined,
): ProofVerificationValidationResult {
  const safeInput: ProofVerificationValidationInput = input ?? {};
  const issues: ProofVerificationValidationIssue[] = [];

  // 1. Proof reference format validation.
  const rawProofReference =
    typeof safeInput.proofReference === "string" ? safeInput.proofReference : "";
  const refCheck = validateProofReference(rawProofReference);
  let normalizedProofReference: string | null = null;

  if (!refCheck.isValid) {
    if (refCheck.reason === "empty") {
      issues.push({
        code: "EMPTY_PROOF_REFERENCE",
        field: "proofReference",
        severity: "error",
        message: "Proof reference is required before verification can proceed.",
        remediation:
          "Copy the full zkp_ref_YYYYMMDD_NNN identifier from the proof receipt.",
      });
    } else if (refCheck.reason === "unsupported_format") {
      issues.push({
        code: "UNSUPPORTED_PROOF_FORMAT",
        field: "proofReference",
        severity: "error",
        message:
          "Proof reference uses an unsupported legacy format. Only zkp_ref_ references are accepted.",
        remediation:
          "Generate a new proof with the current payroll proving pipeline.",
      });
    } else {
      issues.push({
        code: "INVALID_PROOF_REFERENCE",
        field: "proofReference",
        severity: "error",
        message:
          "Proof reference format is invalid. Expected zkp_ref_YYYYMMDD_NNN.",
        remediation:
          "Re-copy the full proof reference without extra characters or payroll data.",
      });
    }
  } else {
    normalizedProofReference = refCheck.normalized;
  }

  // 2. Verification key identifier & pinning check.
  const rawKeyId =
    typeof safeInput.verificationKeyId === "string"
      ? safeInput.verificationKeyId.trim()
      : "";
  const expectedKeyId =
    typeof safeInput.expectedVerificationKeyId === "string"
      ? safeInput.expectedVerificationKeyId.trim()
      : "";

  if (!rawKeyId) {
    issues.push({
      code: "MISSING_VERIFICATION_KEY",
      field: "verificationKeyId",
      severity: "error",
      message: "Verification key identifier is required for proof verification.",
      remediation:
        "Select or attach the active verification key identifier for this payroll circuit.",
    });
  } else if (!VERIFICATION_KEY_ID_PATTERN.test(rawKeyId)) {
    issues.push({
      code: "INVALID_VERIFICATION_KEY",
      field: "verificationKeyId",
      severity: "error",
      message:
        "Verification key identifier contains invalid characters or length.",
      remediation:
        "Use a valid verification key identifier (3-64 alphanumeric, dot, underscore, colon, or hyphen characters).",
    });
  } else if (expectedKeyId && rawKeyId !== expectedKeyId) {
    issues.push({
      code: "VERIFICATION_KEY_MISMATCH",
      field: "verificationKeyId",
      severity: "error",
      message:
        "Proof verification key does not match the active contract verification key.",
      remediation:
        "Regenerate the proof using the current verification key before retrying verification.",
    });
  }

  // 3. Circuit version format & compatibility check (when supplied or expected).
  const rawCircuitVersion =
    typeof safeInput.circuitVersion === "string"
      ? safeInput.circuitVersion.trim()
      : "";
  const expectedCircuitVersion =
    typeof safeInput.expectedCircuitVersion === "string"
      ? safeInput.expectedCircuitVersion.trim()
      : "";

  if (rawCircuitVersion || expectedCircuitVersion) {
    if (!rawCircuitVersion || !CIRCUIT_VERSION_PATTERN.test(rawCircuitVersion)) {
      issues.push({
        code: "INVALID_CIRCUIT_VERSION",
        field: "circuitVersion",
        severity: "error",
        message: "Circuit version must follow semantic versioning (e.g. 1.2.0).",
        remediation:
          "Attach the semantic circuit version recorded by the proof generator.",
      });
    } else if (
      expectedCircuitVersion &&
      rawCircuitVersion !== expectedCircuitVersion
    ) {
      issues.push({
        code: "CIRCUIT_VERSION_MISMATCH",
        field: "circuitVersion",
        severity: "error",
        message:
          "Proof circuit version does not match the required verifier circuit version.",
        remediation:
          "Re-run proof generation with the currently supported circuit version.",
      });
    }
  }

  // 4. Public input count bounds check.
  if (safeInput.publicInputCount !== undefined) {
    const count = safeInput.publicInputCount;
    if (
      typeof count !== "number" ||
      !Number.isFinite(count) ||
      !Number.isInteger(count) ||
      count < MIN_PROOF_PUBLIC_INPUTS ||
      count > MAX_PROOF_PUBLIC_INPUTS
    ) {
      issues.push({
        code: "INVALID_PUBLIC_INPUT_COUNT",
        field: "publicInputCount",
        severity: "error",
        message: `Public input count must be an integer between ${MIN_PROOF_PUBLIC_INPUTS} and ${MAX_PROOF_PUBLIC_INPUTS}.`,
        remediation:
          "Verify the proof artifact metadata matches the payroll circuit public input schema.",
      });
    }
  }

  // 5. Proof freshness / timestamp validation (when supplied).
  if (safeInput.proofGeneratedAt !== undefined && safeInput.proofGeneratedAt !== null) {
    const generatedAt = safeInput.proofGeneratedAt;
    const now =
      typeof safeInput.now === "number" && Number.isFinite(safeInput.now)
        ? safeInput.now
        : Date.now();
    const maxAgeSeconds =
      typeof safeInput.maxProofAgeSeconds === "number" &&
      Number.isFinite(safeInput.maxProofAgeSeconds) &&
      safeInput.maxProofAgeSeconds > 0
        ? safeInput.maxProofAgeSeconds
        : DEFAULT_MAX_PROOF_AGE_SECONDS;

    if (
      typeof generatedAt !== "number" ||
      !Number.isFinite(generatedAt) ||
      generatedAt <= 0
    ) {
      issues.push({
        code: "INVALID_PROOF_TIMESTAMP",
        field: "proofGeneratedAt",
        severity: "error",
        message: "Proof generation timestamp is invalid.",
        remediation:
          "Re-fetch proof metadata or regenerate the proof with a valid timestamp.",
      });
    } else if (generatedAt - now > PROOF_CLOCK_SKEW_TOLERANCE_MS) {
      issues.push({
        code: "FUTURE_PROOF_TIMESTAMP",
        field: "proofGeneratedAt",
        severity: "error",
        message:
          "Proof generation timestamp is in the future beyond allowed clock skew.",
        remediation:
          "Synchronize system clock and regenerate the proof before verifying.",
      });
    } else if (now - generatedAt > maxAgeSeconds * MS_PER_SECOND) {
      issues.push({
        code: "EXPIRED_PROOF",
        field: "proofGeneratedAt",
        severity: "error",
        message:
          "Proof has exceeded the maximum freshness window for verification.",
        remediation:
          "Generate a fresh proof for this payroll batch before submitting verification.",
      });
    }
  }

  // 6. Optional commitment root format validation.
  if (
    safeInput.commitmentRoot !== undefined &&
    safeInput.commitmentRoot !== null &&
    safeInput.commitmentRoot !== ""
  ) {
    const trimmedRoot =
      typeof safeInput.commitmentRoot === "string"
        ? safeInput.commitmentRoot.trim()
        : "";
    if (!COMMITMENT_ROOT_PATTERN.test(trimmedRoot)) {
      issues.push({
        code: "INVALID_COMMITMENT_ROOT",
        field: "commitmentRoot",
        severity: "error",
        message:
          "Commitment root must be a 64-character hexadecimal SHA-256 digest.",
        remediation:
          "Confirm the batch commitment root matches the 32-byte hex digest emitted by the prover.",
      });
    }
  }

  // 7. Proof lifecycle revocation check.
  const normalizedStatus =
    typeof safeInput.status === "string"
      ? safeInput.status.trim().toLowerCase()
      : "";
  if (normalizedStatus === "revoked" || normalizedStatus === "superseded") {
    issues.push({
      code: "PROOF_REVOKED",
      field: "status",
      severity: "error",
      message:
        "This proof has been revoked or superseded and cannot be verified.",
      remediation:
        "Use the latest active proof reference generated for this payroll batch.",
    });
  }

  const valid = issues.every((issue) => issue.severity !== "error");

  return {
    valid,
    status: valid ? "valid" : "invalid",
    normalizedProofReference,
    issues,
    summary: valid
      ? "Proof verification inputs passed validation."
      : `Proof verification validation failed with ${issues.length} issue${issues.length === 1 ? "" : "s"}.`,
  };
}

/**
 * Error thrown when proof verification validation fails via {@link assertValidProofVerification}.
 */
export class ProofVerificationValidationError extends Error {
  public readonly result: ProofVerificationValidationResult;

  constructor(result: ProofVerificationValidationResult) {
    super(result.summary);
    this.name = "ProofVerificationValidationError";
    this.result = result;
  }
}

/**
 * Asserts that proof verification inputs are valid, throwing a privacy-safe
 * {@link ProofVerificationValidationError} if validation fails.
 */
export function assertValidProofVerification(
  input: ProofVerificationValidationInput | null | undefined,
): ProofVerificationValidationResult {
  const result = validateProofVerification(input);
  if (!result.valid) {
    throw new ProofVerificationValidationError(result);
  }
  return result;
}
