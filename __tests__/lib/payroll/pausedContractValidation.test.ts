import {
  validatePausedContractState,
  validateOperationsOnPausedContract,
  validateContractResumeEligibility,
  validateBulkPauseHandling,
  type ContractStateSnapshot,
} from "@/lib/payroll/pausedContractValidation";

describe("pausedContractValidation", () => {
  describe("validatePausedContractState", () => {
    it("should validate active contracts as valid with no errors", () => {
      const state: ContractStateSnapshot = {
        contractId: "C123",
        status: "active",
        isPaused: false,
      };
      const result = validatePausedContractState(state);
      expect(result.isValid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it("should flag missing pausedAt timestamp", () => {
      const state: ContractStateSnapshot = {
        contractId: "C123",
        status: "paused",
        isPaused: true,
      };
      const result = validatePausedContractState(state);
      expect(result.isValid).toBe(false);
      expect(result.errors).toContain(expect.stringContaining("pausedAt"));
    });

    it("should warn about missing pause reason", () => {
      const state: ContractStateSnapshot = {
        contractId: "C123",
        status: "paused",
        isPaused: true,
        pausedAt: new Date().toISOString(),
      };
      const result = validatePausedContractState(state);
      expect(result.warnings).toContain(
        expect.stringContaining("pause reason"),
      );
    });

    it("should warn about pending transactions", () => {
      const state: ContractStateSnapshot = {
        contractId: "C123",
        status: "paused",
        isPaused: true,
        pausedAt: new Date().toISOString(),
        pauseReason: "Emergency pause",
        hasOpenTransactions: true,
        txnPendingCount: 3,
      };
      const result = validatePausedContractState(state);
      expect(result.warnings).toContain(expect.stringContaining("3 pending"));
    });

    it("should warn about excessively long pause", () => {
      const ninetyDaysAgo = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
      const state: ContractStateSnapshot = {
        contractId: "C123",
        status: "paused",
        isPaused: true,
        pausedAt: ninetyDaysAgo.toISOString(),
        pauseReason: "Long pause",
        pausedBy: "admin",
      };
      const result = validatePausedContractState(state);
      expect(result.warnings).toContain(expect.stringContaining("90 days"));
    });

    it("should validate well-formed paused state", () => {
      const state: ContractStateSnapshot = {
        contractId: "C123",
        status: "paused",
        isPaused: true,
        pausedAt: new Date().toISOString(),
        pauseReason: "Maintenance",
        pausedBy: "admin@example.com",
      };
      const result = validatePausedContractState(state);
      expect(result.isValid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });
  });

  describe("validateOperationsOnPausedContract", () => {
    it("should allow all operations on active contracts", () => {
      expect(validateOperationsOnPausedContract("active", "settlement").allowed)
        .toBe(true);
      expect(validateOperationsOnPausedContract("active", "modification").allowed)
        .toBe(true);
      expect(validateOperationsOnPausedContract("active", "query").allowed).toBe(
        true,
      );
      expect(validateOperationsOnPausedContract("active", "resume").allowed).toBe(
        true,
      );
    });

    it("should block settlement on paused contracts", () => {
      const result = validateOperationsOnPausedContract("paused", "settlement");
      expect(result.allowed).toBe(false);
      expect(result.reason).toContain("Settlement");
    });

    it("should block modification on paused contracts", () => {
      const result = validateOperationsOnPausedContract("paused", "modification");
      expect(result.allowed).toBe(false);
      expect(result.reason).toContain("modification");
    });

    it("should allow query on paused contracts", () => {
      const result = validateOperationsOnPausedContract("paused", "query");
      expect(result.allowed).toBe(true);
    });

    it("should allow resume on paused contracts", () => {
      const result = validateOperationsOnPausedContract("paused", "resume");
      expect(result.allowed).toBe(true);
    });

    it("should handle unknown operations", () => {
      const result = validateOperationsOnPausedContract(
        "paused",
        "unknown" as any,
      );
      expect(result.allowed).toBe(false);
    });
  });

  describe("validateContractResumeEligibility", () => {
    it("should reject resume for non-paused contracts", () => {
      const state: ContractStateSnapshot = {
        contractId: "C123",
        status: "active",
        isPaused: false,
      };
      const result = validateContractResumeEligibility(state);
      expect(result.eligible).toBe(false);
      expect(result.blockers).toContain(
        expect.stringContaining("not currently paused"),
      );
    });

    it("should block resume with pending transactions", () => {
      const state: ContractStateSnapshot = {
        contractId: "C123",
        status: "paused",
        isPaused: true,
        pausedAt: new Date().toISOString(),
        pausedBy: "admin@example.com",
        hasOpenTransactions: true,
        txnPendingCount: 2,
      };
      const result = validateContractResumeEligibility(state);
      expect(result.eligible).toBe(false);
      expect(result.blockers).toContain(
        expect.stringContaining("pending transaction"),
      );
    });

    it("should warn about recent transactions", () => {
      const tenSecondsAgo = new Date(Date.now() - 10 * 1000);
      const state: ContractStateSnapshot = {
        contractId: "C123",
        status: "paused",
        isPaused: true,
        pausedAt: new Date().toISOString(),
        pausedBy: "admin@example.com",
        lastTransactionAt: tenSecondsAgo.toISOString(),
        hasOpenTransactions: false,
        txnPendingCount: 0,
      };
      const result = validateContractResumeEligibility(state);
      expect(result.eligible).toBe(true);
      expect(result.warnings).toContain(
        expect.stringContaining("Recent transaction"),
      );
    });

    it("should allow resume for eligible paused contracts", () => {
      const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000);
      const state: ContractStateSnapshot = {
        contractId: "C123",
        status: "paused",
        isPaused: true,
        pausedAt: new Date().toISOString(),
        pausedBy: "admin@example.com",
        lastTransactionAt: twoHoursAgo.toISOString(),
        hasOpenTransactions: false,
        txnPendingCount: 0,
      };
      const result = validateContractResumeEligibility(state);
      expect(result.eligible).toBe(true);
      expect(result.blockers).toHaveLength(0);
    });
  });

  describe("validateBulkPauseHandling", () => {
    it("should handle all active contracts", () => {
      const contracts: ContractStateSnapshot[] = [
        { contractId: "C1", status: "active", isPaused: false },
        { contractId: "C2", status: "active", isPaused: false },
      ];
      const result = validateBulkPauseHandling(contracts);
      expect(result.safeToProceed).toBe(true);
      expect(result.pausedCount).toBe(0);
      expect(result.issues).toHaveLength(0);
    });

    it("should warn when majority are paused", () => {
      const contracts: ContractStateSnapshot[] = [
        {
          contractId: "C1",
          status: "paused",
          isPaused: true,
          pausedAt: new Date().toISOString(),
          pausedBy: "admin",
        },
        {
          contractId: "C2",
          status: "paused",
          isPaused: true,
          pausedAt: new Date().toISOString(),
          pausedBy: "admin",
        },
        { contractId: "C3", status: "active", isPaused: false },
      ];
      const result = validateBulkPauseHandling(contracts);
      expect(result.pausedCount).toBe(2);
      expect(result.issues).toContain(expect.stringContaining("66%"));
    });

    it("should detect orphaned paused contracts", () => {
      const contracts: ContractStateSnapshot[] = [
        {
          contractId: "C1",
          status: "paused",
          isPaused: true,
        },
        { contractId: "C2", status: "active", isPaused: false },
      ];
      const result = validateBulkPauseHandling(contracts);
      expect(result.issues).toContain(expect.stringContaining("missing metadata"));
    });

    it("should handle mixed paused and active contracts", () => {
      const contracts: ContractStateSnapshot[] = [
        {
          contractId: "C1",
          status: "paused",
          isPaused: true,
          pausedAt: new Date().toISOString(),
          pausedBy: "admin",
        },
        { contractId: "C2", status: "active", isPaused: false },
        { contractId: "C3", status: "active", isPaused: false },
      ];
      const result = validateBulkPauseHandling(contracts);
      expect(result.safeToProceed).toBe(true);
      expect(result.pausedCount).toBe(1);
      expect(result.issues).toHaveLength(0);
    });
  });
});
