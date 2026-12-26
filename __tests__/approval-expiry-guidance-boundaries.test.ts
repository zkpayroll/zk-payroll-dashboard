/**
 * Boundary and validation coverage for approval expiry guidance (#1028, #1029, #1030).
 * Only timestamps and status strings are evaluated. No salary or proof data is involved.
 */
import { describe, expect, it } from "vitest";
import {
  APPROVAL_EXPIRING_WINDOW_MS,
  evaluateApprovalExpiry,
  formatApprovalCountdown,
} from "@/lib/date/approvalExpiry";

const NOW = Date.parse("2026-12-18T12:00:00.000Z");
const iso = (ms: number) => new Date(ms).toISOString();
const approvedAt = iso(NOW - 60 * 60 * 1000);

describe("evaluateApprovalExpiry: expiry boundaries", () => {
  it("is expired exactly at the expiry instant", () => {
    const result = evaluateApprovalExpiry(
      { approvedAt, expiresAt: iso(NOW) },
      NOW,
    );
    expect(result.state).toBe("expired");
    expect(result.blocksExecution).toBe(true);
    expect(result.remainingMs).toBe(0);
  });

  it("is expiring soon one millisecond before expiry", () => {
    const result = evaluateApprovalExpiry(
      { approvedAt, expiresAt: iso(NOW + 1) },
      NOW,
    );
    expect(result.state).toBe("expiring_soon");
    expect(result.blocksExecution).toBe(false);
    expect(result.remainingMs).toBe(1);
  });

  it("is expiring soon exactly at the 48-hour window edge", () => {
    const expiresAt = iso(NOW + APPROVAL_EXPIRING_WINDOW_MS);
    expect(evaluateApprovalExpiry({ approvedAt, expiresAt }, NOW).state).toBe(
      "expiring_soon",
    );
  });

  it("is active one millisecond beyond the 48-hour window", () => {
    const expiresAt = iso(NOW + APPROVAL_EXPIRING_WINDOW_MS + 1);
    expect(evaluateApprovalExpiry({ approvedAt, expiresAt }, NOW).state).toBe(
      "active",
    );
  });
});

describe("evaluateApprovalExpiry: guidance (#1028)", () => {
  it("states the time left when an approval is expiring soon", () => {
    const result = evaluateApprovalExpiry(
      { approvedAt, expiresAt: iso(NOW + 5 * 60 * 1000) },
      NOW,
    );
    expect(result.message).toBe(
      "Approval expires in 5m 0s. If execution may be delayed, renew approval first.",
    );
  });
});

describe("evaluateApprovalExpiry: invalid metadata (#1029)", () => {
  it("flags an unparseable approval timestamp", () => {
    const result = evaluateApprovalExpiry(
      { approvedAt: "not-a-date", expiresAt: iso(NOW + 1000) },
      NOW,
    );
    expect(result.state).toBe("invalid");
    expect(result.blocksExecution).toBe(true);
  });

  it("flags an approval timestamp in the future", () => {
    const result = evaluateApprovalExpiry(
      { approvedAt: iso(NOW + 1000), expiresAt: iso(NOW + 60_000) },
      NOW,
    );
    expect(result.state).toBe("invalid");
  });

  it("flags an expiry that is earlier than the approval", () => {
    const result = evaluateApprovalExpiry(
      { approvedAt, expiresAt: iso(NOW - 2 * 60 * 60 * 1000) },
      NOW,
    );
    expect(result.state).toBe("invalid");
  });

  it("flags an unparseable expiry", () => {
    const result = evaluateApprovalExpiry(
      { approvedAt, expiresAt: "soon" },
      NOW,
    );
    expect(result.state).toBe("invalid");
  });

  it("treats a revoked status as expired and blocking", () => {
    const result = evaluateApprovalExpiry(
      { approvedAt, approvalStatus: "REVOKED" },
      NOW,
    );
    expect(result.state).toBe("expired");
    expect(result.message).toMatch(/revoked/);
  });
});

describe("formatApprovalCountdown (#1029)", () => {
  it.each([
    [0, "0s"],
    [59_999, "59s"],
    [60_000, "1m 0s"],
    [3_599_999, "59m 59s"],
    [3_600_000, "1h 0m"],
  ])("formats %d ms as %s", (ms, expected) => {
    expect(formatApprovalCountdown(ms)).toBe(expected);
  });

  it("never renders NaN or negative time", () => {
    expect(formatApprovalCountdown(Number.NaN)).toBe("0s");
    expect(formatApprovalCountdown(Number.POSITIVE_INFINITY)).toBe("0s");
    expect(formatApprovalCountdown(-5_000)).toBe("0s");
  });
});
