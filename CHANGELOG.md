# Changelog

All notable changes to the ZK Payroll Dashboard will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- **Recipient Payment Preference Status (#1136)**: The payroll review page shows each recipient's payment preference status, using the status model and panel from #1135.
  - `RecipientPaymentPreferenceStatusPanel` is mounted on `app/payroll/review` with demo preferences (`MOCK_RECIPIENT_PAYMENT_PREFERENCES`, opaque ids only).
  - Preferred assets outside the supported payroll allowlist now raise an `UNSUPPORTED_PREFERRED_ASSET` error and an `invalid` status, without repeating the entered code.
  - The panel shows an unavailable state when `preferences` is `null` (could not be loaded), lists blocked recipients first, and uses a unique heading id.
  - Feature notes in `docs/RECIPIENT_PAYMENT_PREFERENCE_STATUS.md`; tests in `__tests__/lib/payroll/recipientPaymentPreferenceWarnings.test.ts` and `__tests__/components/payroll/RecipientPaymentPreferenceStatusPanel.test.tsx`.
- **Settlement Confirmation Progress Documentation (#1141)**: Guide in `docs/SETTLEMENT_CONFIRMATION_PROGRESS.md` covering stages, stage resolution, timeline timestamps, timing, invalid and unavailable data, and privacy; TSDoc on the exported API in `lib/payroll/settlementConfirmationProgress.ts`.
  - Fixed: timeline exit times were taken from the wrong stage, and the current stage could show an exit time.
  - Fixed: an unrecognized stage or status silently showed "Awaiting submission" and told the operator to submit. It now reports progress as unavailable (`stageRecognized: false`, warning severity) and says not to resubmit.
  - Fixed: `isCancelled` was overridden by an inferred status.
  - Fixed: payment counts in the confirmation message used unnormalized input.
  - Fixed: negative elapsed time on clock skew, and `formatSettlementDuration` producing `60s` or `1m 60s`.
  - `onProgressChange` is reported once per stage change, not on every re-render.
  - Added boundary and failure tests to both existing test files.
- **Asset Decimal Precision Feedback (#1144)**: The post-submission adjustment limit on `/payroll/create` now shows inline decimal precision feedback.
  - Component `components/payroll/AssetDecimalPrecisionFeedback.tsx` renders a polite live region with an icon, a text label and the privacy-safe message; `getAssetDecimalPrecisionInputProps` wires `aria-describedby` and `aria-invalid` on the input.
  - Unavailable precision (no valid asset yet) is shown as a warning; limits with too many decimals or above the network maximum block submission.
  - Tests in `__tests__/components/payroll/AssetDecimalPrecisionFeedback.test.tsx`.
- **Asset Decimal Precision Validation (#1143)**: Payroll amounts can be checked against the decimals their asset settles with before submission.
  - Added to `lib/assets/assetDecimalPrecisionValidation.ts` alongside the rounding feedback from #667/#544: `validateAssetDecimalPrecision`, `validateStellarAmountPrecision`, `resolveAssetDecimals`. Results are `valid`, `empty`, `invalid_format`, `negative`, `zero`, `too_many_decimals`, `exceeds_maximum` (signed 64-bit stroops) or `precision_unavailable` when asset decimals are missing or invalid.
  - Exact string and `bigint` arithmetic; messages never contain the amount. Both validators share `numberToPlainDecimal`, which fixes `validateAssetAmountPrecision` counting `0.00000001` (printed as `1e-8`) as having no decimals.
  - Feature notes in `docs/ASSET_DECIMAL_PRECISION.md`; tests in `__tests__/asset-decimal-precision-validation.test.ts`.
- **Payroll Period Boundary Recovery Flow (#884)**: Improved recovery flow for invalid, inverted, or conflicting payroll period boundaries (settlement windows).
  - Pure decision logic `lib/payroll/periodBoundaryRecovery.ts` evaluating boundary recovery proposals, calculating the next non-overlapping window, and applying recovery mutations with zero exposure of employee or salary figures.
  - Domain types `types/periodBoundary.ts` defining recovery plans, statuses, and action models re-exported via `types/index.ts`.
  - Store extension in `stores/draftScheduleWindows.ts` with `getRecoveryPlan`, `applyRecovery`, and `recoverAndUpsertDraft`.
  - Interactive boundary recovery controls in `PayrollScheduleEditor` (`components/features/schedule/PayrollScheduleEditor.tsx`) offering one-click date swapping and window shifting with polite live region announcements.
  - Collision detector and auto-recovery panel `components/features/payroll/PayrollScheduleCollisionDetector.tsx` mounted on `/payroll/schedule`.
  - Focused test coverage in `__tests__/lib/payroll/period-boundary-recovery.test.ts`, `__tests__/components/PeriodBoundaryRecovery.test.tsx`, and `__tests__/payroll-schedule-collision-recovery.test.tsx`.
- **Treasury Reservation Recovery Flow (#889)**: Expired or expiring funding reservations now get a clear recovery path.
  - `lib/treasury/reservationRecovery.ts` picks the recommended action (Refresh → Revalidate → Cancel → escalate to an administrator) and explains why any action is disabled. It never offers renewal for a lock with a corrupt amount or asset.
  - Store actions `refreshReservation`, `revalidateReservation`, and `cancelReservation` now return a `ReservationActionResult` (`invalid_id`, `not_found`, `not_permitted`, `invalid_data`) instead of silently doing nothing.
  - `ReservationExpiryWarning` highlights the recommended action, shows recovery progress, explains disabled actions, and announces each outcome with an actionable, privacy-safe message. Successful actions are recorded on the reservation timeline.

- **Auditor Views of Archived Payroll Periods (#858)**: Auditors can review archived payroll periods at `/audit/archived-periods` (linked from `/audit`) in a read-only, redacted view.
  - Pure module `lib/audit/auditorArchivedPeriods.ts` (`evaluateAuditorArchivedPeriodAccess`, `groupArchivedPeriodsForAuditor`). It builds the view from an allow list, so `totalAmount`, `employeeCount`, `notes`, `disputeReason` and `archivedBy` never reach the view. Only `isArchived` runs are listed, and malformed records are skipped and counted.
  - The role is read from `GET /api/auth/session`. Admins, operators, expired sessions, failed session checks and invalid or non-archived periods each get a coded, actionable message that holds no payroll data.
  - Component `components/features/audit/AuditorArchivedPeriodsView.tsx` and page `app/audit/archived-periods/page.tsx`
  - Feature notes in `docs/AUDITOR_ARCHIVED_PERIODS.md`
  - Focused test suite `__tests__/auditor-archived-periods-view.test.tsx` covering success, rejection, retry, privacy and boundary cases

- **Rejected Correction Events in Payroll History (#844)**: The History page now lists runs that were rejected after being sent back for corrections.
  - Pure derivation `lib/payroll/rejectedCorrections.ts` (`getRejectedCorrectionEvents`) over each approval draft's `approvalHistory`. It orders entries by timestamp, skips unparseable timestamps, ignores rejections with no prior correction request, and reports correction rounds and whether the drafter resubmitted. Rejections recorded before this change appear too, with no backfill.
  - Privacy: it never reads amounts, headcount, employee ids, or draft notes. A reviewer's reason is shown only if it passes the run-note sensitive-content scan. Otherwise the whole reason is withheld and static, actionable copy is shown instead.
  - Panel `components/features/payroll/RejectedCorrectionHistory.tsx`, mounted on `app/history`
  - Operator notes in `docs/OPERATOR_HANDBOOK.md` (Rejected Corrections)
  - Focused test suite `__tests__/rejected-correction-history.test.tsx` covering success, gate-refused rejection, boundary (multiple rounds, out-of-order and invalid timestamps, blank reasons), privacy, and an end-to-end flow through the approval queue store

- **Dashboard Import Duplicate Salary Commitments (#749)**: Highlights duplicate salary commitments while an employee CSV import is being previewed, and blocks the import until every duplicate is resolved.
  - Pure domain module `src/payroll/importSalaryCommitmentDuplicates.ts` (re-exported from `lib/payroll/importSalaryCommitmentDuplicates.ts`) detecting rows that bind the same salary amount to the same wallet (`duplicate_salary_commitment`) and rows carrying the same commitment value (`identical_commitment_value`); both kinds are blocking, while the same salary on different wallets and the same wallet with different salaries stay out of scope
  - Privacy-safe findings: raw salary amounts and full wallet addresses never reach a message, a group identifier, or a rendered field — groups only carry masked addresses (`GDQP2K…4W37`), truncated commitment values, and source row numbers
  - Warning panel `components/features/employees/ImportSalaryCommitmentDuplicateWarning.tsx` listing each duplicate group with the affected rows, allowing the operator to keep a single row or exclude the group
  - `CsvImport` integration: affected rows are highlighted and badged, `Import all valid` and the per-row import action stay disabled while a group is unresolved, and excluded rows are removed from the import set handed to the import conflict resolver
  - Feature notes in `docs/IMPORT_SALARY_COMMITMENT_DUPLICATES.md`
  - Focused test suites `__tests__/import-salary-commitment-duplicates.test.ts` and `__tests__/import-salary-commitment-duplicate-warning.test.tsx` covering success, rejected, boundary, and privacy cases

- **Dashboard Payroll Operations Health Score (#738)**: Adds a 0-100 health score card to the main dashboard with a Healthy / Needs attention / Critical band and actionable contributing factors (failed, stuck pending and paused runs, reconciliation discrepancies, treasury funding against the next run).
  - Pure scoring module `lib/payroll/operationsHealth.ts`; malformed runs and invalid funding values are excluded and reported, and an empty history returns an insufficient-data state instead of a score
  - Card `components/features/dashboard/DashboardPayrollOperationsHealthCard.tsx`, mounted in `DashboardHome`
  - Feature notes in `docs/PAYROLL_OPERATIONS_HEALTH.md`

- **Dashboard Organization Settings Validation History**: Records a privacy-safe, capped history of organization settings validation runs in the dashboard layer.
  - Pure domain module `src/settings/validationHistory.ts` with `recordSettingsValidation` and `getSettingsValidationHistoryStats`, building on the existing `validateCompanyConfig` flow without modifying it
  - Entries capture `passed` / `failed` status, error and warning counts, failing check labels and messages, company id, and an ISO-8601 timestamp; wallet addresses, salary figures, and employee data never enter an entry
  - Runtime input validation returning `{ ok: false, error }` results with actionable `[Action] failed: [reason]. [Next step].` copy (non-array history, missing or malformed checks, invalid validation clock) — the recorder never throws
  - Retention cap of the newest 50 entries (`MAX_SETTINGS_VALIDATION_HISTORY`) with newest-first ordering, plus aggregate stats (total, passed, failed, last run status and timestamp)
  - Feature notes in `docs/ORGANIZATION_SETTINGS_VALIDATION_HISTORY.md`
  - Focused test suite `__tests__/settings-validation-history.test.ts` covering success, failure, runtime error, retention-cap, empty-history, and privacy cases

- **Dashboard Concurrent Payroll Edit Warnings (#739)**: Implements optimistic lock detection, active editor presence warnings, and session validity controls when multiple operators edit payroll drafts and runs simultaneously.
  - Pure domain module `src/payroll/concurrentPayrollEditWarning.ts` and re-export `lib/payroll/concurrentPayrollEditWarning.ts` evaluating `version_mismatch`, `session_expired`, `concurrent_active_editor`, and `stale_timestamp` conflicts.
  - Structured conflict decision engine (`evaluateConcurrentPayrollEdits`) returning actionable recommended actions (`reload_latest`, `review_changes`, `renew_session`, `proceed_with_caution`) and blocking status.
  - Zero private financial data leaks: guarantees zero employee salaries, identities, or cryptographic secrets are exposed in warning titles, descriptions, or serialized audit entries.
  - UI banner component `ConcurrentPayrollEditWarningBanner` (`components/payroll/ConcurrentPayrollEditWarningBanner.tsx`) rendering severity-tailored accessible alerts (`role="alert"`), active peer count badges, and action triggers.
  - React hook `hooks/useConcurrentPayrollEdit.ts` and Zustand store `stores/payrollConcurrency.ts` managing edit sessions, peer presences, and heartbeats.
  - Integrated concurrent edit warning banner into central payroll overview dashboard in `app/payroll/page.tsx`.
  - Comprehensive unit and component test suites in `__tests__/concurrent-payroll-edit-warnings.test.ts` and `__tests__/concurrent-payroll-edit-warning-banner.test.tsx` covering all conflict paths, edge cases, and privacy invariants.
- **Audit Grant Revocation Status & Timestamp in Dashboard Layer (#515)**: Surfaces immutable revocation timestamps and status badges for third-party compliance audit grants in the dashboard layer.
  - Added `AuditGrantRevocationStatus` component (`components/features/audit/AuditGrantRevocationStatus.tsx` and re-export in `components/audit/AuditGrantRevocationStatus.tsx`) rendering accessible `role="status"` badges, alert banners, and inline timestamps with zero employee salary / PII leakage.
  - Enhanced `AuditGrantScopeDetailsDrawer` (`components/features/audit/AuditGrantScopeDetailsDrawer.tsx`) to support `revokedAt`, `revokedBy`, and `revocationReason`, rendering prominent revocation alerts, timestamp details in the auditor metadata card, and disabling redundant "Revoke Grant" and "Extend Grant" actions when already revoked.
  - Added Audit Grants overview dashboard page at `/audit` (`app/audit/page.tsx`) with lifecycle statistics (total, active, revoked), filter controls, and tabular revocation metadata.
  - Updated `AuditExportWizard` (`components/features/audit/AuditExportWizard.tsx`) to display revocation details and safely block audit packet exports when grants are revoked.
  - Comprehensive unit and integration test suite (`__tests__/audit-grant-revocation.test.tsx`) covering active cases, revoked cases, fallback boundary timestamps, and zero-PII privacy assertions.
- **Dashboard Contract Pause Mutation Guard (#779)**: Enforces disabling of payroll mutation actions across dashboard layers while smart contracts or company operations are paused.
  - Pure evaluation module `src/payroll/contractPauseGuard.ts` and re-export `lib/payroll/contractPauseGuard.ts` with `canPerformMutation`, `assertMutationAllowed`, `isContractPausedForCategory`, and `ContractPausedError`
  - Structured error codes (`CONTRACT_PAUSED`, `MUTATION_DISABLED_CONTRACTS_PAUSED`) with actionable remediation guidance (`/admin`) and suggested action to resume operations
  - Zero private financial data leaks: guarantees no employee records, identities, wallet addresses, or salary numbers are exposed in error messages, tooltips, or diagnostic reports
  - React hook `hooks/useContractPauseGuard.ts` subscribing to company warning pause states and categories
  - Command center integration in `components/features/operations/OperationsCommandCenter.tsx` (`app/operations/page.tsx`) rendering `CONTRACT_PAUSED` banner and disabling mutation cards/navigation with `aria-disabled="true"`
  - Central payroll dashboard overview in `app/payroll/page.tsx` rendering disabled mutation controls (Create Batch, Execute Payroll) and pause status banner
  - Batch creation integration in `app/payroll/create/page.tsx` guarding form submission and disabling draft creation while contracts are paused
  - Comprehensive unit and component test suites in `__tests__/contract-pause-guard.test.ts`, `__tests__/operations-contract-pause.test.tsx`, and `__tests__/payroll-contract-pause.test.tsx` covering successful, rejected, boundary, and privacy preservation cases
- **Dashboard Employee Activation Prerequisite Checks (#627)**: Pure evaluation module `src/payroll/employeeActivationPrerequisites.ts` verifying, before an `activate` transition runs, that the actor is an admin, the record resolves in the roster, the employee is `suspended`, and onboarding has completed; structured blocker codes (`unauthorized`, `missing_record`, `invalid_lifecycle_state`, `onboarding_not_completed`), batch `canProceed` summaries with privacy-safe one-line blocker messages, store integration in `stores/employeeLifecycle.ts`, and unit + store/UI test coverage.
- **Payroll Duplicate Payout Instruction Detection (#682)**: Pure guard `src/payroll/duplicatePayoutDetection.ts` comparing a candidate payout batch against sent/queued history (instruction-id collisions, batch-reference collisions, same-period recipient overlap, identical batches) with intra-batch merging from the #633 engine; privacy-safe masked findings and `assertNoDuplicatePayout`.
- **Payroll Period Reopening Restrictions (#680)**: Pure guard `src/payroll/periodReopenRestrictions.ts` enforcing authenticated privileged roles, 10–500 character reasons, 30-day close window, max reopen cycles, and admin elevation when executed payouts exist; structured decisions with audit markers.
- **Treasury Balance Buffer Enforcement (#679)**: Pure checker `lib/treasury/balanceBuffer.ts` using bigint minor-unit math (`max(percent of balance, minBufferAmount)`, 5%/25k default) with `sufficient`/`buffer_breach`/`insufficient`/`invalid_input` verdicts, safe override gating, and `assertTreasuryBalanceBuffer`.
- **Draft Payroll Comparison Snapshot (#677)**: Snapshot utility `src/payroll/draftComparisonSnapshot.ts` reusing `computeBatchDiff`/`summarizeBatchDiff` for before/after/delta totals, staleness/revision checks, `requiresReapproval`/blocked rows, and privacy-safe audit summaries.

- **Dashboard Payment Asset Compatibility Validation (#626)**: Dashboard-layer check verifying that the Stellar assets intended to pay employees are compatible before a payroll run is executed.
  - Pure evaluation module `lib/assets/paymentAssetCompatibility.ts` with `evaluatePaymentAssetCompatibility` and `assertPaymentAssetCompatibility`, reusing the existing asset code / issuer validators and the supported-asset allowlist
  - Compatibility rules: every assigned asset is on the supported allowlist, issued assets use the supported canonical issuer (native XLM carries none), and the same code never resolves to two or more different issuers across payment targets
  - `compatible` / `warning` / `incompatible` states with actionable blockers (issuer conflicts and canonical mismatches) and advisory warnings (ignored unsupported assets, skipped malformed targets), plus a remediation link to `/settings/assets`
  - Privacy-safe: evaluates only asset codes, issuer accounts, and opaque counts — employee identities, wallet addresses, and payment amounts never enter the result or error messages
  - Dashboard component `DashboardPaymentAssetCompatibilityCheck` rendering an accessible `role="status"` panel with per-state badges, blockers, compatible-asset chips, and a remediation link, mounted in `DashboardHome` inside an `ErrorBoundary`
  - Typed domain contracts in `types/assets.ts` with `PaymentAssetCompatibilityStatus`, `PaymentAssetTarget`, and `PaymentAssetCompatibilityResult`
  - Focused unit and component test suites in `__tests__/payment-asset-compatibility.test.ts` and `__tests__/dashboard-payment-asset-compatibility.test.tsx` covering success, failure, and edge cases (issuer conflicts, canonical mismatch, native XLM carrying an issuer, malformed targets)

- **Dashboard Treasury Liquidity Reserve Monitoring (#630)**: Dashboard card showing whether the treasury can fund the next payroll run and how the balance compares with a target reserve.
  - Pure evaluation module `lib/treasury/liquidityReserve.ts` with `evaluateTreasuryLiquidityReserve`, returning the reserve ratio, payroll runs covered, shortfall, and amount below target; money math runs on 7-decimal integer base units rather than floats
  - `Healthy` / `Low` / `Critical` statuses: at or above the target reserve, below target but covering the next run, and unable to cover the next run (with the shortfall amount)
  - Target reserve configurable through `NEXT_PUBLIC_TREASURY_RESERVE_TARGET_PERCENT` (default `150`, minimum `100`); all thresholds live in the evaluation module
  - Hook `useTreasuryLiquidityReserve` reading the treasury store through an injectable loader, with loading, error-with-retry, and stale-balance handling
  - Component `TreasuryLiquidityReserveCard` mounted in `DashboardHome`, with explicit loading, error, no-scheduled-payroll, and stale states; status is conveyed by icon and text label as well as colour
  - Negative, non-numeric, missing, or over-precise amounts are reported as errors and never as a healthy reserve
  - Typed domain contracts in `types/treasury.ts`; feature notes in `docs/TREASURY_LIQUIDITY_RESERVE.md`
  - Unit and component tests in `__tests__/treasury-liquidity-reserve.test.ts` and `__tests__/dashboard-treasury-liquidity-reserve.test.tsx`
- **Dashboard Compensation Policy Effective-Date Validation**: Dashboard-layer check verifying that every compensation policy revision takes effect on a valid, forward-only calendar date before any further compensation change is scheduled.
  - Pure evaluation module `lib/compensation/compensationPolicyEffectiveDate.ts` with `evaluateCompensationPolicyEffectiveDate`, `assertCompensationPolicyEffectiveDate`, and injectable reference date / scheduling horizon for deterministic checks
  - Eight effective-date rules: required bounded policy id, required `YYYY-MM-DD` date, real calendar day (rejects roll-over dates such as `2026-02-30`), known lifecycle status, no backdating of pending revisions, single active revision, no duplicate effective dates, and no overlapping policy windows — plus a non-blocking scheduling-horizon advisory
  - Dashboard component `DashboardCompensationPolicyCheck` rendering accessible `valid` / `warning` / `invalid` states with per-finding remediation steps and a link to `/settings/payroll-policy`, mounted in `DashboardHome` inside an `ErrorBoundary`
  - Zero compensation leakage: evaluates only policy ids, lifecycle statuses, and effective dates; salary amounts, employee identities, and payout destinations are absent from the domain contracts
  - Typed domain contracts in `types/compensation.ts` with `CompensationPolicyScheduleEntry`, `CompensationPolicyEffectiveDateCheck`, and `CompensationPolicyEffectiveDateResult`
  - Comprehensive unit and component test suites in `__tests__/compensation-policy-effective-date.test.ts` and `__tests__/dashboard-compensation-policy-effective-date.test.tsx`
- **Dashboard Payment Instruction Duplicate Detection (#633)**: Detects, categorizes,
  and explains duplicate payment instructions in payroll drafts or against historical
  execution records in the dashboard layer.
  - New validation and grouping engine in `lib/duplicateDetection.ts` identifying
    duplicate instruction IDs (`instruction_id`), duplicate recipient assignments
    (`recipient`), exact payment instruction matches (`exact_match`), destination wallet
    address reuse across distinct employees (`address`), and collision against previously
    executed instruction identifiers (`collision`)
  - Domain re-export in `src/payroll/paymentInstructionDuplicate.ts` and `src/payroll/index.ts`
  - Accessible, privacy-safe UI component `PaymentInstructionDuplicateWarning.tsx` (`role="alert"`)
    rendering actionable remediation guidance, affected instruction chips, and masked Stellar addresses
  - Backward compatibility in `DuplicateWarningPanel.tsx` supporting both legacy `Employee[]` inputs
    and new `PaymentInstruction[]` batches
  - Strict privacy protections ensuring Stellar addresses are masked (`GDQP2K…4W37`) and raw salary
    figures are never leaked into error messages or alert banners
  - Comprehensive unit and component tests in `__tests__/payment-instruction-duplicate-detection.test.tsx`

- **Dashboard Asset Availability Safety Check**: Operational readiness check verifying configured Stellar assets against allowlist criteria before payroll disbursements are initiated.
  - Pure evaluation module `lib/assets/assetAvailabilitySafety.ts` with `evaluateAssetAvailabilitySafety`, asset symbol validation, and Stellar public key issuer verification
  - Dashboard component `DashboardAssetAvailabilityCheck` rendering accessible available, warning, and blocked states with actionable remediation link to `/settings/assets`
  - Zero financial data leakage: operates solely on asset symbols and public issuer keys without inspecting employee counts, disbursement amounts, or wallet balances
  - Typed domain contracts in `types/assets.ts` with `AssetAvailabilitySafetyStatus` and `AssetAvailabilitySafetyResult`
  - Comprehensive unit and component test suites in `__tests__/asset-availability-safety.test.ts` and `__tests__/dashboard-asset-availability.test.tsx`

- **Organization Policy Migration Validation (#599)**: Validates an organization's
  payroll policy configuration against the current configuration schema before it is
  used for payroll or migrated.
  - New `validateCompanyConfigMigration` API (`lib/company/policyMigration.ts`)
    detecting schema version, migration eligibility, and already-current state
  - New `configSchemaVersion` field on `CompanyConfig` (defaults to version 1 when
    absent; current version is 2) with legacy-policy migration guardrails
  - Actionable migration banner and per-issue messages in the Configuration Health
    checker (Company Setup and Settings pages)
  - Focused unit tests for valid, invalid, unsupported-version, and already-current
    policy states

- **Dashboard payout destination change review (#596)**: Interactive review component and validation rules for reviewing, confirming, or rejecting employee payout destination changes in the dashboard layer of ZK Payroll
  - Address verification prevents confirming invalid Stellar address formats or unchanged addresses matching the previous destination
  - Cooldown guardrail enforces wallet rotation cooldown lock to prevent destination changes mid-cooldown
  - Actionable feedback displays clear error banners (`role="alert"`) and inline validation when confirming or rejecting requests
  - Rejection validation requires an explicit rationale of at least 5 characters with maximum length bounds
  - Dual-mode interface: single-employee drawer review and dashboard-wide overview of all pending destination changes
  - Zero PII / salary leakage: Stellar addresses remain masked (`GDQP2K…4W37`) and financial details are never rendered or logged
  - New modules: `src/payroll/payoutDestinationReview.ts`, `components/review/PayoutDestinationChangeReview.tsx`, `components/features/payroll/PayoutDestinationChangeReview.tsx`

- **SDK Blocked Execution Diagnostics** (#605): Pure, privacy-preserving diagnostics engine in the SDK layer for identifying, categorizing, and explaining why a payroll execution is blocked prior to on-chain submission.
  - Identifies blockers and warnings across treasury reserves, ZK proof readiness/freshness, contract pause states, batch capacity limits, executive approvals, recipient eligibility, wallet rotation cooldowns, session authentication, and **run lifecycle state** (already-executed and cancelled runs).
  - New `RUN_ALREADY_EXECUTED` blocker: prevents re-submission of a run that already has a recorded `executedAt` on-chain confirmation timestamp.
  - New `RUN_CANCELLED` blocker: prevents execution of any run whose status is `cancelled`, regardless of other conditions.
  - `diagnosePayrollRun` convenience helper now automatically derives `isAlreadyExecuted` from `run.executedAt` and `isCancelled` from `run.status === "cancelled"`, so domain-model consumers get lifecycle protection without manual flag wiring.
  - Structured `BlockedExecutionReport` rollup with categorized diagnostics, primary blocker identification, typed remediations, and formatted privacy-safe text reports.
  - Exported through `lib/sdk/blockedExecutionDiagnostics.ts` and SDK root index `lib/sdk/index.ts`.

### Fixed

- **Company switcher access check on session-service errors (#895)**: `CompanySwitcher` now offers "Retry access check" when `/api/auth/session` answers 5xx, instead of telling the employer to sign in again; 401 and other 4xx responses still route to sign-in.

- **Pause status refresh on long-lived audit pages (#842)**: `PauseStatusBanner` (mounted in the root layout, so on every audit page) no longer goes stale when a page stays open for hours.
  - Re-syncs immediately when the tab becomes visible or the window regains focus, and when another tab changes the persisted company pause state
  - A dismissal now applies only to the pause it was made for, so a later pause is shown again without a reload
  - A failed refresh keeps the last known pause status instead of hiding an active pause
  - Regression tests in `__tests__/components/status/PauseStatusBanner.test.tsx`
- **Dashboard home compile errors**: `DashboardHome` no longer fails to parse (unterminated `"USDC` string, `lucide/react` import, two malformed class names) and no longer imports three dashboard panels and two `lib/payroll` evaluators that were never added to the repository.
- **Blocked-execution test mocks** (#605): Corrected all five `PayrollRun` object literals in `__tests__/blocked-execution-diagnostics.test.ts` that would have failed `tsc --noEmit` under `strict: true`:
  - Added missing required `PayrollTransaction` fields (`companyId`, `timestamp`, `createdAt`) to every mock.
  - Changed `status: "completed"` to `status: "verified"` — `"completed"` is not a member of the `"pending" | "verified" | "failed" | "cancelled"` union.
  - Replaced `proof` object literals (`{ circuit, hash, timestamp, status }`) with plain proof-hash strings matching `PayrollTransaction.proof: string`.
  - Removed excess properties (`date`, `type`, `recipient`, `amount`) that are not defined on `PayrollRun` or `PayrollTransaction` and would be rejected by TypeScript's strict excess-property checking.
- **Payroll instruction version badge** (#534): The payroll wizard now shows which payroll instruction (compiled policy payload) governs the run
  - The review and confirmation steps render a version pill next to the "Payroll instructions" label, comparing the version snapshotted when the draft started against the currently saved policy version
  - Indigo `vN` when the draft matches the active policy; amber `vN · drafted` with a tooltip when a newer policy version was saved mid-run — the run keeps its drafted version instead of silently adopting new rules, and the tooltip names the remediation (start a new draft)
  - Snapshots are taken from the **saved** policy only, mirroring the payout limit indicator; unsaved editor edits never affect an in-flight run
  - Restored legacy drafts without a snapshot render the active version as current; runs with no saved policy version hide the badge entirely
  - State-only rendering: the badge carries version numbers and operational metadata only — no amounts, employee data, wallet addresses, or digest material

- **New modules**:
  - `src/payroll/instructionVersion.ts`: Pure version sanitization, draft snapshotting, and privacy-safe status/label derivation (unit tested)
  - `components/features/payroll/PayrollInstructionVersionBadge.tsx`: Accessible version pill with current/stale/unconfigured states and tooltip detail

- **Withholding configuration form validation** (#535): Interactive form component and validation rules for withholding rates, threshold amounts, jurisdiction codes, and effective dates with privacy guardrails preventing salary/PII leakage.
- **Deactivated asset status banner** (#550): Alert banner component and status validation warning operators when a settlement asset is deactivated and offering remediation steps.
- **Payroll period health summary card** (#549): Summary card displaying overall period health status score, treasury funding readiness, cutoff deadlines, and active blockers.
- **Request ID support panel** (#551): Operational support panel and diagnostic bundle generator enabling safe, sanitized trace ID copying for support tickets.
- **Multi-asset rounding explanation tooltip** (#544): An info tooltip next to each asset total on the multi-asset payroll review explains 7-decimal Stellar settlement, how totals are displayed, and the maximum rounding drift for the group (based only on the payment count, never on individual salaries). Keyboard, hover and click accessible; closes on Escape.
- **Visual Regression Coverage for Payroll Status Badges**: Status colours, labels, and contrast are now declared in one contract and asserted by tests, so a failed run cannot quietly render in green
  - `src/payroll/statusBadges.ts` owns the approved label, badge variant, and colour pair for every run lifecycle status (`pending`, `verified`, `failed`, `cancelled`) and every reconciliation outcome (`matched`, `pending`, `mismatched`, `failed`, `manually_reviewed`)
  - `components/ui/StatusBadge.tsx` and `components/features/payroll/ReconciliationBadge.tsx` now read their labels and variants from that contract, so a change is made once and covered by tests; rendered output is unchanged
  - WCAG 2.1 contrast is measured, not assumed: each payroll badge colour pair is scored against the 4.5:1 AA floor for its 12px text, and an unapproved shade fails as unresolvable rather than being quietly accepted
  - Colour-collision detection rejects two statuses on one surface that would be indistinguishable at a glance
  - Label inspection rejects digits, currency symbols, contact details, and over-long labels, so a badge can never carry an amount, a count, or a counterparty
  - Failure diagnostics are actionable but value-free: they name the status, the expected pair, the actual pair, and the measured ratio, so they are safe to print in CI logs
  - The shared `destructive` variant measures 3.60:1 and is recorded in `KNOWN_STATUS_BADGE_CONTRAST_DEVIATIONS` as a tracked deviation; the suite fails if a deviation is claimed for a colour the payroll badges actually use
  - `__tests__/visual-regression/payroll-status-badges.test.tsx` adds 52 tests and 11 snapshots covering per-status rendering, a side-by-side colour family, contrast, collisions, label privacy, and edge cases (unrecognised status, empty status, upper-case status, hidden icon)

- **Privacy-Safe Operational Notes on Payroll Runs (#530)**: Admins can attach handoff context to a payroll run, and a note can never become a place where a salary figure or employee data is stored
  - Rendered as an "Operational Notes" panel on the payroll run detail screen (`/payroll/[id]`), above the employee results table
  - Clear states: empty, live character counter (280 limit), inline `role="alert"` block with per-category rewrite guidance, `role="status"` save confirmation, read-only restriction banner for non-admins, and a lock notice on cancelled or failed runs
  - Blocked content is reported by category — salary or payment amount, employee personal data (roster name, email, wallet address, employee id), and credential or secret — and the message never echoes the note text back
  - Dates (`2026-09-25`), years, batch references (`20260925`), small counts, and compensation vocabulary without a figure ("compensation review", "Q1 bonus run") remain writable so ordinary operations are not blocked
  - The store re-runs the same rules on write, so the role check, run lock, and privacy scan cannot be bypassed by calling the store directly
  - Session-scoped and in-memory only: notes are not persisted to `localStorage` and are not sent to a payroll API, log, or telemetry event; `buildRunNoteAuditEntry` emits run id, note id, role, character count, and timestamp for any future audit trail without the note body

- **New modules**:
  - `lib/privacy/runNotes.ts`: Sensitive-content scanner (compensation / employee identity / credential) and privacy-safe audit metadata builder (unit tested)
  - `src/payroll/runNotes.ts`: Length budget, validation states, admin-only role gate, and run lock rules (unit tested)
  - `stores/payrollRunNotes.ts`: In-memory note store with admin-gated writes, `lastError` surfacing, and body-free audit entries
  - `components/features/payroll/PayrollRunNotesPanel.tsx`: Accessible note panel with editor, findings list, and empty/locked/read-only states

- **Inactive Employee Payroll Warning (#293)**: Reviewer-facing warning for inactive or suspended employees left behind in a payroll draft
  - Payroll drafts store employee ids only, so each draft entry is re-resolved against the current roster every time a reviewer looks at it
  - Shown on the wizard review step, the pre-signing payload review screen (`/payroll/review`), and the executive approvals screen (`/payroll/approvals`)
  - Clear states: silent when every draft entry is eligible, amber warning for inactive or suspended employees, red critical alert when the draft references an id that is no longer in the roster (stale draft data)
  - Every alert names the affected employees, labels the eligibility reason, and lists the two ways to resolve it: drop them from the draft or restore their status on the lifecycle screen
  - The wizard's existing "inactive or invalid employee data" signing blocker now also catches lifecycle suspensions and offboarded records, and names the affected employees instead of a generic message
  - State-only rendering: a warning carries the employee id, display name, and eligibility reason — salary, salary commitment, wallet address, and any other amount never enter the warning, the risk factor text, a log, or telemetry

- **New modules**:
  - `src/payroll/inactiveEmployees.ts`: Pure eligibility rules (`getIneligibilityReason`), draft-order flagging with stale-id detection, reason labels, and the privacy-safe warning/message builder (unit tested)
  - `components/warnings/InactiveEmployeeWarning.tsx`: Accessible `role="alert"` reviewer banner with the affected-employee list, severity variant, and next steps

- **Payroll Submission Progress Stepper (#295)**: Progress visibility for the six-stage payroll submission lifecycle
  - Stages: validation, approval, signing, submission, confirmation, reconciliation
  - Clear per-stage states: in progress, complete, pending, failed, and skipped (cancelled runs)
  - Rendered above the payroll wizard's step nav during execution, on the payroll run detail page for in-flight and historical runs, and as a compact progress column in transaction history rows
  - Stage derivation is a pure, unit-tested module reusable from wizard state, run records, or the redacted payroll event stream
  - State-only rendering: no amounts, employee data, wallet addresses, proofs, or transaction hashes are shown

- **New modules**:
  - `src/payroll/submissionProgress.ts`: Pure stage-ordering, state derivation, summaries, and event-stream mapping (unit tested)
  - `components/stepper/PayrollSubmissionStepper.tsx`: Accessible stepper (nav/list semantics, state markers, compact mode)
  - `components/stepper/SubmissionProgressCell.tsx`: Inline six-dot progress cell with screen-reader summary for table rows

- **Payroll Quick Filters Toolbar (#284)**: One-click filtering of the transaction history by lifecycle state
  - Chip groups for status, approval state, risk state, treasury readiness, and reconciliation outcome
  - Faceted counts on each chip update as other filters narrow the list
  - Toggle semantics (re-click to clear a group) plus a single "Clear quick filters" action
  - Quick filters compose with the existing search, filter panel, and saved views; counts stack in the header filter badge
  - Derived risk and treasury facets are computed from run state only — no salary, employee, wallet, or proof data is surfaced

- **New modules**:
  - `src/payroll/quickFilters.ts`: Pure facet derivation, matching, toggling, and faceted counts (unit tested)
  - `components/filters/PayrollQuickFilters.tsx`: Reusable, accessible toolbar (fieldset/group/checkbox semantics)

### Changed

- **PayrollRunDetail**: Accepts a `userRole` prop (default `operator`) and renders the operational notes panel; the role is also forwarded to the cancellation dialog so role-gated affordances on the run screen agree
- **Payroll run page** (`app/payroll/[id]/page.tsx`): Resolves the signed-in role from the session cookie (`verifySessionToken`) and falls back to `operator`, so only an authenticated admin sees the note editor
- **PayrollWizard**: The review step shows the inactive/suspended employee warning above the draft roster, the confirmation-step signing blocker now also trips on lifecycle suspensions, offboarded records, and stale draft ids, naming the affected employees, and both review and confirmation steps render the payroll instruction version badge comparing the draft's snapshotted policy version against the active one (#534)
- **PayrollReviewRiskScoring**: The `inactive_employee` risk factor now shares the draft eligibility rules, so suspended and offboarded employees (previously scored as clean) and unresolved draft ids are caught; the factor description names them
- **Payroll approvals and payload review screens**: Render the shared reviewer warning above the existing risk score and payload inspector
- **TransactionHistory**: Renders the quick filters toolbar above the results and applies it after search/panel filters; footer count logic extracted to a memo shared with the toolbar
- **Mock data**: `MOCK_TRANSACTIONS` now carry `approvalStatus`, `reconciliationStatus`, and `cancellationReason` state fields for realistic filtering demos (state labels only, amounts unchanged)
- **Types**: `PayrollTransaction` optionally exposes run-state `reconciliationStatus` and `cancellationReason` for history rows

### Testing

- `__tests__/company-switcher-role-changes.test.tsx`: Component tests for employer role changes in the company switcher (#895): admin switch success and same-company no-op, demotion/promotion picked up by the access-check retry, auditor/operator blocking, revoked (401) vs failed (5xx) sessions, malformed and unrecognised session roles, pending and unmount boundaries, wallet/admin-address guard messages, and privacy assertions that no employee, salary, or wallet data from the session response is rendered
- `__tests__/instruction-version-rule.test.ts`: Unit tests for version sanitization (fractional, zero, negative, NaN), draft snapshotting, current/stale/unconfigured derivation (including draft-newer-than-saved), the wizard store delegation, and a privacy assertion that no amount, address, or employee id survives into a label or detail
- `__tests__/instruction-version-badge.test.tsx`: Component tests for the current and stale pill states (including the "drafted" marker and aria-label), hidden unconfigured state, snapshot/clear store behaviour, and agreement between the shared derivation and the badge
- `__tests__/inactive-employees-rule.test.ts`: 16 unit tests for eligibility reasons (active, pending, inactive, suspended, offboarded), draft-order flagging, stale-id detection, de-duplication, severity escalation, and a privacy assertion that no salary, commitment, or wallet value survives into a warning
- `__tests__/inactive-employee-warning.test.tsx`: 7 component tests for the clean (silent) state, the amber warning naming inactive and suspended employees, the critical stale-record state, redaction of amounts, and the risk-score factor for a suspended employee
- `__tests__/inactive-employee-payroll-wizard.test.tsx`: 3 integration tests covering a suspended employee blocking wallet signing, an all-active draft staying unblocked, and the reviewer warning with next steps on the draft review step
- `__tests__/payroll-quick-filters.test.ts`: 21 unit tests for derivation, matching, toggle immutability, and faceted counts
- `__tests__/payroll-quick-filters-toolbar.test.tsx`: 10 component/integration tests covering chip toggling, counts, empty-result guidance, clear-all, archived mode, and a privacy assertion that the toolbar never renders amounts, hashes, proofs, or employee data

### Transaction Detail Drawer (previously tracked under [Unreleased])

- **Transaction Detail Drawer**: Comprehensive detail view for inspecting payroll transactions
  - View transaction summary with total amount and employee count
  - Display verification status with clear visual indicators and explanations
  - Show timeline with creation and verification timestamps
  - View zero-knowledge proof (masked by default, revealed on demand)
  - Display blockchain transaction hash with copy-to-clipboard functionality
  - Direct link to Stellar Expert blockchain explorer
  - Privacy notice explaining data protection measures
  - Responsive slide-out drawer interface
  - Full accessibility support with ARIA labels and keyboard navigation
  - Clickable table rows for quick access
  - Dedicated "Details" button in actions column

- **Reconciliation status history**:
  - Added namespaced badges for `Matched`, `Pending`, `Mismatched`, `Failed`, and `Manually reviewed` outcomes
  - Added reconciliation-aware filtering, search, CSV labels, and legacy `complete`/`partial` normalization
  - Added privacy-safe status resolution that does not render private payroll values

- **UI Components**:
  - `Sheet`: Slide-out drawer component based on Radix UI Dialog
  - `Badge`: Status indicator component with multiple variants
  - `ScrollArea`: Scrollable content area based on Radix UI

- **Testing**:
  - Comprehensive test suite for TransactionDetailDrawer component
  - Tests for status display, proof masking, clipboard operations, and null handling
  - Reconciliation resolver, badge, filtering, legacy mapping, privacy, and edge-case coverage

- **Documentation**:
  - Detailed feature documentation in `docs/TRANSACTION_DETAIL_FEATURE.md`
  - User guide in `docs/TRANSACTION_DETAIL_USAGE.md`
  - Updated README with feature highlights

#### Changed

- **TransactionHistory**: Enhanced with transaction detail integration
  - Added hover effects on table rows
  - Added "Details" button in new Actions column
  - Added click handlers for opening detail view
  - Updated column count in empty state
  - Import and use TransactionDetailDrawer component
  - Renders the #284 quick filters toolbar above the results (see Added above)

#### Technical Details

- Implemented progressive disclosure pattern for sensitive data
- Added value masking utility for ZK proofs
- Integrated clipboard API with user feedback
- Used Tailwind CSS for consistent styling
- Followed accessibility best practices (WCAG AA)
- Maintained privacy-first design principles

#### Security

- ZK proofs masked by default to prevent accidental exposure
- Individual salaries remain encrypted and hidden
- Clear privacy notice on every transaction detail view
- Secure external links with `noopener` and `noreferrer`

#### Dependencies

- Added `@radix-ui/react-dialog` ^1.1.17
- Added `@radix-ui/react-scroll-area` ^1.2.12

## Previous Versions

### To be documented from git history
