/**
 * Utilities for managing and displaying paused contract status.
 * Handles validation, state transitions, and user-facing messages.
 */

export interface PausedContractInfo {
  contractId: string;
  isPaused: boolean;
  pausedAt?: string;
  pausedBy?: string;
  pauseReason?: string;
  resumableAt?: string;
}

export interface PauseStatusValidation {
  valid: true;
} | {
  valid: false;
  reason: string;
};

export type ContractPauseStatus = "active" | "paused" | "suspended";

/**
 * Validates whether a contract can be paused based on its current state.
 * @param contractState - Current state of the contract
 * @returns Validation result with reasoning
 */
export function validateContractPause(contractState: unknown): PauseStatusValidation {
  if (!contractState || typeof contractState !== "object") {
    return {
      valid: false,
      reason: "Invalid contract state. Cannot determine if pausing is allowed.",
    };
  }

  const state = contractState as Record<string, unknown>;

  if (state.status === "paused") {
    return {
      valid: false,
      reason: "Contract is already paused. Resume it before pausing again.",
    };
  }

  if (state.status === "suspended") {
    return {
      valid: false,
      reason: "Suspended contracts cannot be paused. Contact your administrator.",
    };
  }

  if (state.isLocked === true) {
    return {
      valid: false,
      reason: "Locked contracts cannot be paused. Wait for the lock to expire.",
    };
  }

  return { valid: true };
}

/**
 * Gets a user-friendly description of a contract's pause status.
 * @param info - Paused contract information
 * @returns Human-readable status description
 */
export function describePausedContractStatus(info: PausedContractInfo): string {
  if (!info.isPaused) {
    return "Active";
  }

  if (!info.pausedAt) {
    return "Paused (unknown time)";
  }

  const pausedDate = new Date(info.pausedAt);
  const now = new Date();
  const hoursSincePause = (now.getTime() - pausedDate.getTime()) / (1000 * 60 * 60);

  if (hoursSincePause < 1) {
    return "Recently paused";
  }

  if (hoursSincePause < 24) {
    return `Paused for ${Math.floor(hoursSincePause)} hours`;
  }

  const daysSincePause = Math.floor(hoursSincePause / 24);
  if (daysSincePause === 1) {
    return "Paused for 1 day";
  }

  return `Paused for ${daysSincePause} days`;
}

/**
 * Determines if a paused contract can be resumed.
 * @param info - Paused contract information
 * @returns Whether the contract is eligible for resumption
 */
export function canResumeContract(info: PausedContractInfo): boolean {
  if (!info.isPaused) {
    return false;
  }

  if (info.resumableAt && new Date(info.resumableAt) > new Date()) {
    return false;
  }

  return true;
}

/**
 * Gets reason why a contract cannot be resumed.
 * @param info - Paused contract information
 * @returns Reason or null if resumable
 */
export function getResumeBlockReason(info: PausedContractInfo): string | null {
  if (!info.isPaused) {
    return null;
  }

  if (info.resumableAt) {
    const resumeTime = new Date(info.resumableAt);
    if (resumeTime > new Date()) {
      const minutes = Math.ceil(
        (resumeTime.getTime() - new Date().getTime()) / (1000 * 60),
      );
      return `Contract can be resumed in ${minutes} minutes`;
    }
  }

  return null;
}

export const PAUSE_STATUS_DISPLAY: Record<ContractPauseStatus, string> = {
  active: "Active",
  paused: "Paused",
  suspended: "Suspended",
};

export const PAUSE_STATUS_COLORS: Record<ContractPauseStatus, string> = {
  active: "bg-green-100 text-green-800 border-green-300",
  paused: "bg-yellow-100 text-yellow-800 border-yellow-300",
  suspended: "bg-red-100 text-red-800 border-red-300",
};

export const PAUSE_STATUS_ICONS: Record<ContractPauseStatus, string> = {
  active: "▶",
  paused: "⏸",
  suspended: "⛔",
};
