import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import {
  MIN_CANCELLATION_REASON_LENGTH,
  MAX_CANCELLATION_REASON_LENGTH,
  validatePayrollCancellationReason,
} from "@/lib/payroll/cancellation";
import { cancelPayrollSchema, updatePayrollStatusSchema } from "@/lib/api/validation";
import { CancelPayrollDialog } from "@/components/features/payroll/CancelPayrollDialog";
import type { PayrollRun } from "@/types/models";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

const mockPayrollRun: PayrollRun = {
  id: "run_787",
  companyId: "company_001",
  timestamp: "2026-06-01T00:00:00Z",
  proof: "0xproof",
  employeeIds: ["emp_1", "emp_2"],
  status: "pending",
  totalAmount: 15000,
  employeeCount: 2,
  createdAt: "2026-06-01T00:00:00Z",
};

describe("Issue #787 — Require a reason before cancelling a payroll run", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("validatePayrollCancellationReason", () => {
    it("accepts a supported reason code and redacts private data in notes", () => {
      const result = validatePayrollCancellationReason({
        reasonCode: "CALCULATION_ERROR",
        notes: "Off by $4,500 for alice@example.com",
      });

      expect(result.valid).toBe(true);
      if (result.valid) {
        expect(result.normalizedReason).toContain("[CALCULATION_ERROR] Calculation Error");
        expect(result.normalizedReason).toContain("[REDACTED_AMOUNT]");
        expect(result.normalizedReason).toContain("[REDACTED_EMAIL]");
        expect(result.normalizedReason).not.toContain("$4,500");
        expect(result.normalizedReason).not.toContain("alice@example.com");
      }
    });

    it("rejects missing or whitespace-only reasons", () => {
      const empty = validatePayrollCancellationReason({});
      expect(empty.valid).toBe(false);

      const whitespace = validatePayrollCancellationReason({ reason: "   " });
      expect(whitespace.valid).toBe(false);
    });

    it("rejects OTHER reason code when custom notes are missing or whitespace-only", () => {
      const missingNotes = validatePayrollCancellationReason({
        reasonCode: "OTHER",
        notes: "   ",
      });
      expect(missingNotes.valid).toBe(false);
      if (!missingNotes.valid) {
        expect(missingNotes.field).toBe("notes");
        expect(missingNotes.error).toMatch(/at least 3 characters/i);
      }
    });

    it("enforces exact min and max length boundaries", () => {
      const tooShort = validatePayrollCancellationReason({
        reasonCode: "OTHER",
        notes: "ab",
      });
      expect(tooShort.valid).toBe(false);

      const exactMin = validatePayrollCancellationReason({
        reasonCode: "OTHER",
        notes: "a".repeat(MIN_CANCELLATION_REASON_LENGTH),
      });
      expect(exactMin.valid).toBe(true);

      const exactMax = validatePayrollCancellationReason({
        reasonCode: "OTHER",
        notes: "a".repeat(MAX_CANCELLATION_REASON_LENGTH),
      });
      expect(exactMax.valid).toBe(true);

      const overMax = validatePayrollCancellationReason({
        reasonCode: "OTHER",
        notes: "a".repeat(MAX_CANCELLATION_REASON_LENGTH + 1),
      });
      expect(overMax.valid).toBe(false);
    });
  });

  describe("API validation schemas", () => {
    it("rejects cancelPayrollSchema payload without reason or with whitespace-only reason", () => {
      const missing = cancelPayrollSchema.safeParse({
        status: "cancelled",
        signature: "0xsig",
      });
      expect(missing.success).toBe(false);

      const blank = cancelPayrollSchema.safeParse({
        status: "cancelled",
        reason: "   ",
        signature: "0xsig",
      });
      expect(blank.success).toBe(false);
    });

    it("accepts cancelPayrollSchema payload with valid trimmed reason", () => {
      const valid = cancelPayrollSchema.safeParse({
        status: "cancelled",
        reason: "  Duplicate batch detected  ",
        signature: "0xsig",
      });
      expect(valid.success).toBe(true);
    });

    it("requires cancellationReason when PATCH sets status to cancelled", () => {
      const rejected = updatePayrollStatusSchema.safeParse({
        status: "cancelled",
      });
      expect(rejected.success).toBe(false);

      const accepted = updatePayrollStatusSchema.safeParse({
        status: "cancelled",
        cancellationReason: "Duplicate batch detected",
      });
      expect(accepted.success).toBe(true);
    });
  });

  describe("CancelPayrollDialog", () => {
    it("keeps Cancel Payroll button disabled until a valid reason is provided", () => {
      render(
        <CancelPayrollDialog
          isOpen={true}
          payroll={mockPayrollRun}
          userRole="admin"
          onCancel={vi.fn()}
          onSuccess={vi.fn()}
        />,
      );

      const submitButton = screen.getByRole("button", { name: "Cancel Payroll" });
      expect(submitButton).toBeDisabled();

      const select = screen.getByRole("combobox");
      fireEvent.change(select, { target: { value: "OTHER" } });
      // OTHER requires custom notes of at least 3 chars
      expect(submitButton).toBeDisabled();

      const notes = screen.getByLabelText(/Additional Notes/i);
      fireEvent.change(notes, { target: { value: "ab" } });
      expect(submitButton).toBeDisabled();

      fireEvent.change(notes, { target: { value: "Operational hold requested" } });
      expect(submitButton).not.toBeDisabled();
    });
  });
});
