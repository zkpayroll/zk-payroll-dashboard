# Recipient Payment Preference Status

Shows reviewers, for each recipient in a payroll run, whether their payment preference lets them be paid as configured. Display only: it does not change preferences or block execution by itself.

Issues: #1077 (warnings), #1135 (status validation), #1136 (status display)

## Where it lives

| Concern | Location |
| --- | --- |
| Validation, evaluated status, warnings, summary, demo data | `lib/payroll/recipientPaymentPreferenceWarnings.ts` |
| Panel | `components/payroll/RecipientPaymentPreferenceStatusPanel.tsx` |
| Mounted on | `app/payroll/review/page.tsx` (demo preferences, company default `USDC`) |
| Tests | `__tests__/lib/payroll/recipientPaymentPreferenceWarnings.test.ts`, `__tests__/components/payroll/RecipientPaymentPreferenceStatusPanel.test.tsx` |

## Statuses

`validateRecipientPaymentPreference` returns an evaluated `status`, `isValid` (false when any warning is an error) and the warnings. The first matching row wins.

| Status | Badge | When | Blocks payment |
| --- | --- | --- | --- |
| `invalid` | Invalid | Missing id, unrecognized `status`, a structural error (blank or missing preferred asset on an active preference, unsupported preferred asset, invalid or future `verifiedAt`, unknown settlement schedule), or `status: "active"` that contradicts `isActive`/`isVerified` | Yes |
| `suspended`, `revoked` | Suspended, Revoked | Explicit status | Yes |
| `inactive` | Inactive | `status: "inactive"` or `isActive: false` | Yes |
| `pending_verification` | Pending verification | `status: "pending_verification"` or `isVerified: false` | No, shown as a warning |
| `active` | Active | None of the above | No |

Informational warnings (`MISSING_FALLBACK`, `NON_STANDARD_SCHEDULE`, `ASSET_MISMATCH`) and the `DUPLICATE_FALLBACK_ASSET` warning do not change the status.

### Supported assets (#1136)

A preferred asset that is not in `SUPPORTED_PAYROLL_ASSETS` (`lib/assets/supportedAssets.ts`) cannot be disbursed. It adds an `UNSUPPORTED_PREFERRED_ASSET` error and the status becomes `invalid`. Codes are compared after trimming and upper-casing. The message lists the supported assets and does not repeat the code that was entered.

## Summary

`summarizeRecipientPaymentPreferenceStatuses` counts recipients by status and into `validCount`, `warningCount` (valid, with at least one warning-level finding) and `blockedCount` (not valid), and builds the summary line.

## Panel

`RecipientPaymentPreferenceStatusPanel` takes either pre-computed `validations`, or raw `preferences` plus an optional `companyDefaultAsset`.

| Situation | Panel |
| --- | --- |
| `preferences={null}` (could not be loaded) | `role="alert"`, "Recipient payment preferences could not be loaded. Reload the page before approving this payroll run." No ready count. |
| `preferences` omitted or empty | "No recipient payment preferences to validate." |
| Any blocked recipient | `role="alert"` with the blocked count |
| Only warnings | `role="status"` with the warning count |
| All valid | `role="status"`, "All N recipient payment preferences are valid." |

Only recipients with findings are listed, blocked ones first. Each shows a status badge with a text label and every finding with its next step. The heading id comes from `useId`, so several panels on one page stay distinct.

## Privacy

- Messages use `privacySafeRecipientLabel`: labels containing `@`, `$`, long digit runs or over 64 characters, and ids that look like Stellar addresses or long tokens, are shown as "Recipient". Pass opaque labels (the review page uses employee ids) rather than names.
- Asset codes are repeated only when they look like plain codes; anything else is shown as "configured asset". An unsupported preferred asset is never repeated.
- No amounts, balances or wallet addresses are read or rendered.
