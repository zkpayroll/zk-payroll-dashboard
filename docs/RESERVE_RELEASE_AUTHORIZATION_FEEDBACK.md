# Reserve release authorization feedback

Treasury reserve releases move earmarked funds back to available balance. The
dashboard evaluates every release attempt through a single authorization
pipeline so operators see consistent, privacy-safe feedback for who may
release, whether the amount is safe, and what to do next.

## Who may release

Reserve releases are **admin-only**. `ROUTE_ROLE_RULES` restricts `/treasury`
to the `admin` role and treasury navigation is disabled for `operator`.
`canReleaseTreasuryReserve(role)` in
`lib/payroll/reserveReleaseAuthorizationFeedback.ts` encodes the same rule for
in-dashboard checks.

## Evaluation order

`validateReserveReleaseAuthorization(input)` checks, in order:

1. **Input shape** — a treasury `balance` snapshot and a numeric
   `releaseAmount` must be present, otherwise the decision is
   `invalid_input`.
2. **Role gate** — non-admin actors are denied with `denied_role` *before*
   amount validation runs, so unauthorized users never see validation detail.
3. **Amount validation** — `validateReserveRelease`
   (`lib/treasury/reserveReleaseValidation.ts`) checks the release against the
   reserved balance, locked obligation amount, asset match, and finiteness.
   Failures produce `denied_validation`.

A passing evaluation returns `authorized` with the underlying validation
result attached.

## Display feedback

`computeReserveReleaseAuthorizationSummary(input)` maps the validation result
to a display model (`status`, `displayLabel`, `tone`, `guidance`,
`authorized`) consumed by `ReserveReleaseAuthorizationPanel`
(`components/payroll/ReserveReleaseAuthorizationPanel.tsx`):

| Status | Tone | Meaning |
| --- | --- | --- |
| `authorized` | positive | Role and amount checks passed; release may proceed. |
| `role_denied` | critical | Actor lacks the admin role; contact an administrator. |
| `validation_blocked` | warning | Amount failed reserve validation; adjust and retry. |
| `invalid_input` | critical | Request is incomplete; supply balance and amount. |

The panel renders aggregate treasury data only.

## Privacy guarantees

- Feedback messages carry the actor role, asset label, and aggregate amounts.
- They never include employee names or IDs, salary values, wallet contents,
  or per-recipient detail. Obligation names are not echoed.
- Role denial short-circuits before validation so denied actors cannot probe
  reserve amounts through error messages.

## For contributors

- Keep `validateReserveReleaseAuthorization` and
  `computeReserveReleaseAuthorizationSummary` pure: no store access, no I/O.
- Reuse `validateReserveRelease` for amount rules; do not duplicate its
  thresholds.
- If treasury release permissions ever widen beyond admin, update
  `canReleaseTreasuryReserve`, `ROUTE_ROLE_RULES`, and this document together.
