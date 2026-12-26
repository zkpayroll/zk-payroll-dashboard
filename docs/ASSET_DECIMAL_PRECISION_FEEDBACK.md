# Asset Decimal Precision Feedback

Reference for how ZK Payroll handles Stellar 7-decimal precision, communicates rounding behavior to operators, and protects reconciliation and treasury validation from precision errors.

## Precision Model

Every Stellar asset (native XLM and issued assets such as USDC or EURC) settles with `STELLAR_ASSET_DECIMALS = 7` decimal places (`STELLAR_MIN_UNIT = 0.0000001`, 1 stroop).

- **`roundToStroop(amount)`** in `lib/payroll/multiAsset.ts` rounds each individual payment to the nearest 7-decimal stroop unit, returning `0` for non-finite inputs.
- **`formatAssetAmount(amount, assetCode)`** formats amounts with at least 2 and at most 7 decimal places, hiding trailing zeros beyond 2 decimals.
- **`computeRoundingSafeguard(amounts)`** sums independently rounded per-payment amounts and compares them to the naive sum, reporting `roundingDust` and whether `roundingDriftExceeded` exceeds `(amounts.length * STELLAR_MIN_UNIT) / 2 + STELLAR_MIN_UNIT`.

## Dashboard Feedback Surfaces

### 1. Multi-Asset Payroll Review

- **`RoundingInfoTooltip`** (`components/features/payroll/RoundingInfoTooltip.tsx`) renders an accessible info trigger next to each asset total in `components/features/payroll/MultiAssetPayrollReview.tsx`.
- Its content comes from `describeAssetRounding(assetCode, paymentCount)` and explains:
  - 7-decimal settlement rounding (`0.0000001 <ASSET>`).
  - 2-to-7 decimal display rules.
  - The maximum expected group drift (`paymentCount * 0.5 stroop`, or single-payment / zero-payment messaging).
  - Independent per-asset rounding without cross-asset conversion.
- **Safe-integer total warning**: When the aggregate payout total across groups exceeds `Number.MAX_SAFE_INTEGER`, `MultiAssetPayrollReview` displays a warning prompting operators to verify each asset total before submitting.

### 2. Multi-Asset Reconciliation

- `components/features/payroll/MultiAssetReconciliation.tsx` evaluates per-group `roundingDust` and `roundingDriftExceeded` from `buildReconciliation(run)`.
- When `Math.abs(group.roundingDust) > 1e-7`:
  - Within bound (`roundingDriftExceeded === false`): renders a neutral `Rounding dust` badge explaining that the difference comes from independent per-payment stroop rounding.
  - Exceeding bound (`roundingDriftExceeded === true`): renders a red `Rounding drift exceeded` badge warning operators to investigate before exporting the audit trail, and sets `canExportAudit = false` (hiding the CSV export button).

### 3. Treasury Balance & Reservation Precision Validation

- `lib/treasury/replenishmentReadiness.ts` parses decimal strings into integer 7-decimal base units (`AMOUNT_DECIMALS = 7`).
- Values with more than 7 decimal places are rejected with an actionable message stating that Stellar assets do not support more than 7 decimal places, without echoing the raw amount.
- `components/features/treasury/TreasuryView.tsx` enforces `inputMode="decimal"` and validates reservation inputs to prevent invalid decimal precision.

## Privacy Guarantees

- `describeAssetRounding` and `RoundingInfoTooltip` accept only `assetCode` and `paymentCount`; individual employee salaries, names, and wallet addresses are never read or rendered.
- `analyzeTreasuryReplenishmentReadiness` error messages describe only the failing field (`availableBalance`, `nextPayrollObligation`, or `reservePolicy`) and remediation steps without echoing financial figures.

## Related Tests

- `__tests__/lib/payroll/multiAsset.test.ts`
- `__tests__/multi-asset-rounding-tooltip.test.tsx`
- `__tests__/multi-asset-payroll.test.tsx`
- `__tests__/asset-decimal-precision-feedback.test.tsx`
