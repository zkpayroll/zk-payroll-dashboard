# Settlement Confirmation Progress

Shows operators where a submitted payroll settlement is between submission and final reconciliation, what to do next, and when something went wrong. Display only: it never submits, retries or moves funds.

Issues: #1059 (feature), #1141 (documentation and fixes)

## Where it lives

| Concern | Location |
| --- | --- |
| Stage resolution, timeline, timing, messages | `lib/payroll/settlementConfirmationProgress.ts` |
| Input from a payroll run or transaction | `buildSettlementConfirmationInputFromRun` in the same module |
| Panel | `components/payroll/SettlementConfirmationProgressPanel.tsx` |
| Mounted on | `app/payroll/page.tsx`, `app/payroll/[id]/page.tsx`, `components/features/transactions/TransactionDetailDrawer.tsx` |
| Tests | `__tests__/lib/payroll/settlementConfirmationProgress.test.ts`, `__tests__/components/payroll/SettlementConfirmationProgressPanel.test.tsx`, `__tests__/settlement-confirmation-progress-dashboard.test.tsx` |

`buildSettlementConfirmationInputFromRun(run, now?)` maps a `PayrollRun` or `PayrollTransaction` to panel input using only its id, status, employee count, proof and transaction-hash presence, timestamps and reconciliation status. A verified run becomes `confirmed_on_chain`, `reconciling`, `reconciliation_complete` or `settlement_failed` depending on its reconciliation status; a pending or paused run becomes `in_flight` with a transaction hash, `submitted` with a proof, and `pending_submission` otherwise; failed and cancelled runs become `settlement_failed`.

## Stages

| Stage | Label | Progress | Severity | Next step shown to the operator |
| --- | --- | --- | --- | --- |
| `pending_submission` | Awaiting submission | 10% | info | Submit with **Confirm Payroll Run** |
| `submitted` | Submitted | 25% | info | Wait for network inclusion |
| `in_flight` | In flight | 40% | info | Wait for on-chain finality |
| `confirmed_on_chain` | Confirmed on-chain | 70% | info | Wait for reconciliation |
| `reconciling` | Reconciling | 85% | warning | Check back shortly |
| `reconciliation_complete` | Reconciliation complete | 100% | success | Archive or export the results |
| `settlement_failed` | Settlement failed | 0% | error | Review the failure and retry |

`reconciliation_complete` and `settlement_failed` are terminal; `isSettlementConfirmationComplete` returns true only for these two. After a failure no stage on the timeline is shown as reached.

## How the stage is resolved

1. `currentStage`, matched case-insensitively with surrounding spaces ignored. Aliases: `pending`, `processing`, `confirmed`, `finalized`, `settled`, `reconciliation_pending`, `reconciliation_matched`, `failed`.
2. If the stage is missing or not recognized: `status` (`settled`, `submitted`, `failed`, `cancelled`, `reconciling`, `pending`), then `reconciliationStatus` (`failed` or `mismatched` → failed, `pending` → reconciling, `matched` → complete).
3. `isCancelled: true` or a `status` of `cancelled` (any case) always forces `settlement_failed`, even over an explicit stage or a settled status.
4. With nothing reported at all, the stage is `pending_submission`.

## Timeline timestamps

Each reached stage gets the time it was entered, and a stage is exited when the next stage is entered.

| Stage | Entered at |
| --- | --- |
| `submitted` | `submittedAt` |
| `in_flight` | Not tracked, so `submitted` has no exit time |
| `confirmed_on_chain` | `confirmedAt` |
| `reconciling` | `reconciliationStartedAt` |
| `reconciliation_complete` | `reconciliationCompletedAt` |

A stage that hasn't been reached never shows a time, and the current stage never shows an exit time.

## Timing

- **Elapsed** is measured from `submittedAt` and hidden when it is zero. A submission time in the future (clock skew) counts as zero rather than negative.
- **Estimated remaining** uses fixed per-stage estimates (10 s submitted, 30 s in flight, 5 s confirmed, 60 s reconciling) and is never negative. Terminal stages have no estimate.
- `formatSettlementDuration` rounds up once and then splits: `59.5` → `1m`, `65` → `1m 5s`. Negative or non-finite input gives `unknown`.
- Pass `now` (epoch ms) for deterministic results in tests.

## Invalid and unavailable data

| Input | Behaviour |
| --- | --- |
| Batch id missing, empty, over 64 characters or containing anything other than letters, digits, `.`, `_`, `:`, `-` | Shown as `unknown-batch` |
| Negative or non-finite timestamp | Ignored |
| Negative, non-finite or fractional payment count | Negative and non-finite become 0; fractions are floored |
| Confirmed count above the payment count | Clamped to the payment count |
| Confirmed count of 0 | Counts are left out of the message |
| Stage, status or reconciliation status reported but not recognized | **Progress unavailable**: severity `warning`, `stageRecognized: false`, summary "Settlement status unavailable." The next step says to refresh the status and **not** to resubmit, because the run may already be on-chain. The unrecognized value is never echoed. |

The panel renders a failed settlement as `role="alert"`, a reconciled one as `role="status"`, and every other state as a region labelled by its heading. The progress bar exposes `aria-valuenow`, `aria-valuemin` and `aria-valuemax`. `onProgressChange` is called after the first render and once each time the evaluated stage changes, not on re-renders with the same stage.

## Privacy

- Input and output carry only an opaque batch id, stage and status names, timestamps and payment counts.
- The module never reads amounts, employee names, wallet addresses or proof data, and never echoes free-text stage or status values.
- The panel shows a standing privacy notice and renders nothing beyond the evaluated progress.
