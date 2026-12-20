# Payout Retry Eligibility

How the dashboard decides whether a failed payroll run can be retried. The rules live in
`src/payroll/payoutRetryDiagnostics.ts` and are used by the recovery center
(`/payroll/recovery`).

## The rule

A run can be retried when its failure cause is not a blocker **and** it has attempts left.
The default limit is 3 attempts. A missing or invalid limit (below 1) falls back to 3, and a
missing or negative attempt count is treated as 0.

## How the cause is classified

The first matching signal wins:

1. A cancellation reason other than `unknown`.
2. A reconciliation status of `failed`.
3. Reconciliation discrepancies.
4. A run status of `failed` (submission failed).
5. A run status of `cancelled` (cancelled manually).
6. Otherwise the cause is unknown.

## Causes

| Code | Retry | Next step shown to the operator |
| --- | --- | --- |
| `reconciliation_failed` | Allowed, review first | Review reconciliation |
| `discrepancies_found` | Allowed, confirm first | Review reconciliation |
| `submission_failed` | Allowed | Retry the run |
| `unknown` | Allowed | Retry the run |
| `treasury_insufficient` | Blocked | Fund treasury |
| `approval_rejected` | Blocked | Open payroll (request a new approval) |
| `compliance_hold` | Blocked | Open compliance |
| `expired_proof` | Blocked | Open payroll (generate a new proof) |
| `duplicate_batch` | Blocked | View history (retrying could pay twice) |
| `cancelled_manually` | Blocked | View history (create a new run) |
| `retry_exhausted` | Blocked | View history |

`retry_exhausted` is added on top of the classified cause once the limit is reached.

## Recovery center behaviour

- The list shows paused runs and runs whose reconciliation resolves to `failed`.
- A run with a settlement receipt, or a verified run with a transaction hash, can never be
  retried.
- A paused run offers **Resume**, which is not limited by the eligibility rule above. The
  settlement check still applies.
- An attempt is counted only when a retry request fails. The count is held in the page, so it
  starts again at 0 after a reload. Do not treat the limit as a server-side safeguard.

## Privacy

Diagnostic reports contain no salary, wallet or amount values.

## Tests

`__tests__/payout-retry-diagnostics.test.ts` covers classification, attempt limits and
blocked retries.
