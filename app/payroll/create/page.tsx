"use client";

import { useState, useMemo } from "react";
import DashboardLayout from "@/components/layout/DashboardLayout";
import { AssetSymbolInput } from "@/components/features/assets/AssetSymbolInput";
import BatchReferenceInput from "@/components/features/payroll/BatchReferenceInput";
import { normalizeAssetSymbol } from "@/lib/assets/normalizeAssetSymbol";
import { validateBatchReferenceWithDuplicateCheck } from "@/lib/validation/batchReference";
import DraftDescriptionInput from "@/components/payroll/DraftDescriptionInput";
import {
  AssetDecimalPrecisionFeedback,
  getAssetDecimalPrecisionInputProps,
} from "@/components/payroll/AssetDecimalPrecisionFeedback";
import { validateStellarAmountPrecision } from "@/lib/assets/assetDecimalPrecisionValidation";
import { validateDraftDescription } from "@/lib/validation/draftDescription";
import { MOCK_PAYROLL_RUNS } from "@/lib/api/mockData";
import { Coins, Shield, UserCheck, AlertTriangle, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useContractPauseGuard } from "@/hooks/useContractPauseGuard";
import type { UserRole } from "@/types";
import { checkRoleForSubmission, refreshEmployerRole } from "@/lib/auth/refreshEmployerRole";
import {
  RetryPolicyDecisionLog,
  type RetryPolicyDecisionEntry,
  type RetryReasonCode,
} from "@/lib/payroll/retryPolicyDecisionLog";

// Known batch references for duplicate guidance — demo uses mock run ids plus example refs
const KNOWN_BATCH_REFERENCES = [...MOCK_PAYROLL_RUNS.map((r) => r.id), "BATCH-2025-001", "payroll_q1_2025"];

/**
 * Payroll operator permission model.
 *
 * The dashboard must validate that the current operator holds the
 * `create:payroll` permission before allowing a draft batch to
 * be created. This is a privacy-aware gate: we only expose the operator's
 * role label and the missing permission, never salary or amount data.
 */
export type PayrollPermission = "create:payroll" | "view:payroll" | "approve:payroll";

export type PayrollOperatorRole = "admin" | "operator" | "viewer" | "guest";

export interface PayrollOperator {
  id: string;
  name: string;
  role: PayrollOperatorRole;
  permissions: PayrollPermission[];
}

/**
 * Role → permission matrix used to derive effective permissions.
 * Keeping this explicit makes the gate auditable and easy to test.
 */
export const ROLE_PERMISSIONS: Record<PayrollOperatorRole, PayrollPermission[]> = {
  admin: ["create:payroll", "view:payroll", "approve:payroll"],
  operator: ["create:payroll", "view:payroll"],
  viewer: ["view:payroll"],
  guest: [],
};

export interface PermissionCheckResult {
  allowed: boolean;
  operator: PayrollOperator;
  required: PayrollPermission;
  message: string;
}

/**
 * Validate whether an operator may create a payroll batch.
 *
 * Returns an actionable message when denied so the UI can surface
 * clear guidance to the operator without leaking sensitive data.
 */
export function validatePayrollOperatorPermission(
  operator: PayrollOperator,
  required: PayrollPermission = "create:payroll",
): PermissionCheckResult {
  if (!operator || typeof operator.id !== "string" || operator.id.trim().length === 0) {
    return {
      allowed: false,
      operator,
      required,
      message: "No payroll operator is signed in. Sign in with an operator account to create a payroll batch.",
    };
  }

  if (!operator.role || !(operator.role in ROLE_PERMISSIONS)) {
    return {
      allowed: false,
      operator,
      required,
      message: `Unknown payroll role "${operator.role}". Contact an administrator to assign a valid role.`,
    };
  }

  const effective = new Set([
    ...(ROLE_PERMISSIONS[operator.role] ?? []),
    ...(Array.isArray(operator.permissions) ? operator.permissions : []),
  ]);

  if (!effective.has(required)) {
    return {
      allowed: false,
      operator,
      required,
      message: `Operator "${operator.name || operator.id}" with role "${operator.role}" lacks the "${required}" permission required to create a payroll batch.`,
    };
  }

  return {
    allowed: true,
    operator,
    required,
    message: `Operator "${operator.name || operator.id}" is authorized to create payroll batches.`,
  };
}

/**
 * Default operator used by the dashboard when no explicit operator id
 * is provided. This mirrors the demo auth session and keeps the flow
 * working without a real backend.
 */
export const DEFAULT_PAYROLL_OPERATOR: PayrollOperator = {
  id: "operator-demo-001",
  name: "Demo Operator",
  role: "operator",
  permissions: [],
};

/**
 * Sensitive diagnostic redaction.
 *
 * The developer diagnostic panel on this page renders raw input values.
 * Raw inputs can contain sensitive data (account numbers, emails,
 * token-like strings, long numeric amounts). This helper redacts those
 * patterns before they are rendered so diagnostic copy never leaks sensitive values to the screen, logs, or screenshots.
 */
export interface RedactionResult {
  redacted: string;
  wasRedacted: boolean;
}

const REDACTED_PLACEHOLDER = "[redacted]";

// Email addresses (e.g. payroll@example.com)
const EMAIL_PATTERN = /[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}/g;
// Long digit sequences (account numbers, wallet ids, amounts)
const LONG_DIGITS_PATTERN = /\d(?:[\s\-]?\d){3,}/g;
// Token-like strings (API keys, secrets, hashes)
const TOKEN_PATTERN = /[a-zA-Z0-9_\-]{24,}/g;

export function redactSensitiveDiagnosticValue(value: string | null | undefined): RedactionResult {
  if (value == null || value === "") {
    return { redacted: "", wasRedacted: false };
  }

  const original = String(value);
  const redacted = original
    .replace(EMAIL_PATTERN, REDACTED_PLACEHOLDER)
    .replace(LONG_DIGITS_PATTERN, REDACTED_PLACEHOLDER)
    .replace(TOKEN_PATTERN, REDACTED_PLACEHOLDER);

  return { redacted, wasRedacted: redacted !== original };
}

export interface AdjustmentLimitValidationResult {
  isValid: boolean;
  normalized: string;
  message: string;
}

/**
 * Validate the post-submission adjustment limit.
 *
 * An empty value is valid and means "no adjustments allowed".
 * Otherwise the value must be a non-negative finite number.
 */
export function validateAdjustmentLimit(raw: string): AdjustmentLimitValidationResult {
  const trimmed = (raw ?? "").trim();
  if (trimmed.length === 0) {
    return { isValid: true, normalized: "0", message: "No post-submission adjustments allowed." };
  }
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) {
    return {
      isValid: false,
      normalized: "",
      message: `Adjustment limit "${trimmed}" is not a valid number. Enter a non-negative amount.`,
    };
  }
  if (parsed < 0) {
    return {
      isValid: false,
      normalized: "",
      message: "Adjustment limit cannot be negative. Enter a non-negative amount.",
    };
  }
  return { isValid: true, normalized: String(parsed), message: "Adjustment limit is valid." };
}

/** Session roles map onto the create page's operator roles; auditors are read-only. */
export function toPayrollOperatorRole(role: UserRole): PayrollOperatorRole {
  return role === "auditor" ? "viewer" : role;
}

function toSessionRole(role: PayrollOperatorRole): UserRole | null {
  if (role === "viewer") return "auditor";
  return role === "admin" || role === "operator" ? role : null;
}

export default function PayrollCreatePage() {
  const [assetRaw, setAssetRaw] = useState("");
  const [batchRef, setBatchRef] = useState("");
  const [description, setDescription] = useState("");
  const [submitted, setSubmitted] = useState<{ asset: string; batchRef: string; description: string; adjustmentLimit?: string } | null>(null);
  const [adjustmentLimit, setAdjustmentLimit] = useState("");
  const [adjustmentLimitError, setAdjustmentLimitError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retryLog] = useState(() => new RetryPolicyDecisionLog());
  const [lastRetryDecision, setLastRetryDecision] = useState<RetryPolicyDecisionEntry | null>(null);

  // The operator driving this dashboard session. In a live app this would
  // come from the auth context; the default keeps the demo flow working. The
  // role is re-read from the server on every submit (#856), so a stale role
  // cannot authorize a submission.
  const [operator, setOperator] = useState<PayrollOperator>(DEFAULT_PAYROLL_OPERATOR);
  const [isRefreshingRole, setIsRefreshingRole] = useState(false);
  const [roleNotice, setRoleNotice] = useState<string | null>(null);

  const { isMutationDisabled, checkAction } = useContractPauseGuard();

  const permissionCheck = useMemo(
    () => validatePayrollOperatorPermission(operator, "create:payroll"),
    [operator],
  );

  /**
   * Record a retry policy decision and surface it to the operator.
   * The log is privacy-safe: only opaque ids and decision metadata.
   */
  const recordRetryDecision = (
    reasonCode: RetryReasonCode,
    retryable: boolean,
    message: string,
    batchReference?: string,
  ) => {
    try {
      const entry = retryLog.record({
        operatorId: operator.id,
        batchReference,
        retryable,
        reasonCode,
        message,
      });
      setLastRetryDecision(entry);
      return entry;
    } catch (decisionError) {
      // Logging must never block the payroll flow. Surface the failure
      // to the operator so it is actionable but keep the flow alive.
      const message2 =
        decisionError instanceof Error ? decisionError.message : "Unknown retry decision logging error.";
      setLastRetryDecision({
        id: "retry-dec-error",
        timestamp: new Date().toISOString(),
        decision: "blocked",
        retryable: false,
        reasonCode: reasonCode,
        message: `Retry decision could not be logged: ${message2} Contact support if this persists.`,
        operatorId: operator.id,
      });
      return null;
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isRefreshingRole) return;

    // Contract pause gate: deny mutation actions when contracts are paused
    const pauseCheck = checkAction("create_payroll_draft");
    if (!pauseCheck.allowed) {
      setError(pauseCheck.message);
      setSubmitted(null);
      recordRetryDecision("contract_paused", false, pauseCheck.message, batchRef);
      return;
    }

    // Refresh the employer role before anything else: the role on screen may
    // be stale. If it cannot be confirmed, nothing is submitted.
    setIsRefreshingRole(true);
    const refresh = await refreshEmployerRole().finally(() => setIsRefreshingRole(false));
    const roleCheck = checkRoleForSubmission(refresh, toSessionRole(operator.role));
    if (!roleCheck.ok) {
      setError(roleCheck.message);
      setSubmitted(null);
      recordRetryDecision("role_refresh_failed", roleCheck.retryable, roleCheck.message, batchRef);
      return;
    }

    const activeOperator: PayrollOperator =
      toPayrollOperatorRole(roleCheck.role) === operator.role
        ? operator
        : { ...operator, role: toPayrollOperatorRole(roleCheck.role) };
    if (roleCheck.changed) {
      setOperator(activeOperator);
      setRoleNotice(
        `Your employer role was refreshed and is now "${activeOperator.role}". It was applied to this submission.`,
      );
    } else {
      setRoleNotice(null);
    }

    // Permission gate: deny before any field work is done, using the fresh role.
    const freshPermission = validatePayrollOperatorPermission(activeOperator, "create:payroll");
    if (!freshPermission.allowed) {
      setError(freshPermission.message);
      setSubmitted(null);
      recordRetryDecision("permission_denied", false, freshPermission.message, batchRef);
      return;
    }

    const assetResult = normalizeAssetSymbol(assetRaw);
    if (!assetResult.isValid) {
      setError(assetResult.validationError);
      setSubmitted(null);
      recordRetryDecision("invalid_asset", true, assetResult.validationError, batchRef);
      return;
    }
    const batchResult = validateBatchReferenceWithDuplicateCheck(batchRef, KNOWN_BATCH_REFERENCES);
    if (!batchResult.isValid) {
      setError(batchResult.message);
      setSubmitted(null);
      recordRetryDecision("invalid_batch_reference", true, batchResult.message, batchRef);
      return;
    }
    const descriptionResult = validateDraftDescription(description);
    if (!descriptionResult.isValid) {
      setError(descriptionResult.message);
      setSubmitted(null);
      recordRetryDecision("invalid_description", true, descriptionResult.message, batchRef);
      return;
    }
    const limitResult = validateAdjustmentLimit(adjustmentLimit);
    if (!limitResult.isValid) {
      setError(limitResult.message);
      setAdjustmentLimitError(limitResult.message);
      setSubmitted(null);
      recordRetryDecision("invalid_adjustment_limit", true, limitResult.message, batchRef);
      return;
    }
    // #1144: the limit must also fit the asset's decimal precision. The
    // asset is valid at this point, so precision is always available here.
    const limitPrecision = validateStellarAmountPrecision(adjustmentLimit, assetResult.normalized, {
      allowZero: true,
    });
    if (limitPrecision.blocking) {
      setError(limitPrecision.message);
      setSubmitted(null);
      recordRetryDecision("invalid_adjustment_limit", true, limitPrecision.message, batchRef);
      return;
    }
    setAdjustmentLimitError(null);
    setError(null);
    // Privacy-safe: only normalized asset + batch reference (opaque ID) — no amounts
    setSubmitted({
      asset: assetResult.normalized,
      batchRef: batchResult.normalized,
      description: description,
      adjustmentLimit: limitResult.normalized,
    });
    recordRetryDecision(
      "validation_passed",
      true,
      "Draft batch validation passed; subsequent submission attempts are retryable.",
      batchResult.normalized,
    );
  };

  const result = normalizeAssetSymbol(assetRaw);
  // #1144: inline decimal precision feedback for the adjustment limit. Until
  // a valid asset is entered, precision is reported as unavailable.
  const adjustmentLimitPrecision = useMemo(
    () =>
      validateStellarAmountPrecision(adjustmentLimit, result.isValid ? result.normalized : "", {
        allowZero: true,
      }),
    [adjustmentLimit, result.isValid, result.normalized],
  );
  const adjustmentLimitPrecisionProps = getAssetDecimalPrecisionInputProps(
    adjustmentLimitPrecision,
    "adjustment-limit-precision",
  );
  const batchValidation = useMemo(
    () => validateBatchReferenceWithDuplicateCheck(batchRef, KNOWN_BATCH_REFERENCES),
    [batchRef],
  );
  const descriptionValidation = useMemo(
    () => validateDraftDescription(description),
    [description],
  );

  // Redact sensitive patterns before rendering the diagnostic panel.
  const assetDiagnostic = redactSensitiveDiagnosticValue(assetRaw);
  const batchDiagnostic = redactSensitiveDiagnosticValue(batchRef);
  const descriptionDiagnostic = redactSensitiveDiagnosticValue(description);
  const hasRedaction =
    assetDiagnostic.wasRedacted || batchDiagnostic.wasRedacted || descriptionDiagnostic.wasRedacted;

  return (
    <DashboardLayout>
      <div className="max-w-2l mx-auto space-y-6">
        <header className="bg-white rounded-lg shadow-sm p-6">
          <div className="flex items-center gap-3">
            <div className="w-11 h-10 rounded-full bg-indigo-50 flex items-center justify-center">
              <Coins className="w-5 h-5 text-indigo-600" />
            </div>
            <div>
              <h1 className="text-xl font-semibold text-gray-900">Create Payroll Batch</h1>
              <p className="text-sm text-gray-500 mt-0.5">Enter asset details — symbols are normalized for consistency before submission.</p>
            </div>
          </div>
        </header>

        <div data-testid="payroll-operator-permission" className="bg-white rounded-lg shadow-sm p-4">
          <div className="flex items-center gap-2 text-sm">
            {permissionCheck.allowed ? (
              <>
                <UserCheck className="w-4 h-4 text-green-600" />
                <span className="text-gray-700">
                  Operator: <span className="font-medium">{operator.name || operator.id}</span> (<span className="font-mono">{operator.role}</span>)— authorized to create payroll batches.
                </span>
              </>
            ) : (
              <>
                <AlertTriangle className="w-4 h-4 text-red-600" />
                <span className="text-red-700" data-testid="payroll-operator-denied">
                  {permissionCheck.message}
                </span>
              </>
            )}
          </div>
        </div>

        {roleNotice && (
          <div
            role="status"
            data-testid="payroll-role-refreshed"
            className="rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900"
          >
            {roleNotice}
          </div>
        )}

        {isMutationDisabled && (
          <div
            role="alert"
            data-testid="contract-paused-alert"
            className="bg-amber-50 border border-amber-300 rounded-lg p-4 text-sm text-amber-900"
          >
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span className="font-medium">
                Payroll smart contracts are currently paused. Batch creation and other mutation actions are disabled.
              </span>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="bg-white rounded-lg shadow-sm p-6 space-y-6">
          <AssetSymbolInput value={assetRaw} onChange={(raw) => setAssetRaw(raw)} />

          <BatchReferenceInput
            value={batchRef}
            onChange={setBatchRef}
            existingReferences={KNOWN_BATCH_REFERENCES}
            label="External batch reference"
            placeholder="e.g. BATCH-2025-001"
          />

          <DraftDescriptionInput
            value={description}
            onChange={setDescription}
          />

          <div className="space-y-1">
            <label htmlFor="adjustment-limit" className="block text-sm font-medium text-gray-700">
              Post-submission adjustment limit
            </label>
            <input
              id="adjustment-limit"
              type="number"
              min="0"
              step="any"
              inputMode="decimal"
              value={adjustmentLimit}
              onChange={(e) => {
                setAdjustmentLimit(e.target.value);
                setAdjustmentLimitError(null);
              }}
              placeholder="e.g. 1000"
              aria-invalid={
                adjustmentLimitError ? true : adjustmentLimitPrecisionProps["aria-invalid"]
              }
              aria-describedby={[
                adjustmentLimitError ? "adjustment-limit-error" : "adjustment-limit-hint",
                adjustmentLimitPrecisionProps["aria-describedby"],
              ].join(" ")}
              className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
            {adjustmentLimitError ? (
              <p id="adjustment-limit-error" data-testid="adjustment-limit-error" className="text-xs text-red-600">
                {adjustmentLimitError}
              </p>
            ) : (
              <p id="adjustment-limit-hint" className="text-xs text-gray-500">
                Maximum amount that can be adjusted after submission. Leave empty to disallow adjustments.
              </p>
            )}
            <AssetDecimalPrecisionFeedback
              id="adjustment-limit-precision"
              result={adjustmentLimitPrecision}
            />
          </div>

          <div className="rounded-lg bg-gray-50 border p-3 text-xs text-gray-600">
            <p className="font-medium text-gray-700 mb-1 flex items-center gap-1">
              <Shield className="w-3.5 h-3.5" /> Privacy &amp; validation
            </p>
            <p>Asset raw: <span className="font-mono">{assetDiagnostic.redacted || "—"}</span> → <span className="font-mono font-medium">{result.normalized || "—"}</span> {result.isValid ? "✓" : `x● ${result.validationError}`} {result.wasNormalized && <span className="text-amber-700">(normalized)</span>}</p>
            <p>Batch ref: <span className="font-mono">{batchDiagnostic.redacted || "—"}</span> → <span className="font-mono font-medium">{batchValidation.normalized || "—"}</span> {batchValidation.isValid ? "✓ no duplicate" : `x● ${batchValidation.message}`}</p>
            <p>Description: <span className="font-mono">{descriptionDiagnostic.redacted || "—"}</span> {descriptionValidation.isValid ? "✓ no sensitive data" : `x● <span className="text-red-700">{descriptionValidation.message}</span>`}</p>
            {hasRedaction && (
              <p className="text-amber-700 mt-1">
                Sensitive values are redacted in this diagnostic view.
              </p>
            )}
          </div>

          {error && (
            <div
              role="alert"
              data-testid="payroll-create-error"
              className="bg-red-50 border border-red-300 rounded-lg p-3 text-sm text-red-700"
            >
              {error}
            </div>
          )}

          {submitted && (
            <div
              data-testid="payroll-create-success"
              role="status"
              className="rounded-md bg-green-50 border border-green-200 p-3 text-sm text-green-800"
            >
              Payroll batch draft created for asset <span className="font-mono font-semibold">{submitted.asset}</span> with reference <span className="font-mono font-semibold">{submitted.batchRef}</span>. Normalized values will be used for on-chain submission.
            </div>
          )}

          {lastRetryDecision && (
            <div
              data-testid="payroll-retry-decision"
              data-decision={lastRetryDecision.decision}
              data-reason-code={lastRetryDecision.reasonCode}
              role="status"
              aria-live="polite"
              className={
                lastRetryDecision.retryable
                  ? "rounded-md bg-sky-50 border border-sky-200 p-3 text-sm text-sky-900"
                  : "rounded-md bg-slate-50 border border-slate-200 p-3 text-sm text-slate-900"
              }
            >
              <div className="flex items-center gap-2">
                <RotateCcw className="w-4 h-4 shrink-0" />
                <span className="font-medium">
                  Retry policy: {lastRetryDecision.retryable ? "allowed" : "blocked"}
                </span>
                <span className="font-mono text-xs">({lastRetryDecision.reasonCode})</span>
              </div>
              <p className="mt-1">{lastRetryDecision.message}</p>
              <p className="mt-1 text-xs opacity-70">
                Decision logged at {lastRetryDecision.timestamp} for operator <span className="font-mono">{lastRetryDecision.operatorId}</span>.
              </p>
            </div>
          )}

          <div className="flex gap-3">
            <button
              type="submit"
              disabled={!permissionCheck.allowed || isMutationDisabled || isRefreshingRole}
              aria-disabled={!permissionCheck.allowed || isMutationDisabled || isRefreshingRole}
              title={isMutationDisabled ? "Disabled: Payroll contracts are paused" : undefined}
              className="px-4 py-2 rounded-md bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              data-testid="payroll-create-submit"
            >
              {isRefreshingRole ? "Checking your role…" : "Create draft batch"}
            </button>
            <Link
              href="/payroll/drafts"
              className="px-4 py-2 rounded-md border border-gray-300 text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors"
            >
              View drafts
            </Link>
          </div>
        </form>

        {submitted && (
          <div data-testid="payroll-draft-created" className="bg-green-50 border border-green-300 rounded-lg p-4 text-sm text-green-900">
            <p className="font-medium">Draft batch created</p>
            <p>Asset: <span className="font-mono">{submitted.asset}</span></p>
            <p>Batch reference: <span className="font-mono">{submitted.batchRef}</span></p>
          </div>
        )}

        <p className="text-xs text-gray-500">
          <Link href="/payroll" className="text-indigo-600 hover:underline">
            Back to payroll
          </Link>
        </p>
      </div>
    </DashboardLayout>
  );
}