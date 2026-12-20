# Recipient Payment Preference Status

Reference for validating recipient payment preference status and surfacing privacy-safe configuration warnings before payroll execution.

## Overview

`lib/payroll/recipientPaymentPreferenceWarnings.ts` evaluates `RecipientPaymentPreference` records against optional company asset defaults and returns structured `RecipientPaymentPreferenceValidation` results with contextual `PaymentPreferenceWarning` entries and remediation guidance.

## Input Shape

`RecipientPaymentPreference` accepts:

- `id` (required): Recipient identifier.
- `label` (optional): Human-readable recipient label.
- `preferredAsset` (optional): Primary disbursement asset code.
- `isVerified` (optional): Whether the payment preference has been verified.
- `isActive` (optional): Whether the payment preference is currently enabled.
- `fallbackAsset` (optional): Backup asset used when primary settlement fails.
- `settlementSchedule` (optional): `"standard" | "accelerated" | "deferred" | "custom"`.
- `verifiedAt` (optional): ISO timestamp of the last verification.

## Status & Warning Rules

| Code | Level | Condition | Effect on `isValid` |
| --- | --- | --- | --- |
| `INACTIVE_PREFERENCE` | `error` | `preferredAsset` is set and `isActive === false` | Blocks (`isValid: false`) |
| `UNVERIFIED_PREFERENCE` | `warning` | `preferredAsset` is set and `isVerified === false` | Passes (`isValid: true`) |
| `MISSING_FALLBACK` | `info` | `preferredAsset` is set and `fallbackAsset` is omitted | Passes (`isValid: true`) |
| `NON_STANDARD_SCHEDULE` | `info` | `settlementSchedule` is present and not `"standard"` | Passes (`isValid: true`) |
| `ASSET_MISMATCH` | `info` | `companyDefaultAsset` and `preferredAsset` are both set and differ | Passes (`isValid: true`) |

Validation passes (`isValid === true`) when no warning has `level: "error"`. If `preferredAsset` is omitted, verification, activity, fallback, and asset-mismatch checks do not trigger.

## Helper API

- `validateRecipientPaymentPreference(preference, companyDefaultAsset?)`: Evaluates a single recipient preference and returns `{ recipientId, isValid, warnings, validatedAt }`.
- `validateRecipientPaymentPreferences(preferences, companyDefaultAsset?)`: Batch-validates an array of recipient preferences.
- `filterPreferencesWithWarnings(validations)`: Returns only validation entries that contain one or more warnings.
- `getCriticalPreferenceWarnings(validations)`: Returns only validation entries containing at least one `error`-level warning.

## Privacy Guarantees

Warning messages never include salary amounts, balances, or raw Stellar/account identifiers:

- `label` is rejected if it contains `@`, `$`, 4+ consecutive digits, or exceeds 64 characters.
- `id` is rejected as a display label if it exceeds 64 characters, matches a 40+ character uppercase Stellar-style key, or matches a 24+ character token/hash.
- When neither `label` nor `id` is safe to display, messages fall back to `"Recipient"`.

## Related Tests

- `__tests__/lib/payroll/recipientPaymentPreferenceWarnings.test.ts`
