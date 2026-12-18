import type {
  FundingSourceReadinessResult,
  FundingSourceStatus,
} from "@/lib/treasury/fundingSourceReadiness";

const STATUS_LABEL: Record<FundingSourceStatus, string> = {
  ready: "Ready",
  warning: "Needs attention",
  blocked: "Blocked",
  unknown: "Unknown",
};

export interface FundingSourceReadinessPanelProps {
  result: FundingSourceReadinessResult;
}

/**
 * Renders the outcome of computeFundingSourceReadiness. Shows only the
 * status, messages and recovery links the readiness module produces.
 */
export function FundingSourceReadinessPanel({
  result,
}: FundingSourceReadinessPanelProps) {
  return (
    <section
      aria-labelledby="funding-source-readiness-heading"
      data-testid="funding-source-readiness"
      data-overall={result.overall}
    >
      <h2 id="funding-source-readiness-heading">Funding source readiness</h2>
      <p data-testid="funding-source-overall">
        Overall: {STATUS_LABEL[result.overall]}
      </p>

      {result.inputErrors.length > 0 && (
        <div role="alert">
          <p>Funding inputs are invalid, so readiness cannot be determined.</p>
          <ul>
            {result.inputErrors.map((error) => (
              <li key={error}>{error}</li>
            ))}
          </ul>
        </div>
      )}

      {result.sources.length > 0 && (
        <ul aria-label="Funding sources">
          {result.sources.map((source) => (
            <li key={source.type} data-status={source.status}>
              <span>{source.label}</span>{" "}
              <span>{STATUS_LABEL[source.status]}</span>
              <p>{source.message}</p>
              {source.recoveryHref && (
                <a href={source.recoveryHref}>{source.recoveryLabel}</a>
              )}
            </li>
          ))}
        </ul>
      )}

      {result.shortfall > 0 && (
        <p data-testid="funding-source-shortfall">
          Treasury shortfall: ${result.shortfall.toLocaleString()}
        </p>
      )}

      <p>
        {result.canProceed
          ? "Payroll can proceed."
          : "Payroll cannot proceed until blocked sources are resolved."}
      </p>
    </section>
  );
}
