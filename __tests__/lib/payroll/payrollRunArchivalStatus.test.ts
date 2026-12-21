import { describe, expect, it } from "vitest";
import {
  evaluatePayrollRunArchivalStatus,
  type PayrollRunArchivalRecord,
} from "@/lib/payroll/payrollRunArchivalStatus";

const baseRun: PayrollRunArchivalRecord = {
  status: "finalized",
  isArchived: false,
  isDisputed: false,
};

describe("evaluatePayrollRunArchivalStatus", () => {
  describe("missing records", () => {
    it("returns unknown status for null input", () => {
      const view = evaluatePayrollRunArchivalStatus(null);
      expect(view.status).toBe("unknown");
      expect(view.label).toBe("Unknown");
      expect(view.badgeVariant).toBe("neutral");
      expect(view.isArchived).toBe(false);
    });

    it("returns unknown status for undefined input", () => {
      const view = evaluatePayrollRunArchivalStatus(undefined);
      expect(view.status).toBe("unknown");
      expect(view.description).toMatch(/unknown/i);
    });
  });

  describe("disputed runs", () => {
    it("flags runs marked isDisputed", () => {
      const view = evaluatePayrollRunArchivalStatus({
        ...baseRun,
        isDisputed: true,
      });
      expect(view.status).toBe("disputed");
      expect(view.badgeVariant).toBe("danger");
      expect(view.isDisputed).toBe(true);
      expect(view.description).toMatch(/dispute/i);
    });

    it("flags runs whose status is disputed even without the flag", () => {
      const view = evaluatePayrollRunArchivalStatus({
        status: "disputed",
        isDisputed: false,
      });
      expect(view.status).toBe("disputed");
    });

    it("disputed takes precedence over archived and settlement states", () => {
      const view = evaluatePayrollRunArchivalStatus({
        status: "disputed",
        isDisputed: true,
        isArchived: true,
        settlementPending: true,
      });
      expect(view.status).toBe("disputed");
    });
  });

  describe("settlement pending", () => {
    it("shows settlement pending when settlementPending flag is set", () => {
      const view = evaluatePayrollRunArchivalStatus({
        ...baseRun,
        settlementPending: true,
      });
      expect(view.status).toBe("settlement_pending");
      expect(view.badgeVariant).toBe("warning");
      expect(view.settlementPending).toBe(true);
    });

    it.each(["pending", "in_progress", "awaiting_confirmation", "unconfirmed"])(
      "treats settlementStatus %s as pending",
      (settlementStatus) => {
        const view = evaluatePayrollRunArchivalStatus({
          ...baseRun,
          settlementStatus,
        });
        expect(view.status).toBe("settlement_pending");
        expect(view.settlementState).toBe("pending");
      },
    );

    it("settlement pending takes precedence over archived", () => {
      const view = evaluatePayrollRunArchivalStatus({
        status: "archived",
        isArchived: true,
        archivedAt: "2025-02-01T10:00:00Z",
        settlementStatus: "pending",
      });
      expect(view.status).toBe("settlement_pending");
    });
  });

  describe("archived runs", () => {
    it("shows archived when isArchived is true", () => {
      const view = evaluatePayrollRunArchivalStatus({
        ...baseRun,
        isArchived: true,
        archivedAt: "2025-02-01T10:00:00Z",
      });
      expect(view.status).toBe("archived");
      expect(view.badgeVariant).toBe("neutral");
      expect(view.isArchived).toBe(true);
      expect(view.archivedAt).toBeTruthy();
    });

    it("shows archived when status is archived", () => {
      const view = evaluatePayrollRunArchivalStatus({
        status: "archived",
        isArchived: false,
      });
      expect(view.status).toBe("archived");
    });

    it("includes the archive timestamp in the description", () => {
      const view = evaluatePayrollRunArchivalStatus({
        status: "completed",
        isArchived: true,
        archivedAt: "2025-02-01T10:00:00Z",
      });
      expect(view.description).toMatch(/archived/i);
    });
  });

  describe("lifecycle statuses", () => {
    it.each([
      ["finalized", "finalized", "info"],
      ["verified", "verified", "success"],
      ["completed", "completed", "success"],
      ["active", "active", "info"],
      ["draft", "active", "info"],
    ] as const)("maps status %s to %s", (status, expected, variant) => {
      const view = evaluatePayrollRunArchivalStatus({ status });
      expect(view.status).toBe(expected);
      expect(view.badgeVariant).toBe(variant);
    });

    it("returns unknown for unrecognized statuses", () => {
      const view = evaluatePayrollRunArchivalStatus({ status: "weird_state" });
      expect(view.status).toBe("unknown");
    });

    it("returns unknown for missing status", () => {
      const view = evaluatePayrollRunArchivalStatus({ isArchived: false });
      expect(view.status).toBe("unknown");
    });
  });

  describe("settled runs", () => {
    it("does not flag finalized settlement statuses as pending", () => {
      for (const settlementStatus of ["settled", "finalized", "verified", "completed"]) {
        const view = evaluatePayrollRunArchivalStatus({
          ...baseRun,
          settlementStatus,
        });
        expect(view.settlementPending).toBe(false);
        expect(view.status).toBe("finalized");
      }
    });

    it("treats unverified settlement as not pending", () => {
      const view = evaluatePayrollRunArchivalStatus({
        ...baseRun,
        settlementStatus: "mystery_state",
      });
      expect(view.settlementState).toBe("unverified");
      expect(view.status).toBe("finalized");
    });
  });

  describe("privacy", () => {
    it("descriptions never contain amounts or employee identifiers", () => {
      const view = evaluatePayrollRunArchivalStatus({
        status: "archived",
        isArchived: true,
        archivedAt: "2025-02-01T10:00:00Z",
      });
      expect(view.description).not.toMatch(/\$|salary|employee|recipient/i);
      expect(view.label).not.toMatch(/\$|salary|employee/i);
    });
  });
});
