import { describe, it, expect } from "vitest";
import { parseAuditHistoryPagination } from "@/src/payroll/auditHistoryPagination";
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from "@/src/payroll/paginationSafety";

function parse(query: string) {
  return parseAuditHistoryPagination(new URLSearchParams(query));
}

describe("parseAuditHistoryPagination (#1037, #1038)", () => {
  it("uses page 1 and the default page size when no parameters are given", () => {
    expect(parse("")).toEqual({ ok: true, page: 1, pageSize: DEFAULT_PAGE_SIZE });
  });

  it("accepts valid page and page size values", () => {
    expect(parse("page=3&pageSize=50")).toEqual({ ok: true, page: 3, pageSize: 50 });
  });

  it("accepts the page size boundaries 1 and MAX_PAGE_SIZE", () => {
    expect(parse("pageSize=1")).toMatchObject({ ok: true, pageSize: 1 });
    expect(parse(`pageSize=${MAX_PAGE_SIZE}`)).toMatchObject({ ok: true, pageSize: MAX_PAGE_SIZE });
  });

  it("rejects a page size one above the maximum", () => {
    const result = parse(`pageSize=${MAX_PAGE_SIZE + 1}`);
    expect(result).toEqual({
      ok: false,
      message: `pageSize must be at most ${MAX_PAGE_SIZE}.`,
    });
  });

  it.each(["0", "-1", "1.5", "1e3", "abc", "", " 2", "+2", "0x10"])(
    "rejects page=%j",
    (value) => {
      expect(parse(`page=${encodeURIComponent(value)}`)).toEqual({
        ok: false,
        message: "page must be a positive whole number.",
      });
    }
  );

  it.each(["0", "-5", "2.5", "NaN", "abc"])("rejects pageSize=%j", (value) => {
    expect(parse(`pageSize=${encodeURIComponent(value)}`)).toEqual({
      ok: false,
      message: "pageSize must be a positive whole number.",
    });
  });

  it("rejects an integer beyond the safe integer range", () => {
    const huge = "9999999999999999999999";
    expect(parse(`page=${huge}`).ok).toBe(false);
    expect(parse(`pageSize=${huge}`).ok).toBe(false);
  });

  it("does not echo the rejected value in its message", () => {
    const result = parse("page=secret-value");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).not.toContain("secret-value");
  });
});
