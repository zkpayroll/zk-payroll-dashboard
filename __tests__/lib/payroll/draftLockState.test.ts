import { describe, expect, it } from "vitest";
import {
  evaluatePayrollDraftLockState,
  formatPayrollDraftLockDescription,
  isPayrollDraftLocked,
  resolvePayrollDraftLockState,
  validatePayrollDraftLockState,
} from "@/lib/payroll/draftLockState";

describe("payroll draft lock state", () => {
  const now = Date.parse("2026-12-18T18:00:00.000Z");

  it("returns an unlocked state when no lock is active", () => {
    expect(evaluatePayrollDraftLockState({}, now)).toEqual({
      status: "unlocked",
      isLocked: false,
      isExpired: false,
      isValid: true,
      lockedBy: null,
      lockedAt: null,
      lockExpiresAt: null,
      issues: [],
    });
  });

  it("accepts a complete active lock", () => {
    const state = validatePayrollDraftLockState(
      {
        isLocked: true,
        lockedBy: "operator-1",
        lockedAt: "2026-12-18T17:30:00.000Z",
        lockExpiresAt: "2026-12-18T18:30:00.000Z",
      },
      now,
    );

    expect(state.status).toBe("locked");
    expect(state.isLocked).toBe(true);
    expect(state.isValid).toBe(true);
    expect(state.issues).toEqual([]);
  });

  it("marks an expired lock and rejects its active state", () => {
    const state = evaluatePayrollDraftLockState(
      {
        isLocked: true,
        lockedBy: "operator-1",
        lockedAt: "2026-12-18T16:00:00.000Z",
        lockExpiresAt: "2026-12-18T18:00:00.000Z",
      },
      now,
    );

    expect(state.status).toBe("expired");
    expect(state.isLocked).toBe(false);
    expect(state.isExpired).toBe(true);
    expect(state.issues.map((issue) => issue.code)).toContain("LOCK_EXPIRED");
  });

  it("rejects missing and malformed lock metadata", () => {
    const missing = evaluatePayrollDraftLockState({ isLocked: true }, now);
    expect(missing.status).toBe("invalid");
    expect(missing.isValid).toBe(false);
    expect(missing.issues.map((issue) => issue.code)).toEqual([
      "MISSING_LOCK_OWNER",
      "MISSING_LOCK_TIME",
      "MISSING_LOCK_EXPIRY",
    ]);

    const malformed = evaluatePayrollDraftLockState(
      {
        isLocked: true,
        lockedBy: "operator-1",
        lockedAt: "not-a-date",
        lockExpiresAt: "also-not-a-date",
      },
      now,
    );
    expect(malformed.issues.map((issue) => issue.code)).toEqual([
      "INVALID_LOCK_TIME",
      "INVALID_LOCK_EXPIRY",
    ]);
  });

  it("does not expose sensitive lock owner values", () => {
    const state = evaluatePayrollDraftLockState(
      {
        isLocked: true,
        lockedBy: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
        lockedAt: "2026-12-18T17:30:00.000Z",
        lockExpiresAt: "2026-12-18T18:30:00.000Z",
      },
      now,
    );

    expect(state.lockedBy).toBe("another operator");
    expect(formatPayrollDraftLockDescription(
      {
        isLocked: true,
        lockedBy: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
        lockedAt: "2026-12-18T17:30:00.000Z",
        lockExpiresAt: "2026-12-18T18:30:00.000Z",
      },
      now,
    )).toBe("Locked by another operator");
  });

  it("handles exact expiry boundaries", () => {
    const lock = {
      isLocked: true,
      lockedBy: "operator-1",
      lockedAt: "2026-12-18T17:30:00.000Z",
      lockExpiresAt: "2026-12-18T18:00:00.000Z",
    };
    expect(isPayrollDraftLocked(lock, now)).toBe(false);
    expect(resolvePayrollDraftLockState(lock, now).status).toBe("expired");
    expect(resolvePayrollDraftLockState(lock, now - 1).status).toBe("locked");
  });

  it("ignores stale lock metadata when isLocked is false", () => {
    const state = evaluatePayrollDraftLockState(
      {
        isLocked: false,
        lockedBy: "operator-1",
        lockedAt: "2026-12-18T17:30:00.000Z",
        lockExpiresAt: "2026-12-18T18:30:00.000Z",
      },
      now,
    );

    expect(state.status).toBe("unlocked");
    expect(state.isLocked).toBe(false);
    expect(state.lockedBy).toBeNull();
    expect(formatPayrollDraftLockDescription({ isLocked: false }, now)).toBeNull();
  });

  it("formats invalid lock descriptions without exposing raw metadata", () => {
    expect(
      formatPayrollDraftLockDescription(
        {
          isLocked: true,
          lockedBy: "admin@zkpayroll.io",
          lockedAt: "invalid",
        },
        now,
      ),
    ).toBe("Draft lock needs attention");
  });
});
