import React from "react";
import {
  formatApprovalRevocationActivity,
  type ApprovalRevocationEvent,
} from "@/lib/payroll/approvalRevocationActivity";

export interface ApprovalRevocationActivityItemProps {
  event: ApprovalRevocationEvent;
}

export function ApprovalRevocationActivityItem({ event }: ApprovalRevocationActivityItemProps) {
  const activity = formatApprovalRevocationActivity(event);

  return (
    <li
      className="flex items-start justify-between rounded-md border p-3 text-sm"
      aria-label={activity.title}
    >
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <span className="font-medium">{activity.title}</span>
          <span
            className={
              activity.isRejected
                ? "rounded bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800"
                : "rounded bg-red-100 px-2 py-0.5 text-xs font-medium text-red-800"
            }
          >
            {activity.badgeLabel}
          </span>
        </div>
        <p className="text-xs text-slate-600">{activity.description}</p>
      </div>
      <time dateTime={activity.timestamp} className="text-xs text-slate-500">
        {activity.timestamp}
      </time>
    </li>
  );
}
