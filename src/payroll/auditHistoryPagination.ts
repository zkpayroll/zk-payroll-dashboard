import { DEFAULT_PAGE, DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from "./paginationSafety";

export type AuditHistoryPagination =
  | { ok: true; page: number; pageSize: number }
  | { ok: false; message: string };

/** Only plain positive decimal integers. Rejects signs, decimals, exponents and blanks. */
const POSITIVE_INTEGER = /^[1-9]\d*$/;

/**
 * Validates the `page` and `pageSize` query parameters for audit history.
 *
 * Absent parameters take their defaults. A present parameter must be a positive
 * whole number within range. Out-of-range values are rejected rather than
 * clamped, so a client cannot silently receive a different page than it asked for.
 * Messages name the parameter and the rule, never the values' contents.
 */
export function parseAuditHistoryPagination(params: {
  get(name: string): string | null;
}): AuditHistoryPagination {
  const rawPage = params.get("page");
  const rawPageSize = params.get("pageSize");

  let page: number = DEFAULT_PAGE;
  if (rawPage !== null) {
    if (!POSITIVE_INTEGER.test(rawPage) || !Number.isSafeInteger(Number(rawPage))) {
      return { ok: false, message: "page must be a positive whole number." };
    }
    page = Number(rawPage);
  }

  let pageSize: number = DEFAULT_PAGE_SIZE;
  if (rawPageSize !== null) {
    if (!POSITIVE_INTEGER.test(rawPageSize) || !Number.isSafeInteger(Number(rawPageSize))) {
      return { ok: false, message: "pageSize must be a positive whole number." };
    }
    pageSize = Number(rawPageSize);
    if (pageSize > MAX_PAGE_SIZE) {
      return { ok: false, message: `pageSize must be at most ${MAX_PAGE_SIZE}.` };
    }
  }

  return { ok: true, page, pageSize };
}
