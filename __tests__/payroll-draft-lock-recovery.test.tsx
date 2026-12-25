import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import PayrollDraftRecovery from "@/components/features/drafts/PayrollDraftRecovery";
import { usePayrollDraftsStore, type PayrollDraft } from "@/stores/payrollDrafts";

const NOW = Date.parse("2026-12-18T18:00:00.000Z");

function buildDraft(overrides: Partial<PayrollDraft> = {}): PayrollDraft {
  return {
    id: "draft_lock_1",
    name: "December Payroll - Core",
    employeeIds: ["emp_1", "emp_2"],
    totalAmount: 18000,
    payPeriod: "Dec 2026",
    currency: "USDC",
    status: "draft",
    createdAt: new Date(NOW - 3_600_000).toISOString(),
    updatedAt: new Date(NOW - 1_800_000).toISOString(),
    expiresAt: new Date(NOW + 48 * 3_600_000).toISOString(),
    lastSavedBy: "operator-1",
    ...overrides,
  };
}

describe("Payroll Draft Lock Recovery (#1134)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    usePayrollDraftsStore.getState().reset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("store lock lifecycle and recovery", () => {
    it("acquires a lock, blocks concurrent locks, and releases on owner unlock", () => {
      const store = usePayrollDraftsStore.getState();
      const draft = store.addDraft(
        {
          name: "Engineering Run",
          employeeIds: ["emp_1"],
          totalAmount: 5000,
          payPeriod: "Dec 2026",
          currency: "USDC",
        },
        { actor: "operator-1" },
      );

      const expiresAt = new Date(NOW + 15 * 60_000).toISOString();
      expect(
        usePayrollDraftsStore.getState().lockDraft(draft.id, {
          lockedBy: "operator-1",
          expiresAt,
          reason: "Editing batch",
        }),
      ).toBe(true);
      expect(usePayrollDraftsStore.getState().isDraftLocked(draft.id)).toBe(true);

      // Second operator cannot acquire an active lock
      expect(
        usePayrollDraftsStore.getState().lockDraft(draft.id, {
          lockedBy: "operator-2",
          expiresAt,
        }),
      ).toBe(false);

      // Non-owner cannot unlock
      expect(
        usePayrollDraftsStore.getState().unlockDraft(draft.id, {
          actor: "operator-2",
        }),
      ).toBe(false);
      expect(usePayrollDraftsStore.getState().isDraftLocked(draft.id)).toBe(true);

      // Owner can unlock and restore editability
      expect(
        usePayrollDraftsStore.getState().unlockDraft(draft.id, {
          actor: "operator-1",
        }),
      ).toBe(true);
      expect(usePayrollDraftsStore.getState().isDraftLocked(draft.id)).toBe(false);
    });

    it("rejects lock acquisition with blank owner, invalid expiry, or past expiry", () => {
      const draft = usePayrollDraftsStore.getState().addDraft({
        name: "Ops Run",
        employeeIds: ["emp_1"],
        totalAmount: 4000,
        payPeriod: "Dec 2026",
        currency: "USDC",
      });

      const store = usePayrollDraftsStore.getState();
      expect(
        store.lockDraft(draft.id, {
          lockedBy: "   ",
          expiresAt: new Date(NOW + 60_000).toISOString(),
        }),
      ).toBe(false);

      expect(
        store.lockDraft(draft.id, {
          lockedBy: "operator-1",
          expiresAt: "not-a-timestamp",
        }),
      ).toBe(false);

      expect(
        store.lockDraft(draft.id, {
          lockedBy: "operator-1",
          expiresAt: new Date(NOW).toISOString(),
        }),
      ).toBe(false);

      expect(usePayrollDraftsStore.getState().isDraftLocked(draft.id)).toBe(false);
    });

    it("blocks updates from other operators while locked and permits recovery once lock expires", () => {
      const draft = usePayrollDraftsStore.getState().addDraft({
        name: "Finance Run",
        employeeIds: ["emp_1"],
        totalAmount: 9000,
        payPeriod: "Dec 2026",
        currency: "USDC",
      });

      usePayrollDraftsStore.getState().lockDraft(draft.id, {
        lockedBy: "operator-1",
        expiresAt: new Date(NOW + 5 * 60_000).toISOString(),
      });

      // Other operator update is ignored while lock is active
      usePayrollDraftsStore.getState().updateDraft(
        draft.id,
        { name: "Unauthorized Rename" },
        { actor: "operator-2" },
      );
      expect(
        usePayrollDraftsStore.getState().drafts.find((d) => d.id === draft.id)?.name,
      ).toBe("Finance Run");

      // Lock owner can update while holding the lock
      usePayrollDraftsStore.getState().updateDraft(
        draft.id,
        { name: "Owner Updated Run" },
        { actor: "operator-1" },
      );
      expect(
        usePayrollDraftsStore.getState().drafts.find((d) => d.id === draft.id)?.name,
      ).toBe("Owner Updated Run");

      // Advance time past lock expiry so another operator can recover and re-lock
      vi.setSystemTime(NOW + 5 * 60_000 + 1);
      expect(usePayrollDraftsStore.getState().isDraftLocked(draft.id)).toBe(false);

      usePayrollDraftsStore.getState().updateDraft(
        draft.id,
        { name: "Recovered After Expiry" },
        { actor: "operator-2" },
      );
      expect(
        usePayrollDraftsStore.getState().drafts.find((d) => d.id === draft.id)?.name,
      ).toBe("Recovered After Expiry");

      expect(
        usePayrollDraftsStore.getState().lockDraft(draft.id, {
          lockedBy: "operator-2",
          expiresAt: new Date(NOW + 15 * 60_000).toISOString(),
        }),
      ).toBe(true);
    });

    it("clears stale expired lock fields when unlockDraft is called", () => {
      usePayrollDraftsStore.setState({
        drafts: [
          buildDraft({
            id: "draft_stale_lock",
            isLocked: true,
            lockedBy: "operator-1",
            lockedAt: new Date(NOW - 30 * 60_000).toISOString(),
            lockExpiresAt: new Date(NOW - 5 * 60_000).toISOString(),
          }),
        ],
      });

      expect(usePayrollDraftsStore.getState().unlockDraft("draft_stale_lock")).toBe(true);
      const updated = usePayrollDraftsStore.getState().drafts[0];
      expect(updated.isLocked).toBeUndefined();
      expect(updated.lockedBy).toBeUndefined();
      expect(updated.lockExpiresAt).toBeUndefined();
    });
  });

  describe("PayrollDraftRecovery component lock recovery behavior", () => {
    it("hides Recover button when draft has an active lock", () => {
      usePayrollDraftsStore.setState({
        drafts: [
          buildDraft({
            isLocked: true,
            lockedBy: "operator-1",
            lockedAt: new Date(NOW - 5 * 60_000).toISOString(),
            lockExpiresAt: new Date(NOW + 25 * 60_000).toISOString(),
          }),
        ],
      });

      render(<PayrollDraftRecovery />);

      expect(screen.getByTestId("draft-lock-state")).toHaveTextContent(
        "Locked by operator-1",
      );
      expect(screen.queryByRole("button", { name: /recover/i })).not.toBeInTheDocument();
    });

    it("masks sensitive lock owner identities in the recovery UI", () => {
      usePayrollDraftsStore.setState({
        drafts: [
          buildDraft({
            isLocked: true,
            lockedBy: "payroll-admin@company.example",
            lockedAt: new Date(NOW - 5 * 60_000).toISOString(),
            lockExpiresAt: new Date(NOW + 25 * 60_000).toISOString(),
          }),
        ],
      });

      render(<PayrollDraftRecovery />);

      const lockBanner = screen.getByTestId("draft-lock-state");
      expect(lockBanner).toHaveTextContent("Locked by another operator");
      expect(lockBanner).not.toHaveTextContent("payroll-admin@company.example");
    });

    it("shows expired lock notice and allows recovery when lock expires", () => {
      usePayrollDraftsStore.setState({
        drafts: [
          buildDraft({
            id: "draft_expired_lock",
            isLocked: true,
            lockedBy: "operator-1",
            lockedAt: new Date(NOW - 60 * 60_000).toISOString(),
            lockExpiresAt: new Date(NOW - 1_000).toISOString(),
          }),
        ],
      });

      render(<PayrollDraftRecovery />);

      expect(screen.getByTestId("draft-lock-state")).toHaveTextContent(
        "Draft lock expired",
      );

      const recoverBtn = screen.getByRole("button", { name: /recover/i });
      fireEvent.click(recoverBtn);

      expect(
        usePayrollDraftsStore.getState().drafts[0].status,
      ).toBe("recovering");

      act(() => {
        vi.advanceTimersByTime(2000);
      });

      expect(
        usePayrollDraftsStore.getState().drafts[0].status,
      ).toBe("recovered");
    });

    it("does not allow recovery when the draft itself is expired even if lock expired", () => {
      usePayrollDraftsStore.setState({
        drafts: [
          buildDraft({
            id: "draft_both_expired",
            expiresAt: new Date(NOW - 60_000).toISOString(),
            isLocked: true,
            lockedBy: "operator-1",
            lockedAt: new Date(NOW - 120_000).toISOString(),
            lockExpiresAt: new Date(NOW - 30_000).toISOString(),
          }),
        ],
      });

      render(<PayrollDraftRecovery />);

      expect(screen.queryByRole("button", { name: /recover/i })).not.toBeInTheDocument();
    });

    it("allows recovery after unlocking a previously locked draft", () => {
      usePayrollDraftsStore.setState({
        drafts: [
          buildDraft({
            id: "draft_unlock_recover",
            isLocked: true,
            lockedBy: "operator-1",
            lockedAt: new Date(NOW - 5 * 60_000).toISOString(),
            lockExpiresAt: new Date(NOW + 30 * 60_000).toISOString(),
          }),
        ],
      });

      const { rerender } = render(<PayrollDraftRecovery />);
      expect(screen.queryByRole("button", { name: /recover/i })).not.toBeInTheDocument();

      act(() => {
        usePayrollDraftsStore
          .getState()
          .unlockDraft("draft_unlock_recover", { actor: "operator-1" });
      });

      rerender(<PayrollDraftRecovery />);

      expect(screen.queryByTestId("draft-lock-state")).not.toBeInTheDocument();
      const recoverBtn = screen.getByRole("button", { name: /recover/i });
      fireEvent.click(recoverBtn);
      expect(usePayrollDraftsStore.getState().drafts[0].status).toBe("recovering");
    });
  });
});
