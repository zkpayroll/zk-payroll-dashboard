"use client";

import { AlertTriangle, Clock, User } from "lucide-react";
import {
  type PausedContractInfo,
  canResumeContract,
  getResumeBlockReason,
} from "@/lib/payroll/pausedContractStatus";

export interface ContractPauseStatusPanelProps {
  info: PausedContractInfo;
  onResume?: () => void;
  className?: string;
}

export function ContractPauseStatusPanel({
  info,
  onResume,
  className = "",
}: ContractPauseStatusPanelProps) {
  if (!info.isPaused) {
    return null;
  }

  const isResumable = canResumeContract(info);
  const blockReason = getResumeBlockReason(info);

  return (
    <div
      className={`rounded-lg border border-yellow-300 bg-yellow-50 p-4 ${className}`}
    >
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-1 flex-shrink-0 text-yellow-600" size={20} />
        <div className="flex-1">
          <h3 className="font-semibold text-yellow-900">Contract Paused</h3>
          <div className="mt-2 space-y-2 text-sm text-yellow-800">
            {info.pausedAt && (
              <div className="flex items-center gap-2">
                <Clock size={16} />
                <span>
                  Paused since{" "}
                  {new Date(info.pausedAt).toLocaleString()}
                </span>
              </div>
            )}
            {info.pausedBy && (
              <div className="flex items-center gap-2">
                <User size={16} />
                <span>Paused by {info.pausedBy}</span>
              </div>
            )}
            {info.pauseReason && (
              <div className="mt-1">
                <p className="font-medium">Reason:</p>
                <p className="text-yellow-700">{info.pauseReason}</p>
              </div>
            )}
            {blockReason && (
              <div className="mt-2 rounded bg-yellow-100 p-2">
                <p className="text-xs font-medium text-yellow-900">
                  {blockReason}
                </p>
              </div>
            )}
          </div>

          {isResumable && onResume && (
            <button
              onClick={onResume}
              className="mt-4 inline-flex items-center gap-2 rounded-md bg-yellow-600 px-3 py-2 text-sm font-medium text-white hover:bg-yellow-700"
            >
              Resume Contract
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
