"use client";

import {
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  Shield,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import {
  PROOF_VERIFICATION_VALIDATION_STATUS_LABELS,
  validateProofVerification,
  type ProofVerificationValidationInput,
  type ProofVerificationValidationResult,
  type ProofVerificationValidationStatus,
} from "@/lib/payroll/proofVerificationValidation";

/**
 * Displays proof verification validation outcomes (#1059).
 *
 * Accepts either a precomputed `result` or raw `input` (evaluated via
 * `validateProofVerification`) and renders blocking errors, non-blocking
 * warnings, safe metadata fingerprints, and actionable remediation steps.
 *
 * Privacy guarantee:
 * Never renders raw proof payloads, witnesses, salary values, wallet
 * addresses, or employee identifiers.
 */
export interface ProofVerificationValidationPanelProps {
  /** Precomputed validation result. Takes precedence over `input` when provided. */
  result?: ProofVerificationValidationResult;
  /** Raw verification validation input to evaluate and display. */
  input?: ProofVerificationValidationInput;
  /** Optional heading override. */
  title?: string;
  /** Optional additional class names for the outer container. */
  className?: string;
  /** Optional callback to re-run validation checks. */
  onRetryValidation?: () => void;
  /** Optional callback to trigger proof regeneration when validation fails. */
  onRegenerateProof?: () => void;
}

const STATUS_STYLES: Record<
  ProofVerificationValidationStatus,
  {
    container: string;
    badge: string;
    iconColor: string;
    Icon: React.ComponentType<{ className?: string }>;
  }
> = {
  valid: {
    container: "border-green-200 bg-green-50 text-green-950",
    badge: "bg-green-100 text-green-800 border-green-200",
    iconColor: "text-green-600",
    Icon: CheckCircle2,
  },
  warning: {
    container: "border-amber-200 bg-amber-50 text-amber-950",
    badge: "bg-amber-100 text-amber-800 border-amber-200",
    iconColor: "text-amber-600",
    Icon: AlertTriangle,
  },
  invalid: {
    container: "border-red-200 bg-red-50 text-red-950",
    badge: "bg-red-100 text-red-800 border-red-200",
    iconColor: "text-red-600",
    Icon: XCircle,
  },
};

export function ProofVerificationValidationPanel({
  result,
  input,
  title = "Proof Verification Validation",
  className = "",
  onRetryValidation,
  onRegenerateProof,
}: ProofVerificationValidationPanelProps) {
  const validation = result ?? validateProofVerification(input);
  const style = STATUS_STYLES[validation.status];
  const StatusIcon = style.Icon;
  const isInvalid = validation.status === "invalid";

  return (
    <section
      role={isInvalid ? "alert" : "status"}
      aria-live="polite"
      data-testid="proof-verification-validation-panel"
      data-validation-status={validation.status}
      className={`rounded-lg border p-4 space-y-3 ${style.container} ${className}`}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="flex items-start gap-2.5">
          <StatusIcon
            className={`w-5 h-5 shrink-0 mt-0.5 ${style.iconColor}`}
            aria-hidden="true"
          />
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-semibold">{title}</h3>
              <span
                data-testid="proof-validation-status-badge"
                className={`px-2 py-0.5 rounded text-xs font-semibold border ${style.badge}`}
              >
                {PROOF_VERIFICATION_VALIDATION_STATUS_LABELS[validation.status]}
              </span>
            </div>
            <p
              data-testid="proof-validation-summary"
              className="text-xs opacity-90 mt-1"
            >
              {validation.summary}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs font-mono opacity-80">
          <span data-testid="proof-validation-error-count">
            {validation.errors.length} error
            {validation.errors.length === 1 ? "" : "s"}
          </span>
          <span aria-hidden="true">·</span>
          <span data-testid="proof-validation-warning-count">
            {validation.warnings.length} warning
            {validation.warnings.length === 1 ? "" : "s"}
          </span>
        </div>
      </div>

      {/* Safe metadata summary (only validated/fingerprinted identifiers) */}
      {(validation.normalizedReference ||
        validation.keyFingerprint ||
        validation.expectedKeyFingerprint ||
        validation.circuitVersion) && (
        <dl
          data-testid="proof-validation-metadata"
          className="grid grid-cols-1 sm:grid-cols-2 gap-2 rounded-md bg-white/70 border border-current/10 p-3 text-xs"
        >
          {validation.normalizedReference && (
            <div>
              <dt className="font-semibold uppercase tracking-wider text-[10px] opacity-75">
                Proof Reference
              </dt>
              <dd className="font-mono mt-0.5 break-all">
                {validation.normalizedReference}
              </dd>
            </div>
          )}
          {validation.circuitVersion && (
            <div>
              <dt className="font-semibold uppercase tracking-wider text-[10px] opacity-75">
                Circuit Version
              </dt>
              <dd className="font-mono mt-0.5">{validation.circuitVersion}</dd>
            </div>
          )}
          {validation.keyFingerprint && (
            <div>
              <dt className="font-semibold uppercase tracking-wider text-[10px] opacity-75">
                Proof Key Fingerprint
              </dt>
              <dd className="font-mono mt-0.5">{validation.keyFingerprint}</dd>
            </div>
          )}
          {validation.expectedKeyFingerprint && (
            <div>
              <dt className="font-semibold uppercase tracking-wider text-[10px] opacity-75">
                Verifier Key Fingerprint
              </dt>
              <dd className="font-mono mt-0.5">
                {validation.expectedKeyFingerprint}
              </dd>
            </div>
          )}
        </dl>
      )}

      {/* Blocking Errors */}
      {validation.errors.length > 0 && (
        <div
          data-testid="proof-verification-errors"
          className="rounded-md bg-white/80 border border-red-200 p-3 space-y-2 text-xs text-red-950"
        >
          <h4 className="font-semibold uppercase tracking-wider text-[11px] text-red-800">
            Blocking Validation Errors
          </h4>
          <ul className="space-y-2">
            {validation.errors.map((issue) => (
              <li
                key={`${issue.code}-${issue.field}`}
                className="border-l-2 border-red-400 pl-2.5 space-y-0.5"
              >
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-[11px] font-semibold text-red-700">
                    {issue.code}
                  </span>
                </div>
                <p className="font-medium leading-snug">{issue.message}</p>
                <p className="opacity-85 leading-snug">
                  <span className="font-semibold">Next step: </span>
                  {issue.remediation}
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Non-blocking Warnings */}
      {validation.warnings.length > 0 && (
        <div
          data-testid="proof-verification-warnings"
          className="rounded-md bg-white/80 border border-amber-200 p-3 space-y-2 text-xs text-amber-950"
        >
          <h4 className="font-semibold uppercase tracking-wider text-[11px] text-amber-800">
            Validation Warnings
          </h4>
          <ul className="space-y-2">
            {validation.warnings.map((issue) => (
              <li
                key={`${issue.code}-${issue.field}`}
                className="border-l-2 border-amber-400 pl-2.5 space-y-0.5"
              >
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-[11px] font-semibold text-amber-800">
                    {issue.code}
                  </span>
                </div>
                <p className="font-medium leading-snug">{issue.message}</p>
                <p className="opacity-85 leading-snug">
                  <span className="font-semibold">Recommendation: </span>
                  {issue.remediation}
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Footer Actions & Privacy Notice */}
      <div className="flex items-center justify-between gap-3 pt-2 border-t border-current/10 flex-wrap">
        <div className="flex items-center gap-2">
          {onRetryValidation && (
            <button
              type="button"
              data-testid="proof-validation-retry-button"
              onClick={onRetryValidation}
              className="inline-flex items-center gap-1.5 rounded-md border border-current/20 bg-white/80 px-2.5 py-1.5 text-xs font-semibold hover:bg-white transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              Re-check Validation
            </button>
          )}
          {isInvalid && onRegenerateProof && (
            <button
              type="button"
              data-testid="proof-validation-regenerate-button"
              onClick={onRegenerateProof}
              className="inline-flex items-center gap-1.5 rounded-md bg-red-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-red-800 transition-colors"
            >
              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
              Regenerate Proof
            </button>
          )}
        </div>

        <span className="text-[11px] opacity-70 flex items-center gap-1">
          <Shield className="w-3 h-3" aria-hidden="true" />
          Privacy-safe validation: no salary, employee, or raw proof data exposed
        </span>
      </div>
    </section>
  );
}

export default ProofVerificationValidationPanel;
