# Recipient Payment Preference Status

Shows reviewers, for each recipient in a payroll run, whether their payment preference lets them be paid as configured. Display only: it does not change preferences or block execution by itself.

Issues: #1077 (warnings), #1136 (status display)

## Where it lives

| Concern | Location |
| --- | --- |
| Per-preference warnings (fallback, schedule, asset mismatch, ...) | `lib/payroll/recipientPaymentPreferenceWarnings.ts` |
| Status derivation, list summary, demo data | `lib/payroll/recipientPaymentPreferenceStatus.ts` |
| Badge and panel | `components/payroll/RecipientPaymentPreferenceStatus.tsx` |
| Mounted on | `app/payroll/review/page.tsx` (demo preferences, company default `USDC`) |
| Tests | `__tests__/lib/payroll/recipientPaymentPreferenceStatus.test.ts`, `__tests__/components/payroll/RecipientPaymentPreferenceStatus.test.tsx` |

## Statuses

The first matching row wins.

| Status | Badge | When | Tone | Blocks payment |
| --- | --- | --- | --- | --- |
| `unavailable` | Unavailable | The record is not an object, has no id, or a field has the wrong type or an unknown settlement schedule | neutral | Yes |
| `missing` | Not set | No preferred asset | warning with a company default asset, error without one | Only when there is no company default |
| `inactive` | Inactive | `isActive` is `false` | error | Yes |
| `unsupported_asset` | Unsupported asset | Preferred asset is not in `SUPPORTED_PAYROLL_ASSETS` | error | Yes |
| `unverified` | Unverified | `isVerified` is not `true` (false or not recorded) | warning | No |
| `configured` | Configured | Active, verified, supported asset | success | No |

`isVerified` has to be `true` to count: the dashboard does not claim a verification it has no record of. `isActive` counts as active unless it is `false`, matching the warnings module.

Informational warnings from `validateRecipientPaymentPreference` (`MISSING_FALLBACK`, `NON_STANDARD_SCHEDULE`, `ASSET_MISMATCH`) do not change the status. They are kept as `notes` codes and shown as small static labels under the recipient.

## Panel

`RecipientPaymentPreferenceStatusPanel` takes the raw `preferences` and an optional `companyDefaultAsset`.

| Situation | Summary line | Role |
| --- | --- | --- |
| Preferences not loaded (`null`, `undefined` or not an array) | "Payment preferences could not be loaded. Reload the page before approving this payroll run." | `alert` |
| Empty list | "No recipients to check." | `status` |
| Any blocking recipient | "N of M recipients need attention before they can be paid." | `alert` |
| Only warnings | "All M recipients can be paid; N have warnings." | `status` |
| All configured | "All M recipients have a configured payment preference." | `status` |

Blocking recipients are listed first. Each row shows the recipient label, the status message, a next step when there is one, notes, and a badge with an icon and text so status never depends on colour alone.

## Privacy

- Status messages and next steps are static copy. They never include the recipient label, id, wallet address, amount, or the preferred asset that was entered; an unsupported asset is described by listing the supported ones.
- The row label uses `privacySafeRecipientLabel` from the warnings module: labels containing `@`, `$`, long digit runs or over 64 characters, and ids that look like Stellar addresses or long tokens, are shown as "Recipient". Pass opaque labels (the review page uses employee ids) rather than names.
- Malformed records are shown as "Recipient" with the unavailable status; none of their fields are rendered.
