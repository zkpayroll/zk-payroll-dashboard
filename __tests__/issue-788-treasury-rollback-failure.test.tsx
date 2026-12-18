import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import {
  evaluateTreasuryRollbackFailure,
  MANUAL_INTERVENTION_RETRY_THRESHOLD,
  type TreasuryRollbackAfterProofRejection,
} from "@/lib/treasury/rollbackFailure";
import { TreasuryRollbackFailureAlert } from "@/components/features/treasury/TreasuryRollbackFailureAlert";

describe("Issue #788 — Show treasury rollback failure after proof rejection", () => {
  describe("evaluateTreasuryRollbackFailure", () => {
    it("returns actionable summary when proof is rejected and rollback fails", () => {
      const input: TreasuryRollbackAfterProofRejection = {
        payrollRunId: "pr_788",
        reservationId: "res_788",
        proofStatus: "rejected",
        proofRejectionCode: "INVALID_PROOF",
        rollbackStatus: "rollback_failed",
        rollbackFailureCode: "CONTRACT_PAUSED",
        retryCount: 1,
      };

      const summary = evaluateTreasuryRollbackFailure(input);
      expect(summary).not.toBeNull();
      expect(summary?.shouldAlert).toBe(true);
      expect(summary?.proofRejectionLabel).toMatch(/failed on-chain verification/i);
      expect(summary?.rollbackFailureLabel).toMatch(/contract is paused/i);
      expect(summary?.requiresManualIntervention).toBe(false);
      expect(summary?.nextSteps.length).toBeGreaterThan(0);
    });

    it("returns null when proof is verified or rollback already succeeded or is pending", () => {
      expect(
        evaluateTreasuryRollbackFailure({
          payrollRunId: "pr_788",
          proofStatus: "verified",
          rollbackStatus: "rollback_failed",
        }),
      ).toBeNull();

      expect(
        evaluateTreasuryRollbackFailure({
          payrollRunId: "pr_788",
          proofStatus: "rejected",
          rollbackStatus: "rolled_back",
        }),
      ).toBeNull();

      expect(
        evaluateTreasuryRollbackFailure({
          payrollRunId: "pr_788",
          proofStatus: "rejected",
          rollbackStatus: "rollback_pending",
        }),
      ).toBeNull();
    });

    it("never echoes arbitrary or sensitive failure strings into guidance", () => {
      const summary = evaluateTreasuryRollbackFailure({
        payrollRunId: "pr_788",
        proofStatus: "rejected",
        proofRejectionCode: "RAW_ERR salary=$14,000 alice@example.com",
        rollbackStatus: "rollback_failed",
        rollbackFailureCode: "RAW_ROLLBACK_ERR employee=alice@example.com amount=14000",
      });

      expect(summary).not.toBeNull();
      expect(summary?.proofRejectionLabel).not.toContain("14,000");
      expect(summary?.proofRejectionLabel).not.toContain("alice@example.com");
      expect(summary?.rollbackFailureLabel).not.toContain("14000");
      expect(summary?.guidance).not.toContain("alice@example.com");
    });

    it("boundary: escalates to manual intervention at exact retry threshold or STATE_CONFLICT", () => {
      const belowThreshold = evaluateTreasuryRollbackFailure({
        payrollRunId: "pr_788",
        proofStatus: "rejected",
        rollbackStatus: "rollback_failed",
        rollbackFailureCode: "LEDGER_TIMEOUT",
        retryCount: MANUAL_INTERVENTION_RETRY_THRESHOLD - 1,
      });
      expect(belowThreshold?.requiresManualIntervention).toBe(false);
      expect(belowThreshold?.severity).toBe("warning");

      const atThreshold = evaluateTreasuryRollbackFailure({
        payrollRunId: "pr_788",
        proofStatus: "rejected",
        rollbackStatus: "rollback_failed",
        rollbackFailureCode: "LEDGER_TIMEOUT",
        retryCount: MANUAL_INTERVENTION_RETRY_THRESHOLD,
      });
      expect(atThreshold?.requiresManualIntervention).toBe(true);
      expect(atThreshold?.severity).toBe("critical");

      const stateConflict = evaluateTreasuryRollbackFailure({
        payrollRunId: "pr_788",
        proofStatus: "rejected",
        rollbackStatus: "rollback_failed",
        rollbackFailureCode: "STATE_CONFLICT",
        retryCount: 0,
      });
      expect(stateConflict?.requiresManualIntervention).toBe(true);
    });
  });

  describe("TreasuryRollbackFailureAlert", () => {
    it("renders rollback failure alert with manual intervention badge when escalated", () => {
      render(
        <TreasuryRollbackFailureAlert
          rollbackFailure={{
            payrollRunId: "pr_788",
            reservationId: "res_99",
            proofStatus: "rejected",
            proofRejectionCode: "COMMITMENT_MISMATCH",
            rollbackStatus: "rollback_failed",
            rollbackFailureCode: "STATE_CONFLICT",
            retryCount: 3,
          }}
        />,
      );

      expect(screen.getByTestId("treasury-rollback-failure-alert")).toBeInTheDocument();
      expect(screen.getByTestId("rollback-manual-intervention-badge")).toBeInTheDocument();
      expect(screen.getByText(/Treasury rollback failed after proof rejection/i)).toBeInTheDocument();
      expect(screen.getByText(/Run pr_788 · Reservation res_99/i)).toBeInTheDocument();
    });

    it("renders nothing when rollback succeeded after proof rejection", () => {
      const { container } = render(
        <TreasuryRollbackFailureAlert
          rollbackFailure={{
            payrollRunId: "pr_788",
            proofStatus: "rejected",
            rollbackStatus: "rolled_back",
          }}
        />,
      );
      expect(container).toBeEmptyDOMElement();
    });
  });
});
