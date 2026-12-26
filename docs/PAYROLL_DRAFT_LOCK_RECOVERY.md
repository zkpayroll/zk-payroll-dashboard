# Payroll Draft Lock Recovery

Reference for payroll draft locking, lock expiration recovery, and privacy-safe lock metadata in the dashboard.

## Overview

Payroll draft locking prevents concurrent edits or premature recovery of a draft while another operator holds an active lock.

- **`lib/payroll/draftLockState.ts`**: Pure validation and status evaluation for draft lock metadata.
- **`stores/payrollDrafts.ts`**: Persistent Zustand store managing lock acquisition (`lockDraft`), release (`unlockDraft`), lock checks (`isDraftLocked`), and owner-gated updates (`updateDraft`).
- **`components/features/drafts/PayrollDraftRecovery.tsx`**: Recovery UI that displays lock state and gates the `Recover` action.

## Lock States

`evaluatePayrollDraftLockState(lock, now?)` returns a `PayrollDraftLockState` with one of four statuses:

| Status | `isLocked` | `isExpired` | `isValid` | Meaning |
| --- | --- | --- | --- | --- |
| `unlocked` | `false` | `false` | `true` | No lock is active (`isLocked` is falsy). |
| `locked` | `true` | `false` | `true` | Lock owner, lock timestamp, and future expiry are valid. |
| `expired` | `false` | `true` | `false` | Lock timestamp and expiry are valid, and `lockExpiresAt <= now`. |
| `invalid` | `false` | `false` | `false` | Active lock is missing or has malformed owner/timestamp/expiry metadata. |

### Issue Codes

- `MISSING_LOCK_OWNER`
- `MISSING_LOCK_TIME`
- `INVALID_LOCK_TIME`
- `MISSING_LOCK_EXPIRY`
- `INVALID_LOCK_EXPIRY`
- `LOCK_EXPIRED`

### Helper API

- `evaluatePayrollDraftLockState(lock, now?)`: Canonical evaluator returning `{ status, isLocked, isExpired, isValid, lockedBy, lockedAt, lockExpiresAt, issues }`.
- `validatePayrollDraftLockState(lock, now?)`: Alias for `evaluatePayrollDraftLockState`.
- `resolvePayrollDraftLockState(lock, now?)`: Alias for `evaluatePayrollDraftLockState`.
- `isPayrollDraftLocked(lock, now?)`: Returns `true` only when the lock is valid and active.
- `formatPayrollDraftLockDescription(lock, now?)`: Returns a concise operator-facing string (`Locked by <identity>`, `Draft lock expired`, `Draft lock needs attention`, or `null`).

## Store Behavior & Recovery

- **`lockDraft(id, { lockedBy, expiresAt, reason? })`**: Rejects blank owners, invalid expiry timestamps, past/current expiry timestamps, and drafts that already hold an active lock.
- **`unlockDraft(id, { actor? })`**: Clears lock metadata (`isLocked`, `lockedBy`, `lockedAt`, `lockExpiresAt`, `lockReason`). Rejects non-owner unlocks when `actor` does not match `lockedBy`. Also clears stale expired or invalid lock metadata.
- **`updateDraft(id, updates, { actor? })`**: Ignores updates when another operator holds an active valid lock (system actor bypasses the lock).
- **`isDraftLocked(id)`**: Evaluates lock state against the current timestamp; expired locks automatically unlock recovery.

## Privacy Guarantees

Lock metadata is operational identity only and never includes employee, salary, proof, or payroll payload data. `privacySafeIdentity` replaces any owner value that is longer than 64 characters or contains `@`, `$`, or 4+ consecutive digits with `"another operator"`.

## Related Tests

- `__tests__/lib/payroll/draftLockState.test.ts`
- `__tests__/payroll-draft-recovery.test.tsx`
