import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import {
  PROOF_VERIFICATION_VALIDATION_STATUS_LABELS,
  hasBlockingProofVerificationErrors,
  validateProofVerification,
} from "@/lib/payroll/proofVerificationValidation";
import { ProofVerificationValidationPanel } from "@/components/payroll/ProofVerificationValidationPanel";

const VALID_PROOF_REF = "zkp_ref_20260315_001";
const VALID_KEY_ID = "vk_payroll_groth16_2026_01";
const OTHER_KEY_ID = "vk_payroll_groth16_2025_09";

describe("validateProofVerification (#1060)", () => {
  describe("Success cases", () => {
    it("passes validation for a well-formed proof reference and matching verification metadata", () => {
      const now = 1_750_000_000_000;
      const result = validateProofVerification({
        proofReference: `  ${VALID_PROOF_REF.toUpperCase()}  `,
        verificationKeyId: VALID_KEY_ID,
        expectedVerificationKeyId: VALID_KEY_ID,
        circuitVersion: "v1.4.0",
        expectedCircuitVersion: "v1.4.0",
        proofStatus: "ready",
        generatedAt: now - 60_000,
        expiresAt: now + 300_000,
        now,
        publicSignalCount: 4,
        expectedPublicSignalCount: 4,
        isPeriodFinalized: false,
        requireVerificationKey: true,
      });

      expect(result.status).toBe("valid");
      expect(result.isValid).toBe(true);
      expect(result.canProceed).toBe(true);
      expect(hasBlockingProofVerificationErrors(result)).toBe(false);
      expect(result.normalizedReference).toBe(VALID_PROOF_REF);
      expect(result.keyFingerprint).toBe("vk_pay…6_01");
      expect(result.expectedKeyFingerprint).toBe("vk_pay…6_01");
      expect(result.circuitVersion).toBe("v1.4.0");
      expect(result.errors).toHaveLength(0);
      expect(result.warnings).toHaveLength(0);
    });
  });

  describe("Failure cases", () => {
    it("handles null/undefined input safely with PROOF_REFERENCE_EMPTY", () => {
      const result = validateProofVerification(null);

      expect(result.status).toBe("invalid");
      expect(result.isValid).toBe(false);
      expect(hasBlockingProofVerificationErrors(result)).toBe(true);
      expect(result.errors.some((e) => e.code === "PROOF_REFERENCE_EMPTY")).toBe(
        true,
      );
    });

    it("detects unsupported legacy proof reference format", () => {
      const result = validateProofVerification({
        proofReference: "zkp_proof_legacy_001",
      });

      expect(result.isValid).toBe(false);
      expect(
        result.errors.some(
          (e) => e.code === "PROOF_REFERENCE_UNSUPPORTED_FORMAT",
        ),
      ).toBe(true);
      expect(result.normalizedReference).toBeNull();
    });

    it("detects malformed proof reference without echoing raw sensitive input", () => {
      const sensitiveInput = "salary=$95000 emp=alice@corp.com";
      const result = validateProofVerification({
        proofReference: sensitiveInput,
      });

      expect(result.isValid).toBe(false);
      expect(
        result.errors.some((e) => e.code === "PROOF_REFERENCE_MALFORMED"),
      ).toBe(true);
      const serialized = JSON.stringify(result);
      expect(serialized).not.toContain("95000");
      expect(serialized).not.toContain("alice@corp.com");
    });

    it("detects missing verification key when required", () => {
      const result = validateProofVerification({
        proofReference: VALID_PROOF_REF,
        requireVerificationKey: true,
      });

      expect(result.isValid).toBe(false);
      expect(
        result.errors.some((e) => e.code === "VERIFICATION_KEY_MISSING"),
      ).toBe(true);
    });

    it("detects verification key mismatch using shortened fingerprints only", () => {
      const result = validateProofVerification({
        proofReference: VALID_PROOF_REF,
        verificationKeyId: VALID_KEY_ID,
        expectedVerificationKeyId: OTHER_KEY_ID,
      });

      expect(result.isValid).toBe(false);
      const mismatch = result.errors.find(
        (e) => e.code === "VERIFICATION_KEY_MISMATCH",
      );
      expect(mismatch).toBeDefined();
      expect(mismatch?.message).toContain("vk_pay…6_01");
      expect(mismatch?.message).toContain("vk_pay…5_09");
      expect(mismatch?.message).not.toContain(VALID_KEY_ID);
      expect(mismatch?.message).not.toContain(OTHER_KEY_ID);
    });

    it("rejects malformed verification key identifiers containing spaces or raw material", () => {
      const result = validateProofVerification({
        proofReference: VALID_PROOF_REF,
        verificationKeyId: "invalid key with spaces $100",
      });

      expect(result.isValid).toBe(false);
      expect(
        result.errors.some((e) => e.code === "VERIFICATION_KEY_INVALID"),
      ).toBe(true);
      expect(JSON.stringify(result)).not.toContain("$100");
    });

    it("detects circuit version mismatch", () => {
      const result = validateProofVerification({
        proofReference: VALID_PROOF_REF,
        circuitVersion: "v1.1.0",
        expectedCircuitVersion: "v1.4.0",
      });

      expect(result.isValid).toBe(false);
      expect(
        result.errors.some((e) => e.code === "CIRCUIT_VERSION_MISMATCH"),
      ).toBe(true);
    });

    it("blocks expired and failed proof lifecycle statuses", () => {
      const expired = validateProofVerification({
        proofReference: VALID_PROOF_REF,
        proofStatus: "expired",
      });
      expect(expired.isValid).toBe(false);
      expect(expired.errors.some((e) => e.code === "PROOF_STATUS_EXPIRED")).toBe(
        true,
      );

      const failed = validateProofVerification({
        proofReference: VALID_PROOF_REF,
        proofStatus: "failed",
      });
      expect(failed.isValid).toBe(false);
      expect(failed.errors.some((e) => e.code === "PROOF_STATUS_FAILED")).toBe(
        true,
      );
    });

    it("blocks verification when payroll period is finalized", () => {
      const result = validateProofVerification({
        proofReference: VALID_PROOF_REF,
        isPeriodFinalized: true,
      });

      expect(result.isValid).toBe(false);
      expect(result.errors.some((e) => e.code === "PERIOD_FINALIZED")).toBe(
        true,
      );
    });

    it("detects public signal count mismatch and invalid counts", () => {
      const mismatch = validateProofVerification({
        proofReference: VALID_PROOF_REF,
        publicSignalCount: 3,
        expectedPublicSignalCount: 4,
      });
      expect(mismatch.isValid).toBe(false);
      expect(
        mismatch.errors.some((e) => e.code === "PUBLIC_SIGNAL_COUNT_MISMATCH"),
      ).toBe(true);

      const negative = validateProofVerification({
        proofReference: VALID_PROOF_REF,
        publicSignalCount: -1,
      });
      expect(negative.isValid).toBe(false);
      expect(
        negative.errors.some((e) => e.code === "PUBLIC_SIGNAL_COUNT_INVALID"),
      ).toBe(true);
    });
  });

  describe("Boundary & warning cases", () => {
    it("blocks when now equals expiresAt (exact expiry boundary)", () => {
      const now = 1_750_000_000_000;
      const result = validateProofVerification({
        proofReference: VALID_PROOF_REF,
        generatedAt: now - 60_000,
        expiresAt: now,
        now,
      });

      expect(result.isValid).toBe(false);
      expect(result.errors.some((e) => e.code === "PROOF_EXPIRED")).toBe(true);
    });

    it("detects inverted validity window where expiresAt <= generatedAt", () => {
      const now = 1_750_000_000_000;
      const result = validateProofVerification({
        proofReference: VALID_PROOF_REF,
        generatedAt: now + 10_000,
        expiresAt: now + 10_000,
        now,
      });

      expect(result.isValid).toBe(false);
      expect(
        result.errors.some((e) => e.code === "PROOF_TIMESTAMP_WINDOW_INVALID"),
      ).toBe(true);
    });

    it("returns warning status when proof is still generating", () => {
      const result = validateProofVerification({
        proofReference: VALID_PROOF_REF,
        proofStatus: "generating",
      });

      expect(result.status).toBe("warning");
      expect(result.isValid).toBe(true);
      expect(result.canProceed).toBe(true);
      expect(
        result.warnings.some((w) => w.code === "PROOF_STATUS_NOT_READY"),
      ).toBe(true);
    });

    it("warns when generatedAt is ahead of local clock beyond skew tolerance", () => {
      const now = 1_750_000_000_000;
      const result = validateProofVerification({
        proofReference: VALID_PROOF_REF,
        generatedAt: now + 10 * 60_000,
        expiresAt: now + 60 * 60_000,
        now,
      });

      expect(result.status).toBe("warning");
      expect(
        result.warnings.some((w) => w.code === "PROOF_GENERATED_IN_FUTURE"),
      ).toBe(true);
    });
  });
});

describe("ProofVerificationValidationPanel (#1059)", () => {
  it("renders valid verification state with safe metadata and status role", () => {
    render(
      <ProofVerificationValidationPanel
        input={{
          proofReference: VALID_PROOF_REF,
          verificationKeyId: VALID_KEY_ID,
          expectedVerificationKeyId: VALID_KEY_ID,
          circuitVersion: "v1.4.0",
        }}
      />,
    );

    const panel = screen.getByTestId("proof-verification-validation-panel");
    expect(panel).toHaveAttribute("role", "status");
    expect(panel).toHaveAttribute("data-validation-status", "valid");
    expect(screen.getByTestId("proof-validation-status-badge")).toHaveTextContent(
      PROOF_VERIFICATION_VALIDATION_STATUS_LABELS.valid,
    );
    expect(screen.getByTestId("proof-validation-metadata")).toHaveTextContent(
      VALID_PROOF_REF,
    );
    expect(screen.getByTestId("proof-validation-metadata")).toHaveTextContent(
      "vk_pay…6_01",
    );
    expect(
      screen.queryByTestId("proof-verification-errors"),
    ).not.toBeInTheDocument();
  });

  it("renders warning state for non-blocking warnings", () => {
    render(
      <ProofVerificationValidationPanel
        input={{
          proofReference: VALID_PROOF_REF,
          proofStatus: "queued",
        }}
      />,
    );

    const panel = screen.getByTestId("proof-verification-validation-panel");
    expect(panel).toHaveAttribute("role", "status");
    expect(panel).toHaveAttribute("data-validation-status", "warning");
    expect(screen.getByTestId("proof-validation-status-badge")).toHaveTextContent(
      PROOF_VERIFICATION_VALIDATION_STATUS_LABELS.warning,
    );
    expect(screen.getByTestId("proof-verification-warnings")).toHaveTextContent(
      "PROOF_STATUS_NOT_READY",
    );
  });

  it("renders invalid state with alert role, blocking errors, remediation, and action buttons", () => {
    const onRetry = vi.fn();
    const onRegenerate = vi.fn();

    render(
      <ProofVerificationValidationPanel
        input={{
          proofReference: VALID_PROOF_REF,
          verificationKeyId: VALID_KEY_ID,
          expectedVerificationKeyId: OTHER_KEY_ID,
          proofStatus: "expired",
        }}
        onRetryValidation={onRetry}
        onRegenerateProof={onRegenerate}
      />,
    );

    const panel = screen.getByTestId("proof-verification-validation-panel");
    expect(panel).toHaveAttribute("role", "alert");
    expect(panel).toHaveAttribute("data-validation-status", "invalid");
    expect(screen.getByTestId("proof-validation-status-badge")).toHaveTextContent(
      PROOF_VERIFICATION_VALIDATION_STATUS_LABELS.invalid,
    );

    const errorsList = screen.getByTestId("proof-verification-errors");
    expect(errorsList).toHaveTextContent("VERIFICATION_KEY_MISMATCH");
    expect(errorsList).toHaveTextContent("PROOF_STATUS_EXPIRED");

    fireEvent.click(screen.getByTestId("proof-validation-retry-button"));
    expect(onRetry).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId("proof-validation-regenerate-button"));
    expect(onRegenerate).toHaveBeenCalledTimes(1);
  });
});
