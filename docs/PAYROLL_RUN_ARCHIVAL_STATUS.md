# Payroll run archival status

Archived payroll runs are segregated from active operational payroll so
historical records stay findable, tamper-evident, and audit-ready. This document
describes the archival lifecycle statuses the dashboard understands, the rules
that govern archiving, and the privacy guarantees that apply.

## Lifecycle statuses

A payroll run record carries a lifecycle `status` plus archival flags
(`isArchived`, `archivedAt`, `isDisputed`) and settlement finality fields
(`settlementStatus`, `settlementPending`).

| Status | Meaning |
| --- | --- |
| `active` / `draft` | Still in flight; not eligible for archival. |
| `finalized` | Execution complete; eligible for archival once settlement is no longer pending. |
| `verified` | Settlement verified; eligible for archival. |
| `completed` | Run fully completed; eligible for archival. |
| `archived` | Stored in the archive center; read-only. |
| `disputed` | Open compliance dispute; must never be treated as safely archived. |

Settlement finality is classified by `classifyRecordSettlementState` in
`src/audit/recordRetention.ts`. Settlement states `settled`, `finalized`,
`verified`, and `completed` are final; `pending`, `in_progress`,
`submitting`, `executing`, `awaiting_confirmation`, `unconfirmed`, and
`paused` are pending; anything else is `unverified`.

## Display status (`lib/payroll/payrollRunArchivalStatus.ts`)

`evaluatePayrollRunArchivalStatus(run)` resolves a record into a single display
status for badge rendering. Precedence, most severe first:

1. `disputed` — open dispute, regardless of archival or settlement flags.
2. `settlement_pending` — settlement still in flight.
3. `archived` — the run is archived (by flag or status).
4. Lifecycle status (`finalized`, `verified`, `completed`, `active`), or
   `unknown` when the record is missing or unrecognized.

`PayrollRunArchivalStatusBadge`
(`components/payroll/PayrollRunArchivalStatusBadge.tsx`) renders the resolved
status as a colored badge with an optional privacy-safe description. It accepts
either a raw run record or a pre-evaluated view.

## Archival validation (`lib/payroll/payrollRunArchivalValidation.ts`)

`validatePayrollRunArchival(run)` decides whether a run may be archived and
returns `{ allowed, riskLevel, blockerCode, message, details }`. Archival is
blocked with these codes:

| Blocker code | Condition |
| --- | --- |
| `RUN_NOT_FOUND` | Record is missing or malformed. |
| `DISPUTED_RUN` | `isDisputed` or status `disputed`. |
| `SETTLEMENT_PENDING` | Settlement still pending (flag or pending status). |
| `ALREADY_ARCHIVED` | Run is already archived; archival is not idempotent. |
| `NOT_FINALIZED` | Status is missing or not `finalized`/`verified`/`completed`/`archived`. |

Precedence matches the display evaluator: dispute, then settlement pending,
then already-archived, then final-status check.

## Privacy guarantees

- Status, validation, and badge copy never include payroll amounts, employee
  names or identifiers, wallet contents, or transaction details.
- Messages name only lifecycle state, blocker reasons, and timestamps.
- `archivedBy` holds a public key; it is metadata, not private data, but UIs
  should prefer run IDs and periods over raw keys when space is tight.

## For contributors

- Keep the evaluator and validator pure: no store access, no I/O, no
  `console` or telemetry calls.
- Reuse `classifyRecordSettlementState` for settlement finality; do not
  re-implement pending-state lists.
- When adding new lifecycle statuses, update `ARCHIVABLE_STATUSES`,
  `LIFECYCLE_STATUS_MAP`, and this table together.
