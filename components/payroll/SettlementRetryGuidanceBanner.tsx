"use client";

import Link from "next/link";
import {
  ArrowRight,
  Ban,
  CheckCircle2,
  Clock,
  RefreshCw,
  Shield,
} from "lucide-react";
import {
  evaluateSettlementRetryGuidance,
  formatSettlementRetryWait,
  SETTLEMENT_RETRY_OUTCOME_LABELS,
  type SettlementRetryGuidance,
  type SettlementRetryInput,
  type SettlementRetryOutcome,
} from "@/lib/payroll/settlementRetryGuidance";

export interface SettlementRetryGuidanceBannerProps {
  /** Precomputed guidance, if already evaluated by the caller. */
  guidance?: SettlementRetryGuidance;
  /** Raw settlement retry inputs to evaluate when `guidance` is not passed. */
  input?: SettlementRetryInput;
  /** Optional handler invoked when the operator clicks Retry Settlement. */
  onRetry?: () => void;
  /** Optional click handler for remediation links. */
  onRemediationClick?: () => void;
  className?: string;
}

const OUTCOME_STYLES: Record<
  SettlementRetryOutcome,
  {
    container: string;
    badge: string;
    icon: React.ComponentType<{ className?: string }>;
    iconColor: string;
  }
> = {
  allowed: {
    container: "border-green-200 bg-green-50 text-green-950",
    badge: "border-green-200 bg-green-100 text-green-800",
    icon: CheckCircle2,
    iconColor: "text-green-600",
  },
  deferred: {
    container: "border-amber-200 bg-amber-50 text-amber-950",
    badge: "border-amber-200 bg-amber-100 text-amber-800",
    icon: Clock,
    iconColor: "text-amber-600",
  },
  blocked: {
    container: "border-red-200 bg-red-50 text-red-950",
    badge: "border-red-200 bg-red-100 text-red-800",
    icon: Ban,
    iconColor: "text-red-600",
  },
};

/**
 * Displays actionable, privacy-safe settlement retry guidance (#1055).
 * Never renders employee identities, salary amounts, or raw proof data.
 */
export function SettlementRetryGuidanceBanner({
  guidance: providedGuidance,
  input,
  onRetry,
  onRemediationClick,
  className = "",
}: SettlementRetryGuidanceBannerProps) {
  const guidance = providedGuidance ?? evaluateSettlementRetryGuidance(input);
  const style = OUTCOME_STYLES[guidance.outcome];
  const Icon = style.icon;
  const role = guidance.outcome === "allowed" ? "status" : "alert";

  return (
    <section
      role={role}
      data-testid="settlement-retry-guidance-banner"
      data-outcome={guidance.outcome}
      data-reason={guidance.reason}
      aria-labelledby="settlement-retry-guidance-heading"
      className={`rounded-lg border p-4 space-y-3 ${style.container} ${className}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <Icon
            className={`mt-0.5 h-5 w-5 shrink-0 ${style.iconColor}`}
            aria-hidden="true"
          />
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3
                id="settlement-retry-guidance-heading"
                className="text-sm font-semibold"
              >
                {guidance.title}
              </h3>
              <span
                data-testid="settlement-retry-outcome-badge"
                className={`rounded border px-2 py-0.5 text-xs font-semibold ${style.badge}`}
              >
                {SETTLEMENT_RETRY_OUTCOME_LABELS[guidance.outcome]}
              </span>
              <span className="font-mono text-xs opacity-75">
                {guidance.reason} · {guidance.attemptCount}/{guidance.maxAttempts} used
              </span>
            </div>
            <p className="mt-1 text-xs opacity-90">{guidance.summary}</p>
          </div>
        </div>

        <span
          data-testid="settlement-retry-batch-id"
          className="shrink-0 font-mono text-xs opacity-75"
        >
          {guidance.batchId}
        </span>
      </div>

      <div className="rounded-md border border-current/10 bg-white/75 p-3 space-y-2.5 text-xs">
        <div>
          <h4 className="text-[11px] font-semibold uppercase tracking-wider opacity-80">
            Settlement Retry Guidance
          </h4>
          <p
            data-testid="settlement-retry-guidance-copy"
            className="mt-0.5 font-medium leading-relaxed"
          >
            {guidance.guidance}
          </p>
        </div>

        {guidance.retryAfterSeconds !== null && guidance.retryAfterSeconds > 0 && (
          <p
            data-testid="settlement-retry-cooldown"
            className="font-mono text-[11px] font-medium opacity-85"
          >
            Cooldown remaining: {formatSettlementRetryWait(guidance.retryAfterSeconds)}
          </p>
        )}

        {guidance.nextSteps.length > 0 && (
          <div>
            <h4 className="text-[11px] font-semibold uppercase tracking-wider opacity-80">
              Recommended Next Steps
            </h4>
            <ol
              data-testid="settlement-retry-next-steps"
              className="mt-1 list-decimal space-y-0.5 pl-4"
            >
              {guidance.nextSteps.map((step, index) => (
                <li key={index} className="leading-normal">
                  {step}
                </li>
              ))}
            </ol>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-current/10 pt-2">
          <div className="flex items-center gap-3 flex-wrap">
            {guidance.canRetry && onRetry && (
              <button
                type="button"
                onClick={onRetry}
                data-testid="settlement-retry-action-button"
                className="inline-flex items-center gap-1.5 rounded-md bg-green-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-green-800 transition-colors"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Retry Settlement
              </button>
            )}

            {guidance.remediationHref && (
              <Link
                href={guidance.remediationHref}
                onClick={onRemediationClick}
                data-testid="settlement-retry-remediation-link"
                className="inline-flex items-center gap-1 text-xs font-semibold underline hover:opacity-80"
              >
                {guidance.remediationLabel ?? "Review Remediation"}
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            )}

            {!guidance.remediationHref && (
              <span
                data-testid="settlement-retry-remaining"
                className="text-[11px] opacity-75"
              >
                Attempts remaining: {guidance.remainingAttempts}
              </span>
            )}
          </div>

          <span className="flex items-center gap-1 text-[11px] opacity-65">
            <Shield className="h-3 w-3" aria-hidden="true" />
            Privacy safe: no salary, employee, or proof data exposed
          </span>
        </div>
      </div>
    </section>
  );
}

export default SettlementRetryGuidanceBanner;
