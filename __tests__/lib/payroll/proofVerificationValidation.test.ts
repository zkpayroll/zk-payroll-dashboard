import { describe, expect, it } from "vitest";
import {
  assertValidProofVerification,
  DEFAULT_MAX_PROOF_AGE_SECONDS,
  isProofFreshForVerification,
  MAX_PROOF_PUBLIC_INPUTS,
  MIN_PROOF_PUBLIC_INPUTS,
  PROOF_CLOCK_SKEW_TOLERANCE_MS,
  ProofVerificationValidationError,
  validateProofVerification,
} from "@/lib/payroll/proofVerificationValidation";

const BASE_NOW = 1_750_000_000_000;
const VALID_COMMITMENT_ROOT =
  "0x" + "a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90";

describe("proofVerificationValidation", () => {
  describe("success cases", () => {
    it("accepts a complete valid proof verification payload", () => {
      const result = validateProofVerification({
        proofReference: "zkp_ref_20250228_001",
        verificationKeyId: "vk_payroll_v2",
        expectedVerificationKeyId: "vk_payroll_v2",
        circuitVersion: "2.1.0",
        expectedCircuitVersion: "2.1.0",
        publicInputCount: 8,
        proofGeneratedAt: BASE_NOW - 120_000,
        now: BASE_NOW,
        maxProofAgeSeconds: DEFAULT_MAX_PROOF_AGE_SECONDS,
        commitmentRoot: VALID_COMMITMENT_ROOT,
        status: "active",
      });

      expect(result.valid).toBe(true);
      expect(result.status).toBe("valid");
      expect(result.normalizedProofReference).toBe("zkp_ref_20250228_001");
      expect(result.issues).toHaveLength(0);
    });

    it("normalizes proof reference whitespace and casing on valid input", () => {
      const result = validateProofVerification({
        proofReference: "  ZKP_REF_20250228_042 \n",
        verificationKeyId: "vk-main-01",
      });

      expect(result.valid).toBe(true);
      expect(result.normalizedProofReference).toBe("zkp_ref_20250228_042");
    });

    it("assertValidProofVerification returns the validation result when valid", () => {
      const result = assertValidProofVerification({
        proofReference: "zkp_ref_20250301_100",
        verificationKeyId: "vk_payroll_v2",
      });

      expect(result.valid).toBe(true);
      expect(result.normalizedProofReference).toBe("zkp_ref_20250301_100");
    });
  });

  describe("failure cases", () => {
    it("rejects empty, malformed, and unsupported legacy proof references", () => {
      const empty = validateProofVerification({
        proofReference: "   ",
        verificationKeyId: "vk_payroll_v2",
      });
      expect(empty.valid).toBe(false);
      expect(empty.issues.map((i) => i.code)).toContain("EMPTY_PROOF_REFERENCE");

      const legacy = validateProofVerification({
        proofReference: "zkp_proof_20250228_001",
        verificationKeyId: "vk_payroll_v2",
      });
      expect(legacy.valid).toBe(false);
      expect(legacy.issues.map((i) => i.code)).toContain("UNSUPPORTED_PROOF_FORMAT");

      const malformed = validateProofVerification({
        proofReference: "not-a-valid-ref",
        verificationKeyId: "vk_payroll_v2",
      });
      expect(malformed.valid).toBe(false);
      expect(malformed.issues.map((i) => i.code)).toContain("INVALID_PROOF_REFERENCE");
    });

    it("rejects missing, malformed, and mismatched verification key identifiers", () => {
      const missing = validateProofVerification({
        proofReference: "zkp_ref_20250228_001",
      });
      expect(missing.issues.map((i) => i.code)).toContain("MISSING_VERIFICATION_KEY");

      const invalid = validateProofVerification({
        proofReference: "zkp_ref_20250228_001",
        verificationKeyId: "bad key with spaces!",
      });
      expect(invalid.issues.map((i) => i.code)).toContain("INVALID_VERIFICATION_KEY");

      const mismatch = validateProofVerification({
        proofReference: "zkp_ref_20250228_001",
        verificationKeyId: "vk_payroll_v1",
        expectedVerificationKeyId: "vk_payroll_v2",
      });
      expect(mismatch.issues.map((i) => i.code)).toContain("VERIFICATION_KEY_MISMATCH");
    });

    it("rejects invalid or mismatched circuit versions", () => {
      const invalid = validateProofVerification({
        proofReference: "zkp_ref_20250228_001",
        verificationKeyId: "vk_payroll_v2",
        circuitVersion: "v2",
      });
      expect(invalid.issues.map((i) => i.code)).toContain("INVALID_CIRCUIT_VERSION");

      const mismatch = validateProofVerification({
        proofReference: "zkp_ref_20250228_001",
        verificationKeyId: "vk_payroll_v2",
        circuitVersion: "1.9.0",
        expectedCircuitVersion: "2.0.0",
      });
      expect(mismatch.issues.map((i) => i.code)).toContain("CIRCUIT_VERSION_MISMATCH");
    });

    it("rejects invalid public input counts", () => {
      for (const badCount of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, MAX_PROOF_PUBLIC_INPUTS + 1]) {
        const result = validateProofVerification({
          proofReference: "zkp_ref_20250228_001",
          verificationKeyId: "vk_payroll_v2",
          publicInputCount: badCount,
        });
        expect(result.valid).toBe(false);
        expect(result.issues.map((i) => i.code)).toContain("INVALID_PUBLIC_INPUT_COUNT");
      }
    });

    it("rejects invalid, future, and expired proof timestamps", () => {
      const invalidTs = validateProofVerification({
        proofReference: "zkp_ref_20250228_001",
        verificationKeyId: "vk_payroll_v2",
        proofGeneratedAt: 0,
        now: BASE_NOW,
      });
      expect(invalidTs.issues.map((i) => i.code)).toContain("INVALID_PROOF_TIMESTAMP");

      const futureTs = validateProofVerification({
        proofReference: "zkp_ref_20250228_001",
        verificationKeyId: "vk_payroll_v2",
        proofGeneratedAt: BASE_NOW + PROOF_CLOCK_SKEW_TOLERANCE_MS + 1,
        now: BASE_NOW,
      });
      expect(futureTs.issues.map((i) => i.code)).toContain("FUTURE_PROOF_TIMESTAMP");

      const expiredTs = validateProofVerification({
        proofReference: "zkp_ref_20250228_001",
        verificationKeyId: "vk_payroll_v2",
        proofGeneratedAt: BASE_NOW - DEFAULT_MAX_PROOF_AGE_SECONDS * 1_000 - 1,
        now: BASE_NOW,
      });
      expect(expiredTs.issues.map((i) => i.code)).toContain("EXPIRED_PROOF");
    });

    it("rejects malformed commitment roots and revoked/superseded proofs", () => {
      const badRoot = validateProofVerification({
        proofReference: "zkp_ref_20250228_001",
        verificationKeyId: "vk_payroll_v2",
        commitmentRoot: "0x1234",
      });
      expect(badRoot.issues.map((i) => i.code)).toContain("INVALID_COMMITMENT_ROOT");

      const revoked = validateProofVerification({
        proofReference: "zkp_ref_20250228_001",
        verificationKeyId: "vk_payroll_v2",
        status: "revoked",
      });
      expect(revoked.issues.map((i) => i.code)).toContain("PROOF_REVOKED");

      const superseded = validateProofVerification({
        proofReference: "zkp_ref_20250228_001",
        verificationKeyId: "vk_payroll_v2",
        status: "superseded",
      });
      expect(superseded.issues.map((i) => i.code)).toContain("PROOF_REVOKED");
    });

    it("assertValidProofVerification throws ProofVerificationValidationError on invalid input", () => {
      expect(() =>
        assertValidProofVerification({
          proofReference: "",
          verificationKeyId: "",
        }),
      ).toThrowError(ProofVerificationValidationError);
    });
  });

  describe("boundary cases and privacy guarantees", () => {
    it("accepts publicInputCount at exact minimum and maximum bounds", () => {
      const atMin = validateProofVerification({
        proofReference: "zkp_ref_20250228_001",
        verificationKeyId: "vk_payroll_v2",
        publicInputCount: MIN_PROOF_PUBLIC_INPUTS,
      });
      const atMax = validateProofVerification({
        proofReference: "zkp_ref_20250228_001",
        verificationKeyId: "vk_payroll_v2",
        publicInputCount: MAX_PROOF_PUBLIC_INPUTS,
      });

      expect(atMin.valid).toBe(true);
      expect(atMax.valid).toBe(true);
    });

    it("handles exact freshness and clock-skew boundaries", () => {
      const exactAgeBoundary = BASE_NOW - DEFAULT_MAX_PROOF_AGE_SECONDS * 1_000;
      const exactSkewBoundary = BASE_NOW + PROOF_CLOCK_SKEW_TOLERANCE_MS;

      expect(
        isProofFreshForVerification(
          exactAgeBoundary,
          BASE_NOW,
          DEFAULT_MAX_PROOF_AGE_SECONDS,
        ),
      ).toBe(true);
      expect(
        isProofFreshForVerification(
          exactAgeBoundary - 1,
          BASE_NOW,
          DEFAULT_MAX_PROOF_AGE_SECONDS,
        ),
      ).toBe(false);
      expect(
        isProofFreshForVerification(
          exactSkewBoundary,
          BASE_NOW,
          DEFAULT_MAX_PROOF_AGE_SECONDS,
        ),
      ).toBe(true);
      expect(
        isProofFreshForVerification(
          exactSkewBoundary + 1,
          BASE_NOW,
          DEFAULT_MAX_PROOF_AGE_SECONDS,
        ),
      ).toBe(false);
    });

    it("handles null and undefined input predictably without throwing", () => {
      const fromNull = validateProofVerification(null);
      expect(fromNull.valid).toBe(false);
      expect(fromNull.issues.length).toBeGreaterThanOrEqual(2);
    });

    it("never leaks sensitive payroll, employee, or proof payloads in validation output", () => {
      const result = validateProofVerification({
        proofReference: "employee-jane-doe-salary-210000",
        verificationKeyId: "secret-private-key-material-999",
        commitmentRoot: "raw-witness-bytes-0xdeadbeef",
        circuitVersion: "salary=210000",
      });

      const serialized = JSON.stringify(result);
      expect(result.valid).toBe(false);
      expect(serialized).not.toContain("jane-doe");
      expect(serialized).not.toContain("210000");
      expect(serialized).not.toContain("secret-private-key-material-999");
      expect(serialized).not.toContain("0xdeadbeef");
    });
  });
});
