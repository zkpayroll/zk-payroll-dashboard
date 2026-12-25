# Asset Decimal Precision Feedback

Checks payroll amounts against the number of decimal places their asset can settle, before anything is submitted. Every Stellar asset, native XLM and issued assets alike, settles with 7 decimal places (1 stroop = 0.0000001), and the network stores amounts as a signed 64-bit count of stroops. An amount with more decimals than that cannot be paid as entered.

Issues: #667 and #544 (rounding feedback), #1143 (validation), #1144 (display)

## Where it lives

| Concern | Location |
| --- | --- |
| Validation, rounding feedback, asset decimals resolution, maximum amount | `lib/assets/assetDecimalPrecisionValidation.ts` |
| Stellar decimals constant (shared with rounding tooltips) | `lib/payroll/multiAsset.ts` (`STELLAR_ASSET_DECIMALS`) |
| Inline feedback component | `components/payroll/AssetDecimalPrecisionFeedback.tsx` |
| Wired into | `app/payroll/create/page.tsx` (post-submission adjustment limit) |
| Tests | `__tests__/asset-decimal-precision-validation.test.ts`, `__tests__/components/payroll/AssetDecimalPrecisionFeedback.test.tsx` |

## API

The module has two entry points that share one exact decimal parser (`numberToPlainDecimal`):

| Function | Use |
| --- | --- |
| `validateAssetAmountPrecision(amount, assetCode)` | Describe how a computed numeric amount will be rounded to 7 decimals, with the rounding impact. |
| `validateAssetBatchPrecision(amounts, assetCode)` | The same for a batch, with the total rounding dust and whether drift exceeds half a stroop per payment. |
| `validateAssetDecimalPrecision(amount, decimals, options)` | Check an amount against decimals taken from asset metadata. |
| `validateStellarAmountPrecision(amount, assetCode, options)` | Check an amount for a Stellar asset known only by its code (7 decimals for any valid code). |
| `resolveAssetDecimals(raw)` | Read untrusted decimals metadata. Returns `{ available: false, reason }` instead of guessing. |
| `getStellarAssetDecimals(assetCode)` | `7` for a valid Stellar asset code, `null` otherwise. |
| `formatMaxAssetAmount(decimals)` | Largest amount the network can hold at that precision, e.g. `922337203685.4775807`. |

The rest of this page covers `validateAssetDecimalPrecision` and `validateStellarAmountPrecision`, which check an amount an operator typed.

`options.allowZero` accepts exactly zero. It is off by default because payroll payments must be positive. Limits such as the post-submission adjustment cap turn it on.

## Statuses

Checks run in this order and the first failure is returned.

| Status | When | Severity | Blocks submission |
| --- | --- | --- | --- |
| `empty` | Nothing entered | info | No. The caller decides whether a value is required. |
| `invalid_format` | Not a plain decimal: commas, currency symbols, spaces, exponents, a leading `+`, several dots, `.5` or `5.` | error | Yes |
| `negative` | A well-formed amount below zero | error | Yes |
| `zero` | Exactly zero (including `-0` and `0.000`) without `allowZero` | error | Yes |
| `precision_unavailable` | The asset's decimals are missing, not an integer, or outside 0–7 | warning | Yes. An amount that can't be checked is never reported as valid. |
| `too_many_decimals` | More significant decimal places than the asset supports | error | Yes |
| `exceeds_maximum` | Larger than 2^63 − 1 base units at the asset's precision | error | Yes |
| `valid` | None of the above | success | No |

Trailing zeros after the decimal point are not significant: `1.50000000` passes for a 7-decimal asset. `too_many_decimals` results also report `fractionDigits` and `excessDigits` so the UI can say how many digits to remove.

## Exact arithmetic

Amounts are parsed as strings and converted to `bigint` base units. Floats are never used for the check, so `0.1 + 0.2` (which is `0.30000000000000004` as a JavaScript number) is reported as having too many decimals, and the 19-digit maximum is compared exactly. Numbers passed in are expanded exactly from their shortest representation by `numberToPlainDecimal`, so `1e-7` is checked as `0.0000001` and `1e21` as a 22-digit whole number; nothing is re-rounded. Typed strings in exponent form (`1e5`) are still rejected as invalid format. `validateAssetAmountPrecision` counts decimals with the same helper, so an amount such as `0.00000001` (printed by JavaScript as `1e-8`) is correctly reported as having 8 decimals.

## Privacy

- Messages never contain the amount. They mention only the asset code, the supported number of decimals, and how many decimal places the amount has.
- Asset codes are echoed only when they are plain codes (1–12 letters or digits). Anything else, such as an issuer address or an email pasted into the field, is replaced with "this asset".
- `baseUnits` is returned for valid amounts so callers can submit the exact value. It is not part of any message.

## Displaying feedback

`AssetDecimalPrecisionFeedback` renders a result next to an amount field. It shows an icon and a text label ("Precision OK", "Too many decimal places", "Precision unavailable", ...) followed by the message, so status never depends on colour alone.

```tsx
const precision = useMemo(
  () => validateStellarAmountPrecision(amount, assetCode),
  [amount, assetCode],
);
const inputProps = getAssetDecimalPrecisionInputProps(precision, "amount-precision");

<input id="amount" value={amount} {...inputProps} />
<AssetDecimalPrecisionFeedback id="amount-precision" result={precision} />
```

Accessibility:

- The feedback element is always in the DOM as a polite live region (`role="status"`, `aria-live="polite"`, `aria-atomic="true"`), so changes are announced while the operator types. It stays empty while the amount is empty, unless `hideWhenEmpty={false}`.
- `getAssetDecimalPrecisionInputProps` points the input's `aria-describedby` at the feedback and sets `aria-invalid` only for error severities. Unavailable precision is a warning about the asset, not about what was typed, so it does not mark the field invalid.

### Create payroll batch

On `/payroll/create`, the post-submission adjustment limit shows this feedback with `allowZero` on (an empty or zero limit means no adjustments). Before a valid asset symbol is entered, the feedback reports that precision is unavailable. On submit, a limit that is blocked by the precision check (too many decimals, above the maximum, or an exponent such as `1e5`) stops the submission with the same message, and the retry policy log records `invalid_adjustment_limit`.
