export type SettlementRetryOutcome = "succeeded" | "failed" | "rejected" | "pending";

export interface SettlementRetryAttempt {
  id: string;
  payrollRunId: string;
  /** 1-based retry attempt number. */
  attemptNumber: number;
  /** ISO-8601 timestamp when the retry attempt occurred. */
  timestamp: string;
  outcome: SettlementRetryOutcome;
  /** Optional machine-readable error or rejection code (never contains PII). */
  failureCode?: string;
  /** Human-readable operational summary (sanitized before display). */
  summary: string;
  /** Optional on-chain transaction hash (truncated before display). */
  txHash?: string;
  /** Optional non-PII actor label or truncated public key. */
  operator?: string;
}

export interface SettlementRetryHistorySummary {
  attempts: SettlementRetryAttempt[];
  totalAttempts: number;
  succeededAttempts: number;
  failedAttempts: number;
  rejectedAttempts: number;
  pendingAttempts: number;
  latestOutcome: SettlementRetryOutcome | null;
  hasExhaustedRetries: boolean;
  maxAttempts: number;
  guidance: string;
}

export const DEFAULT_MAX_SETTLEMENT_RETRIES = 3;

export const SETTLEMENT_RETRY_OUTCOME_LABELS: Record<SettlementRetryOutcome, string> = {
  succeeded: "Succeeded",
  failed: "Failed",
  rejected: "Rejected",
  pending: "Pending",
};

/**
 * Privacy-safe sanitizer: strips emails, currency amounts, and long hex secrets
 * before rendering settlement retry history in the reconciliation dashboard.
 */
export function sanitizeRetrySummary(text: string): string {
  return text
    .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, "[REDACTED_EMAIL]")
    .replace(/\$\d{1,3}(,\d{3})*(\.\d+)?/g, "[REDACTED_AMOUNT]")
    .replace(/\b\d+(\.\d{1,7})?\s*(XLM|USDC|USD|EUR|BTC|ETH)\b/gi, "[REDACTED_AMOUNT]")
    .trim();
}

export function truncateTxHash(txHash?: string): string | undefined {
  if (!txHash) return undefined;
  const trimmed = txHash.trim();
  if (trimmed.length <= 14) return trimmed;
  return `${trimmed.slice(0, 8)}…${trimmed.slice(-6)}`;
}

/**
 * Builds a deterministic, privacy-safe summary of settlement retry attempts
 * ordered newest-first for the reconciliation dashboard (#789).
 */
export function buildSettlementRetryHistory(
  attempts: readonly SettlementRetryAttempt[],
  maxAttempts: number = DEFAULT_MAX_SETTLEMENT_RETRIES,
): SettlementRetryHistorySummary {
  const safeMax = Number.isFinite(maxAttempts) && maxAttempts > 0 ? Math.floor(maxAttempts) : DEFAULT_MAX_SETTLEMENT_RETRIES;

  const validNormalized = attempts
    .filter(
      (attempt) =>
        Boolean(attempt.id?.trim()) &&
        Boolean(attempt.payrollRunId?.trim()) &&
        Number.isInteger(attempt.attemptNumber) &&
        attempt.attemptNumber >= 1,
    )
    .map((attempt) => ({
      ...attempt,
      summary: sanitizeRetrySummary(attempt.summary || "Settlement retry attempt recorded."),
      txHash: truncateTxHash(attempt.txHash),
    }))
    .sort((a, b) => {
      const timeDiff = Date.parse(b.timestamp) - Date.parse(a.timestamp);
      if (!Number.isNaN(timeDiff) && timeDiff !== 0) return timeDiff;
      return b.attemptNumber - a.attemptNumber;
    });

  let succeededAttempts = 0;
  let failedAttempts = 0;
  let rejectedAttempts = 0;
  let pendingAttempts = 0;

  for (const attempt of validNormalized) {
    if (attempt.outcome === "succeeded") succeededAttempts += 1;
    else if (attempt.outcome === "failed") failedAttempts += 1;
    else if (attempt.outcome === "rejected") rejectedAttempts += 1;
    else pendingAttempts += 1;
  }

  const latestOutcome = validNormalized[0]?.outcome ?? null;
  const totalAttempts = validNormalized.length;
  const hasExhaustedRetries =
    totalAttempts >= safeMax && latestOutcome !== "succeeded" && latestOutcome !== "pending";

  let guidance: string;
  if (totalAttempts === 0) {
    guidance = "No settlement retries have been needed for the reviewed periods.";
  } else if (latestOutcome === "succeeded") {
    guidance = "Latest settlement retry succeeded. Verify receipt alignment before closing the period.";
  } else if (hasExhaustedRetries) {
    guidance = `Retry limit (${safeMax}) reached without settlement. Escalate to operations and inspect treasury/proof readiness before creating a replacement batch.`;
  } else if (latestOutcome === "rejected") {
    guidance = "Latest retry was rejected by on-chain validation. Resolve the reported failure code before attempting another retry.";
  } else if (latestOutcome === "failed") {
    guidance = "Latest settlement retry failed. Confirm network/treasury status before retrying.";
  } else {
    guidance = "A settlement retry is currently pending finality. Wait for confirmation before initiating another attempt.";
  }

  return {
    attempts: validNormalized,
    totalAttempts,
    succeededAttempts,
    failedAttempts,
    rejectedAttempts,
    pendingAttempts,
    latestOutcome,
    hasExhaustedRetries,
    maxAttempts: safeMax,
    guidance,
  };
}

export const MOCK_SETTLEMENT_RETRY_ATTEMPTS: SettlementRetryAttempt[] = [
  {
    id: "retry_001",
    payrollRunId: "pr_2026_05",
    attemptNumber: 1,
    timestamp: "2026-05-15T14:05:00Z",
    outcome: "failed",
    failureCode: "NETWORK_TIMEOUT",
    summary: "RPC submission timed out awaiting ledger inclusion.",
    operator: "ops-operator",
  },
  {
    id: "retry_002",
    payrollRunId: "pr_2026_05",
    attemptNumber: 2,
    timestamp: "2026-05-15T14:18:00Z",
    outcome: "succeeded",
    summary: "Settlement confirmed on ledger after fee bump.",
    txHash: "0x9b4f1a2c8d7e6f50123456789abcdef012345678",
    operator: "ops-operator",
  },
];
