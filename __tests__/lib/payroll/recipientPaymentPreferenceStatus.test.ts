import { describe, expect, it } from "vitest";
import {
  MOCK_RECIPIENT_PAYMENT_PREFERENCES,
  deriveRecipientPaymentPreferenceStatus,
  deriveRecipientPaymentPreferenceStatuses,
  summarizeRecipientPaymentPreferenceStatuses,
} from "@/lib/payroll/recipientPaymentPreferenceStatus";
import type { RecipientPaymentPreference } from "@/lib/payroll/recipientPaymentPreferenceWarnings";

const configured: RecipientPaymentPreference = {
  id: "recipient-1",
  label: "Team lead",
  preferredAsset: "USDC",
  isVerified: true,
  isActive: true,
  fallbackAsset: "XLM",
  settlementSchedule: "standard",
};

describe("recipientPaymentPreferenceStatus (#1136)", () => {
  describe("deriveRecipientPaymentPreferenceStatus — success", () => {
    it("reports configured for an active, verified, supported preference", () => {
      const s = deriveRecipientPaymentPreferenceStatus(configured, { companyDefaultAsset: "USDC" });
      expect(s).toMatchObject({
        recipientId: "recipient-1",
        recipientLabel: "Team lead",
        status: "configured",
        label: "Configured",
        tone: "success",
        suggestedAction: null,
        blocksPayment: false,
        notes: [],
      });
    });

    it("normalizes the preferred asset code", () => {
      expect(
        deriveRecipientPaymentPreferenceStatus({ ...configured, preferredAsset: " usdc " }).status,
      ).toBe("configured");
    });

    it("keeps informational notes from the warnings module", () => {
      const s = deriveRecipientPaymentPreferenceStatus(
        { ...configured, preferredAsset: "EURC", fallbackAsset: undefined, settlementSchedule: "deferred" },
        { companyDefaultAsset: "USDC" },
      );
      expect(s.status).toBe("configured");
      expect(s.notes).toEqual(["MISSING_FALLBACK", "NON_STANDARD_SCHEDULE", "ASSET_MISMATCH"]);
    });
  });

  describe("deriveRecipientPaymentPreferenceStatus — failures", () => {
    it("reports unverified when verification is false or unknown, without blocking", () => {
      for (const isVerified of [false, undefined]) {
        const s = deriveRecipientPaymentPreferenceStatus({ ...configured, isVerified });
        expect(s.status).toBe("unverified");
        expect(s.tone).toBe("warning");
        expect(s.blocksPayment).toBe(false);
      }
    });

    it("reports inactive and blocks payment", () => {
      const s = deriveRecipientPaymentPreferenceStatus({ ...configured, isActive: false });
      expect(s.status).toBe("inactive");
      expect(s.tone).toBe("error");
      expect(s.blocksPayment).toBe(true);
    });

    it("treats an unknown isActive as active", () => {
      expect(
        deriveRecipientPaymentPreferenceStatus({ ...configured, isActive: undefined }).status,
      ).toBe("configured");
    });

    it("reports unsupported assets and lists the supported ones", () => {
      const s = deriveRecipientPaymentPreferenceStatus({ ...configured, preferredAsset: "DOGE" });
      expect(s.status).toBe("unsupported_asset");
      expect(s.blocksPayment).toBe(true);
      expect(s.message).toContain("USDC, XLM, EURC");
      expect(s.message).not.toContain("DOGE");
    });

    it("reports missing as a warning when a company default exists", () => {
      const s = deriveRecipientPaymentPreferenceStatus(
        { id: "recipient-2", preferredAsset: "  " },
        { companyDefaultAsset: "USDC" },
      );
      expect(s.status).toBe("missing");
      expect(s.label).toBe("Not set");
      expect(s.tone).toBe("warning");
      expect(s.blocksPayment).toBe(false);
      expect(s.notes).toEqual([]);
    });

    it("reports missing as blocking without a company default", () => {
      for (const companyDefaultAsset of [undefined, null, " "]) {
        const s = deriveRecipientPaymentPreferenceStatus({ id: "recipient-2" }, { companyDefaultAsset });
        expect(s.status).toBe("missing");
        expect(s.tone).toBe("error");
        expect(s.blocksPayment).toBe(true);
      }
    });

    it.each([
      ["null", null],
      ["undefined", undefined],
      ["a string", "recipient-1"],
      ["an array", [configured]],
      ["a missing id", { preferredAsset: "USDC" }],
      ["a blank id", { id: "  ", preferredAsset: "USDC" }],
      ["a numeric asset", { id: "r", preferredAsset: 7 }],
      ["a string isVerified", { id: "r", preferredAsset: "USDC", isVerified: "yes" }],
      ["an unknown schedule", { id: "r", preferredAsset: "USDC", settlementSchedule: "weekly" }],
    ])("reports unavailable for %s", (_name, raw) => {
      const s = deriveRecipientPaymentPreferenceStatus(raw);
      expect(s.status).toBe("unavailable");
      expect(s.tone).toBe("neutral");
      expect(s.recipientId).toBeNull();
      expect(s.recipientLabel).toBe("Recipient");
      expect(s.blocksPayment).toBe(true);
    });
  });

  describe("priority", () => {
    it("prefers inactive over unsupported and unverified", () => {
      const s = deriveRecipientPaymentPreferenceStatus({
        id: "r",
        preferredAsset: "DOGE",
        isActive: false,
        isVerified: false,
      });
      expect(s.status).toBe("inactive");
    });

    it("prefers unsupported over unverified", () => {
      const s = deriveRecipientPaymentPreferenceStatus({ id: "r", preferredAsset: "DOGE", isVerified: false });
      expect(s.status).toBe("unsupported_asset");
    });

    it("prefers missing over inactive", () => {
      const s = deriveRecipientPaymentPreferenceStatus({ id: "r", isActive: false });
      expect(s.status).toBe("missing");
    });
  });

  describe("privacy", () => {
    it("never puts the label, id or a wallet address into messages", () => {
      const address = "GDQP2KPQGKIHYJGXNUIYOMHARUARCA7DJT5FO2FFOOKY3B2WSQHG4W37";
      const inputs = [
        { ...configured, id: address, label: "alice@example.com" },
        { ...configured, id: address, label: "Alice", isActive: false },
        { ...configured, id: address, label: "Alice", preferredAsset: "DOGE" },
        { id: address, label: "Alice" },
      ];
      for (const input of inputs) {
        const s = deriveRecipientPaymentPreferenceStatus(input);
        expect(`${s.message} ${s.suggestedAction ?? ""}`).not.toMatch(/Alice|alice|GDQP/);
      }
    });

    it("falls back to a generic label for unsafe labels and address-like ids", () => {
      const s = deriveRecipientPaymentPreferenceStatus({
        ...configured,
        id: "GDQP2KPQGKIHYJGXNUIYOMHARUARCA7DJT5FO2FFOOKY3B2WSQHG4W37",
        label: "acct 123456789",
      });
      expect(s.recipientLabel).toBe("Recipient");
    });

    it("does not mutate its input", () => {
      const input = Object.freeze({ ...configured, preferredAsset: " usdc " });
      deriveRecipientPaymentPreferenceStatus(input);
      expect(input.preferredAsset).toBe(" usdc ");
    });
  });

  describe("lists and summary", () => {
    it("returns an empty list for non-array input", () => {
      expect(deriveRecipientPaymentPreferenceStatuses(null)).toEqual([]);
      expect(deriveRecipientPaymentPreferenceStatuses({})).toEqual([]);
    });

    it("counts statuses and blocking recipients", () => {
      const statuses = deriveRecipientPaymentPreferenceStatuses(MOCK_RECIPIENT_PAYMENT_PREFERENCES, {
        companyDefaultAsset: "USDC",
      });
      const summary = summarizeRecipientPaymentPreferenceStatuses(statuses);
      expect(summary.total).toBe(5);
      expect(summary.counts).toEqual({
        configured: 2,
        unverified: 1,
        inactive: 1,
        missing: 1,
        unsupported_asset: 0,
        unavailable: 0,
      });
      expect(summary.blockingCount).toBe(1);
      expect(summary.readyForPayroll).toBe(false);
    });

    it("is ready only with at least one recipient and none blocked", () => {
      expect(summarizeRecipientPaymentPreferenceStatuses([]).readyForPayroll).toBe(false);
      const ok = deriveRecipientPaymentPreferenceStatuses([configured, { ...configured, id: "r2", isVerified: false }]);
      expect(summarizeRecipientPaymentPreferenceStatuses(ok).readyForPayroll).toBe(true);
    });
  });
});
