import {
  validateContractPause,
  describePausedContractStatus,
  canResumeContract,
  getResumeBlockReason,
  type PausedContractInfo,
} from "@/lib/payroll/pausedContractStatus";

describe("pausedContractStatus", () => {
  describe("validateContractPause", () => {
    it("should allow pausing an active contract", () => {
      const result = validateContractPause({ status: "active" });
      expect(result.valid).toBe(true);
    });

    it("should reject pausing an already paused contract", () => {
      const result = validateContractPause({ status: "paused" });
      expect(result.valid).toBe(false);
      expect(result.reason).toContain("already paused");
    });

    it("should reject pausing a suspended contract", () => {
      const result = validateContractPause({ status: "suspended" });
      expect(result.valid).toBe(false);
      expect(result.reason).toContain("suspended");
    });

    it("should reject pausing a locked contract", () => {
      const result = validateContractPause({ status: "active", isLocked: true });
      expect(result.valid).toBe(false);
      expect(result.reason).toContain("Locked");
    });

    it("should reject invalid contract state", () => {
      const result = validateContractPause(null);
      expect(result.valid).toBe(false);
      expect(result.reason).toContain("Invalid contract state");
    });
  });

  describe("describePausedContractStatus", () => {
    it("should return 'Active' for non-paused contracts", () => {
      const info: PausedContractInfo = {
        contractId: "C123",
        isPaused: false,
      };
      expect(describePausedContractStatus(info)).toBe("Active");
    });

    it("should return 'Recently paused' for recent pauses", () => {
      const now = new Date();
      const thirtyMinsAgo = new Date(now.getTime() - 30 * 60 * 1000);
      const info: PausedContractInfo = {
        contractId: "C123",
        isPaused: true,
        pausedAt: thirtyMinsAgo.toISOString(),
      };
      expect(describePausedContractStatus(info)).toBe("Recently paused");
    });

    it("should return hour-based description for pauses < 24 hours", () => {
      const now = new Date();
      const fiveHoursAgo = new Date(now.getTime() - 5 * 60 * 60 * 1000);
      const info: PausedContractInfo = {
        contractId: "C123",
        isPaused: true,
        pausedAt: fiveHoursAgo.toISOString(),
      };
      const desc = describePausedContractStatus(info);
      expect(desc).toContain("5 hours");
    });

    it("should return day-based description for pauses > 24 hours", () => {
      const now = new Date();
      const twoDaysAgo = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000);
      const info: PausedContractInfo = {
        contractId: "C123",
        isPaused: true,
        pausedAt: twoDaysAgo.toISOString(),
      };
      const desc = describePausedContractStatus(info);
      expect(desc).toContain("2 days");
    });

    it("should handle missing pausedAt timestamp", () => {
      const info: PausedContractInfo = {
        contractId: "C123",
        isPaused: true,
      };
      expect(describePausedContractStatus(info)).toBe(
        "Paused (unknown time)",
      );
    });
  });

  describe("canResumeContract", () => {
    it("should return false for active contracts", () => {
      const info: PausedContractInfo = {
        contractId: "C123",
        isPaused: false,
      };
      expect(canResumeContract(info)).toBe(false);
    });

    it("should return true for immediately resumable paused contracts", () => {
      const info: PausedContractInfo = {
        contractId: "C123",
        isPaused: true,
      };
      expect(canResumeContract(info)).toBe(true);
    });

    it("should return false if resumable time is in the future", () => {
      const futureTime = new Date(Date.now() + 60 * 60 * 1000).toISOString();
      const info: PausedContractInfo = {
        contractId: "C123",
        isPaused: true,
        resumableAt: futureTime,
      };
      expect(canResumeContract(info)).toBe(false);
    });

    it("should return true if resumable time is in the past", () => {
      const pastTime = new Date(Date.now() - 60 * 60 * 1000).toISOString();
      const info: PausedContractInfo = {
        contractId: "C123",
        isPaused: true,
        resumableAt: pastTime,
      };
      expect(canResumeContract(info)).toBe(true);
    });
  });

  describe("getResumeBlockReason", () => {
    it("should return null for active contracts", () => {
      const info: PausedContractInfo = {
        contractId: "C123",
        isPaused: false,
      };
      expect(getResumeBlockReason(info)).toBeNull();
    });

    it("should return null if resumable time is in the past", () => {
      const pastTime = new Date(Date.now() - 60 * 60 * 1000).toISOString();
      const info: PausedContractInfo = {
        contractId: "C123",
        isPaused: true,
        resumableAt: pastTime,
      };
      expect(getResumeBlockReason(info)).toBeNull();
    });

    it("should return time-based reason if resumable time is in the future", () => {
      const futureTime = new Date(Date.now() + 60 * 60 * 1000).toISOString();
      const info: PausedContractInfo = {
        contractId: "C123",
        isPaused: true,
        resumableAt: futureTime,
      };
      const reason = getResumeBlockReason(info);
      expect(reason).toBeTruthy();
      expect(reason).toContain("resumed in");
      expect(reason).toContain("minutes");
    });

    it("should return null for paused contracts without resumableAt", () => {
      const info: PausedContractInfo = {
        contractId: "C123",
        isPaused: true,
      };
      expect(getResumeBlockReason(info)).toBeNull();
    });
  });
});
