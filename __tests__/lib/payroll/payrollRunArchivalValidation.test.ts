import { describe, expect, it } from "vitest";
import { validatePayrollRunArchival } from "@/lib/payroll/payrollRunArchivalValidation";
import { MOCK_ARCHIVED_RUNS } from "@/stores/archive";

describe("validatePayrollRunArchival", () => {
  describe("success cases", () => {
    it.each(["finalized", "verified", "completed"])(
      "allows archiving a %s run that is not yet archived",
      (status) => {
        const result = validatePayrollRunArchival({
          status,
          isArchived: false,
          isDisputed: false,
          settlementStatus: "settled",
        });
        expect(result.allowed).toBe(true);
        expect(result.riskLevel).toBe("safe");
        expect(result.blockerCode).toBeNull();
        expect(result.message).toMatch(/safe to archive/i);
      },
    );

    it("allows archiving when settlement status is absent but nothing is pending", () => {
      const result = validatePayrollRunArchival({
        status: "finalized",
        isArchived: false,
        isDisputed: false,
      });
      expect(result.allowed).toBe(true);
      expect(result.details.settlementState).toBe("unspecified");
    });
  });

  describe("failure cases", () => {
    it("blocks a missing run record", () => {
      for (const run of [null, undefined]) {
        const result = validatePayrollRunArchival(run);
        expect(result.allowed).toBe(false);
        expect(result.blockerCode).toBe("RUN_NOT_FOUND");
        expect(result.message).toMatch(/not found/i);
      }
    });

    it("blocks disputed runs flagged by isDisputed", () => {
      const result = validatePayrollRunArchival({
        status: "finalized",
        isArchived: false,
        isDisputed: true,
      });
      expect(result.allowed).toBe(false);
      expect(result.blockerCode).toBe("DISPUTED_RUN");
      expect(result.message).toMatch(/dispute/i);
    });

    it("blocks runs whose status is disputed", () => {
      const result = validatePayrollRunArchival({
        status: "disputed",
        isDisputed: false,
        isArchived: false,
      });
      expect(result.blockerCode).toBe("DISPUTED_RUN");
    });

    it("blocks runs with pending settlement", () => {
      const result = validatePayrollRunArchival({
        status: "finalized",
        isArchived: false,
        isDisputed: false,
        settlementPending: true,
      });
      expect(result.allowed).toBe(false);
      expect(result.blockerCode).toBe("SETTLEMENT_PENDING");
      expect(result.details.settlementState).toBe("pending");
    });

    it.each(["pending", "in_progress", "awaiting_confirmation", "unconfirmed"])(
      "blocks runs with settlementStatus %s",
      (settlementStatus) => {
        const result = validatePayrollRunArchival({
          status: "verified",
          isArchived: false,
          settlementStatus,
        });
        expect(result.blockerCode).toBe("SETTLEMENT_PENDING");
      },
    );

    it("blocks already-archived runs", () => {
      const result = validatePayrollRunArchival({
        status: "finalized",
        isArchived: true,
        archivedAt: "2025-02-01T10:00:00Z",
      });
      expect(result.allowed).toBe(false);
      expect(result.blockerCode).toBe("ALREADY_ARCHIVED");
      expect(result.message).toMatch(/already archived/i);
    });

    it("blocks runs whose status is archived even if the flag is unset", () => {
      const result = validatePayrollRunArchival({
        status: "archived",
        isArchived: false,
      });
      expect(result.blockerCode).toBe("ALREADY_ARCHIVED");
    });

    it.each(["draft", "active", "processing", "weird_state"])(
      "blocks runs with non-final status %s",
      (status) => {
        const result = validatePayrollRunArchival({ status, isArchived: false });
        expect(result.allowed).toBe(false);
        expect(result.blockerCode).toBe("NOT_FINALIZED");
        expect(result.message).toMatch(/not reached a final status/i);
      },
    );

    it("blocks runs with missing status", () => {
      const result = validatePayrollRunArchival({ isArchived: false });
      expect(result.blockerCode).toBe("NOT_FINALIZED");
    });
  });

  describe("precedence", () => {
    it("dispute beats settlement pending and already-archived", () => {
      const result = validatePayrollRunArchival({
        status: "disputed",
        isDisputed: true,
        isArchived: true,
        settlementPending: true,
      });
      expect(result.blockerCode).toBe("DISPUTED_RUN");
    });

    it("settlement pending beats already-archived", () => {
      const result = validatePayrollRunArchival({
        status: "archived",
        isArchived: true,
        settlementStatus: "pending",
      });
      expect(result.blockerCode).toBe("SETTLEMENT_PENDING");
    });
  });

  describe("boundary cases", () => {
    it("validates every mock archived run without throwing", () => {
      for (const run of MOCK_ARCHIVED_RUNS) {
        const result = validatePayrollRunArchival(run);
        expect(result.blockerCode === null || typeof result.message === "string").toBe(true);
      }
    });

    it("blocks the disputed mock run", () => {
      const disputed = MOCK_ARCHIVED_RUNS.find((r) => r.id === "arc_004");
      expect(disputed).toBeDefined();
      const result = validatePayrollRunArchival(disputed);
      expect(result.allowed).toBe(false);
      expect(result.blockerCode).toBe("DISPUTED_RUN");
    });

    it("blocks the settlement-pending mock run", () => {
      const pending = MOCK_ARCHIVED_RUNS.find((r) => r.id === "arc_003");
      expect(pending).toBeDefined();
      const result = validatePayrollRunArchival(pending);
      expect(result.allowed).toBe(false);
      expect(result.blockerCode).toBe("SETTLEMENT_PENDING");
    });

    it("blocks already-archived mock runs", () => {
      const archived = MOCK_ARCHIVED_RUNS.find((r) => r.id === "arc_001");
      const result = validatePayrollRunArchival(archived);
      expect(result.allowed).toBe(false);
      expect(result.blockerCode).toBe("ALREADY_ARCHIVED");
    });

    it("tolerates malformed status values", () => {
      const result = validatePayrollRunArchival({
        status: 42 as unknown as string,
        isArchived: false,
      });
      expect(result.allowed).toBe(false);
      expect(result.blockerCode).toBe("NOT_FINALIZED");
      expect(result.details.status).toBeNull();
    });
  });

  describe("privacy", () => {
    it("messages never contain amounts or employee identifiers", () => {
      const cases = [
        validatePayrollRunArchival(null),
        validatePayrollRunArchival({
          status: "disputed",
          isDisputed: true,
          totalAmount: 12345,
          employeeCount: 7,
        } as never),
        validatePayrollRunArchival({ status: "draft", isArchived: false }),
      ];
      for (const result of cases) {
        expect(result.message).not.toMatch(/\$|salary|employee|recipient/i);
      }
    });
  });
});
