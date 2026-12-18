"use client";

import { CheckCircle2, ShieldAlert } from "lucide-react";
import type { ProofVerificationValidationResult } from "@/lib/payroll/proofVerificationValidation";

export interface ProofVerificationValidationStatusProps {
  result: ProofVerificationValidationResult;
  className?: string;
}

/**
 * Renders structured proof verification validation feedback (#1061) without
 * exposing raw proof bytes, salary amounts, or employee details.
 */
export function ProofVerificationValidationStatus({
  result,
  className = "",
}: ProofVerificationValidationStatusProps) {
  if (result.valid) {
    return (
      <section
        role="status"
        data-testid="proof-verification-validation-status"
        data-status="valid"
        className={`rounded-lg border border-green-200 bg-green-50 p-4 text-green-900 ${className}`}
      >
        <div className="flex items-start gap-2.5">
          <CheckCircle2
            className="mt-0.5 h-5 w-5 shrink-0 text-green-600"
            aria-hidden="true"
          />
          <div className="min-w-0">
            <h3 className="text-sm font-semibold">Proof Verification Ready</h3>
            <p className="mt-1 text-xs text-green-800">{result.summary}</p>
            {result.normalizedProofReference && (
              <p className="mt-1 font-mono text-xs text-green-700">
                Reference: {result.normalizedProofReference}
              </p>
            )}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section
      role="alert"
      data-testid="proof-verification-validation-status"
      data-status="invalid"
      className={`rounded-lg border border-red-200 bg-red-50 p-4 text-red-900 ${className}`}
    >
      <div className="flex items-start gap-2.5">
        <ShieldAlert
          className="mt-0.5 h-5 w-5 shrink-0 text-red-600"
          aria-hidden="true"
        />
        <div className="min-w-0 space-y-2">
          <div>
            <h3 className="text-sm font-semibold">
              Proof Verification Validation Failed
            </h3>
            <p className="mt-1 text-xs text-red-800">{result.summary}</p>
          </div>

          <ul
            data-testid="proof-verification-validation-issues"
            className="space-y-1.5 text-xs"
          >
            {result.issues.map((issue) => (
              <li
                key={`${issue.field}-${issue.code}`}
                className="rounded border border-red-200 bg-white/80 p-2.5"
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="font-semibold text-red-900">
                    {issue.message}
                  </span>
                  <span className="font-mono text-[11px] text-red-700">
                    {issue.code}
                  </span>
                </div>
                <p className="mt-1 text-red-800">{issue.remediation}</p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

export default ProofVerificationValidationStatus;
