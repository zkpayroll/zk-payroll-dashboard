import { describe, expect, it } from "vitest";
import {
  RETENTION_PERIOD_MAX_DAYS,
  RETENTION_PERIOD_MIN_DAYS,
  validateRetentionPeriodDays,
} from "@/lib/payroll/retentionPeriodValidation";

describe("validateRetentionPeriodDays", () => {
  it("accepts whole-day values across the allowed range, including both bounds", () => {
    for (const days of [RETENTION_PERIOD_MIN_DAYS, 365, RETENTION_PERIOD_MAX_DAYS]) {
      expect(validateRetentionPeriodDays(days)).toEqual({ valid: true });
    }
  });

  it("rejects values below the minimum and above the maximum at the boundary", () => {
    expect(validateRetentionPeriodDays(RETENTION_PERIOD_MIN_DAYS - 1).valid).toBe(false);
    expect(validateRetentionPeriodDays(RETENTION_PERIOD_MAX_DAYS + 1).valid).toBe(false);
  });

  it("explains the minimum and maximum with the limit in the message", () => {
    const low = validateRetentionPeriodDays(0);
    const high = validateRetentionPeriodDays(9999);
    expect(low).toEqual({ valid: false, reason: expect.stringContaining(`${RETENTION_PERIOD_MIN_DAYS} days`) });
    expect(high).toEqual({ valid: false, reason: expect.stringContaining(`${RETENTION_PERIOD_MAX_DAYS} days`) });
  });

  it("rejects non-numeric, missing, and non-finite values", () => {
    for (const value of ["365", null, undefined, NaN, Infinity, {}]) {
      expect(validateRetentionPeriodDays(value).valid).toBe(false);
    }
  });

  it("rejects decimal days with a whole-number hint", () => {
    const result = validateRetentionPeriodDays(365.5);
    expect(result).toEqual({ valid: false, reason: expect.stringContaining("whole number") });
  });

  it("never echoes the entered value in its message", () => {
    const entered = 9999;
    const result = validateRetentionPeriodDays(entered);
    expect(result.valid).toBe(false);
    if (!result.valid) expect(result.reason).not.toContain(String(entered));
  });
});
