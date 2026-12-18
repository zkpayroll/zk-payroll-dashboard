"use client";

import { AlertCircle, Pause } from "lucide-react";
import {
  PAUSE_STATUS_COLORS,
  PAUSE_STATUS_DISPLAY,
  PAUSE_STATUS_ICONS,
  type ContractPauseStatus,
  type PausedContractInfo,
  describePausedContractStatus,
  canResumeContract,
  getResumeBlockReason,
} from "@/lib/payroll/pausedContractStatus";

export interface ContractPauseStatusBadgeProps {
  status: ContractPauseStatus;
  info?: PausedContractInfo;
  showIcon?: boolean;
  size?: "sm" | "md" | "lg";
  className?: string;
}

export function ContractPauseStatusBadge({
  status,
  info,
  showIcon = true,
  size = "md",
  className = "",
}: ContractPauseStatusBadgeProps) {
  const sizeClasses = {
    sm: "px-2 py-1 text-xs",
    md: "px-3 py-1.5 text-sm",
    lg: "px-4 py-2 text-base",
  };

  const displayText = PAUSE_STATUS_DISPLAY[status];
  const icon = PAUSE_STATUS_ICONS[status];
  const colorClass = PAUSE_STATUS_COLORS[status];

  const title = info ? describePausedContractStatus(info) : displayText;
  const isResumable = info && canResumeContract(info);
  const resumeBlockReason = info ? getResumeBlockReason(info) : null;

  return (
    <div
      className={`inline-flex items-center gap-2 rounded-full border ${colorClass} ${sizeClasses[size]} ${className}`}
      title={
        resumeBlockReason
          ? `${title} — ${resumeBlockReason}`
          : title
      }
    >
      {showIcon && (
        <span className="flex items-center justify-center">
          {status === "paused" ? (
            <Pause size={size === "sm" ? 12 : size === "md" ? 14 : 16} />
          ) : status === "suspended" ? (
            <AlertCircle size={size === "sm" ? 12 : size === "md" ? 14 : 16} />
          ) : null}
        </span>
      )}
      <span className="font-medium">{displayText}</span>
      {isResumable && (
        <span className="ml-1 inline-block size-2 rounded-full bg-green-500" />
      )}
    </div>
  );
}
