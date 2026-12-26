import React from "react";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import PayrollArchiveCenter from "@/components/features/archive/PayrollArchiveCenter";
import { useArchiveStore, type ArchivedPayrollRun } from "@/stores/archive";

function buildRun(overrides: Partial<ArchivedPayrollRun> = {}): ArchivedPayrollRun {
  return {
    id: "arc_status_1",
    payrollRunId: "run_status_1",
    employerName: "ZK Payroll Inc.",
    employerId: "company_001",
    payPeriod: "2026-08",
    asset: "USDC",
    status: "finalized",
    auditAvailability: "available",
    totalAmount: 15000,
    employeeCount: 3,
    executedAt: "2026-08-31T10:00:00Z",
    transactionHash: "hash_status_001",
    isDisputed: false,
    isArchived: false,
    settlementStatus: "settled",
    settlementPending: false,
    ...overrides,
  };
}

describe("Payroll Run Archival Status (#1222)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useArchiveStore.getState().reset();
  });

  describe("archive store status transitions", () => {
    it("archives a non-disputed run by id or payrollRunId and records archivedAt", () => {
      useArchiveStore.getState().setRuns([
        buildRun({ id: "arc_1", payrollRunId: "run_1", status: "verified", isArchived: false }),
        buildRun({ id: "arc_2", payrollRunId: "run_2", status: "finalized", isArchived: false }),
      ]);

      expect(useArchiveStore.getState().archiveRun("arc_1")).toBe(true);
      const first = useArchiveStore.getState().runs.find((r) => r.id === "arc_1")!;
      expect(first.isArchived).toBe(true);
      expect(first.status).toBe("archived");
      expect(first.archivedAt).toBeTruthy();

      expect(useArchiveStore.getState().archiveRun("run_2")).toBe(true);
      const second = useArchiveStore.getState().runs.find((r) => r.id === "arc_2")!;
      expect(second.isArchived).toBe(true);
      expect(second.status).toBe("archived");
    });

    it("rejects archiving disputed or nonexistent payroll runs", () => {
      useArchiveStore.getState().setRuns([
        buildRun({
          id: "arc_disputed",
          payrollRunId: "run_disputed",
          status: "disputed",
          isDisputed: true,
          isArchived: false,
        }),
      ]);

      expect(useArchiveStore.getState().archiveRun("arc_disputed")).toBe(false);
      expect(useArchiveStore.getState().archiveRun("missing_id")).toBe(false);

      const disputed = useArchiveStore.getState().runs[0];
      expect(disputed.isArchived).toBe(false);
      expect(disputed.status).toBe("disputed");
      expect(disputed.archivedAt).toBeUndefined();
    });

    it("unarchives an archived run without discarding other metadata", () => {
      useArchiveStore.getState().setRuns([
        buildRun({
          id: "arc_unarchive",
          payrollRunId: "run_unarchive",
          status: "archived",
          isArchived: true,
          archivedAt: "2026-09-01T00:00:00Z",
        }),
      ]);

      useArchiveStore.getState().unarchiveRun("run_unarchive");
      const updated = useArchiveStore.getState().runs[0];
      expect(updated.isArchived).toBe(false);
      expect(updated.payrollRunId).toBe("run_unarchive");
    });

    it("updates settlement status and derives settlementPending state", () => {
      useArchiveStore.getState().setRuns([
        buildRun({
          id: "arc_settlement",
          settlementStatus: "pending",
          settlementPending: true,
        }),
      ]);

      useArchiveStore.getState().setRunSettlementStatus("arc_settlement", "settled");
      expect(useArchiveStore.getState().runs[0].settlementStatus).toBe("settled");
      expect(useArchiveStore.getState().runs[0].settlementPending).toBe(false);

      useArchiveStore.getState().setRunSettlementStatus("arc_settlement", "pending");
      expect(useArchiveStore.getState().runs[0].settlementPending).toBe(true);
    });

    it("filters runs by archival status", () => {
      useArchiveStore.getState().setRuns([
        buildRun({ id: "r_archived", status: "archived", isArchived: true }),
        buildRun({ id: "r_finalized", status: "finalized", isArchived: true }),
        buildRun({ id: "r_verified", status: "verified", isArchived: false }),
        buildRun({ id: "r_disputed", status: "disputed", isDisputed: true, isArchived: false }),
        buildRun({ id: "r_completed", status: "completed", isArchived: true }),
      ]);

      for (const status of ["archived", "finalized", "verified", "disputed", "completed"] as const) {
        useArchiveStore.getState().setStatusFilter(status);
        const filtered = useArchiveStore.getState().getFilteredRuns();
        expect(filtered).toHaveLength(1);
        expect(filtered[0]?.status).toBe(status);
      }
    });
  });

  describe("PayrollArchiveCenter archival status rendering", () => {
    it("displays Ready to archive and Archive Run button for unarchived non-disputed runs", () => {
      useArchiveStore.getState().setRuns([
        buildRun({
          id: "arc_ready",
          payrollRunId: "run_ready",
          status: "verified",
          isArchived: false,
          isDisputed: false,
        }),
      ]);

      render(<PayrollArchiveCenter />);

      const card = screen.getByTestId("archive-run-card-arc_ready");
      expect(within(card).getByText("Ready to archive")).toBeInTheDocument();
      expect(within(card).queryByText("Read only")).not.toBeInTheDocument();
      expect(screen.getByTestId("archived-details-arc_ready")).not.toHaveAttribute("aria-readonly");

      const button = screen.getByTestId("archive-button-arc_ready");
      expect(button).toHaveTextContent("Archive Run");
      fireEvent.click(button);

      expect(within(card).getByText("Archived")).toBeInTheDocument();
      expect(within(card).getByText("Read only")).toBeInTheDocument();
      expect(screen.getByTestId("archived-details-arc_ready")).toHaveAttribute("aria-readonly", "true");
    });

    it("renders settlement finalized, pending, and unverified status badges accurately", () => {
      useArchiveStore.getState().setRuns([
        buildRun({
          id: "arc_settled",
          isArchived: true,
          status: "archived",
          settlementStatus: "settled",
          settlementPending: false,
        }),
        buildRun({
          id: "arc_pending",
          isArchived: true,
          status: "archived",
          settlementStatus: "pending",
          settlementPending: true,
        }),
        buildRun({
          id: "arc_unverified",
          isArchived: true,
          status: "archived",
          settlementStatus: null,
          settlementPending: undefined,
        }),
      ]);

      render(<PayrollArchiveCenter />);

      expect(screen.getByTestId("settlement-status-badge-arc_settled")).toHaveTextContent(
        "Settlement finalized",
      );
      expect(screen.getByTestId("settlement-status-badge-arc_pending")).toHaveTextContent(
        "Settlement pending",
      );
      expect(screen.getByTestId("settlement-status-badge-arc_unverified")).toHaveTextContent(
        "Settlement unverified",
      );
    });

    it("keeps disputed runs blocked from archiving and preserves redaction", () => {
      useArchiveStore.getState().setRuns([
        buildRun({
          id: "arc_blocked",
          payrollRunId: "run_blocked",
          status: "disputed",
          isDisputed: true,
          isArchived: false,
          totalAmount: 42500,
          disputeReason: "Compliance review open.",
        }),
      ]);

      render(<PayrollArchiveCenter />);

      const card = screen.getByTestId("archive-run-card-arc_blocked");
      expect(within(card).getByText("Blocked by dispute")).toBeInTheDocument();
      expect(screen.getByTestId("disputed-warning-banner-arc_blocked")).toHaveTextContent(
        "Disputed — Not Safe to Archive",
      );
      expect(screen.getByTestId("archive-button-disabled-arc_blocked")).toBeDisabled();
      expect(card.textContent).not.toContain("42,500");
    });

    it("shows All Clear when no disputed runs exist in the archive", () => {
      useArchiveStore.getState().setRuns([
        buildRun({ id: "arc_clean", isArchived: true, status: "archived", isDisputed: false }),
      ]);

      render(<PayrollArchiveCenter />);

      expect(screen.getByText("All Clear")).toBeInTheDocument();
      expect(screen.getByText("No active dispute holds")).toBeInTheDocument();
    });
  });
});
