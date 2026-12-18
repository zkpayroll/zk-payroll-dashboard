import { describe, expect, it } from "vitest";
import { isPeriodValid, parsePeriod } from "@/lib/date/periodLabel";

describe("payroll period validation boundaries", () => {
  it("rejects missing and empty period input", () => {
    expect(isPeriodValid(null)).toBe(false);
    expect(isPeriodValid(undefined)).toBe(false);
    expect(isPeriodValid("")).toBe(false);
    expect(parsePeriod("").error).toMatch(/Missing or empty/);
  });

  it("rejects an invalid Date object", () => {
    expect(isPeriodValid(new Date("not-a-date"))).toBe(false);
  });

  it("uses UTC for the last instant of a month", () => {
    const parsed = parsePeriod(new Date("2026-12-31T23:59:59.999Z"));
    expect(parsed.isValid).toBe(true);
    expect(parsed.periodId).toBe("2026-12");
    expect(parsed.year).toBe(2026);
    expect(parsed.month).toBe(12);
  });

  it("rolls over to January of the next year at the first instant", () => {
    const parsed = parsePeriod(new Date("2027-01-01T00:00:00.000Z"));
    expect(parsed.periodId).toBe("2027-01");
    expect(parsed.year).toBe(2027);
    expect(parsed.month).toBe(1);
  });
});
