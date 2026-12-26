import { describe, expect, it } from "vitest";
import {
  validateRecipientPaymentPreference,
  validateRecipientPaymentPreferenceStatus,
  validateRecipientPaymentPreferences,
  filterPreferencesWithWarnings,
  getCriticalPreferenceWarnings,
  summarizeRecipientPaymentPreferenceStatuses,
  type RecipientPaymentPreference,
} from "@/lib/payroll/recipientPaymentPreferenceWarnings";

describe("recipientPaymentPreferenceWarnings", () => {
  describe("validateRecipientPaymentPreference", () => {
    it("returns valid status when all preferences are configured correctly", () => {
      const preference: RecipientPaymentPreference = {
        id: "recipient-1",
        label: "Alice",
        preferredAsset: "USDC",
        isVerified: true,
        isActive: true,
        fallbackAsset: "USD",
        settlementSchedule: "standard",
      };

      const result = validateRecipientPaymentPreference(preference, "USDC");

      expect(result.isValid).toBe(true);
      expect(result.warnings.length).toBe(0);
    });

    it("warns when payment preference is unverified", () => {
      const preference: RecipientPaymentPreference = {
        id: "recipient-1",
        label: "Bob",
        preferredAsset: "USDC",
        isVerified: false,
        isActive: true,
      };

      const result = validateRecipientPaymentPreference(preference);

      expect(result.warnings.length).toBeGreaterThan(0);
      const warning = result.warnings.find((w) => w.code === "UNVERIFIED_PREFERENCE");
      expect(warning).toBeDefined();
      expect(warning?.level).toBe("warning");
      expect(warning?.message).toContain("Bob");
      expect(warning?.suggestedAction).toBeDefined();
    });

    it("errors when payment preference is inactive", () => {
      const preference: RecipientPaymentPreference = {
        id: "recipient-2",
        label: "Carol",
        preferredAsset: "USDC",
        isActive: false,
      };

      const result = validateRecipientPaymentPreference(preference);

      expect(result.isValid).toBe(false);
      const error = result.warnings.find((w) => w.code === "INACTIVE_PREFERENCE");
      expect(error?.level).toBe("error");
      expect(error?.message).toContain("Carol");
    });

    it("warns when no fallback asset is configured", () => {
      const preference: RecipientPaymentPreference = {
        id: "recipient-3",
        label: "Dave",
        preferredAsset: "USDC",
        isVerified: true,
        isActive: true,
      };

      const result = validateRecipientPaymentPreference(preference);

      const warning = result.warnings.find((w) => w.code === "MISSING_FALLBACK");
      expect(warning).toBeDefined();
      expect(warning?.level).toBe("info");
    });

    it("warns about non-standard settlement schedules", () => {
      const preference: RecipientPaymentPreference = {
        id: "recipient-4",
        label: "Eve",
        preferredAsset: "USDC",
        isVerified: true,
        isActive: true,
        settlementSchedule: "accelerated",
      };

      const result = validateRecipientPaymentPreference(preference);

      const warning = result.warnings.find((w) => w.code === "NON_STANDARD_SCHEDULE");
      expect(warning).toBeDefined();
      expect(warning?.message).toContain("accelerated");
    });

    it("warns about asset mismatch with company default", () => {
      const preference: RecipientPaymentPreference = {
        id: "recipient-5",
        label: "Frank",
        preferredAsset: "BTC",
        isVerified: true,
        isActive: true,
      };

      const result = validateRecipientPaymentPreference(preference, "USDC");

      const warning = result.warnings.find((w) => w.code === "ASSET_MISMATCH");
      expect(warning).toBeDefined();
      expect(warning?.message).toContain("BTC");
      expect(warning?.message).toContain("USDC");
    });

    it("does not warn about asset mismatch when no company default is provided", () => {
      const preference: RecipientPaymentPreference = {
        id: "recipient-6",
        preferredAsset: "BTC",
        isVerified: true,
        isActive: true,
      };

      const result = validateRecipientPaymentPreference(preference);

      const mismatchWarning = result.warnings.find(
        (w) => w.code === "ASSET_MISMATCH",
      );
      expect(mismatchWarning).toBeUndefined();
    });

    it("combines multiple warnings when multiple issues exist", () => {
      const preference: RecipientPaymentPreference = {
        id: "recipient-7",
        label: "Grace",
        preferredAsset: "BTC",
        isVerified: false,
        isActive: false,
        settlementSchedule: "deferred",
      };

      const result = validateRecipientPaymentPreference(preference, "USDC");

      expect(result.warnings.length).toBeGreaterThanOrEqual(4);
      expect(result.isValid).toBe(false);
    });

    it("uses recipient label in warnings when available, falls back to ID", () => {
      const preferenceWithLabel: RecipientPaymentPreference = {
        id: "recipient-123",
        label: "Charlie",
        preferredAsset: "USDC",
        isActive: false,
      };

      const resultWithLabel = validateRecipientPaymentPreference(
        preferenceWithLabel,
      );
      expect(
        resultWithLabel.warnings
          .find((w) => w.code === "INACTIVE_PREFERENCE")
          ?.message.includes("Charlie"),
      ).toBe(true);

      const preferenceNoLabel: RecipientPaymentPreference = {
        id: "recipient-123",
        preferredAsset: "USDC",
        isActive: false,
      };

      const resultNoLabel = validateRecipientPaymentPreference(preferenceNoLabel);
      expect(
        resultNoLabel.warnings
          .find((w) => w.code === "INACTIVE_PREFERENCE")
          ?.message.includes("recipient-123"),
      ).toBe(true);
    });

    it("includes suggested actions in all warnings", () => {
      const preference: RecipientPaymentPreference = {
        id: "recipient-8",
        preferredAsset: "USDC",
        isVerified: false,
        isActive: false,
      };

      const result = validateRecipientPaymentPreference(preference);

      result.warnings.forEach((warning) => {
        expect(warning.suggestedAction).toBeDefined();
        expect(warning.suggestedAction?.length).toBeGreaterThan(0);
      });
    });

    it("timestamps validation result", () => {
      const preference: RecipientPaymentPreference = {
        id: "recipient-9",
        preferredAsset: "USDC",
        isVerified: true,
        isActive: true,
      };

      const before = new Date().toISOString();
      const result = validateRecipientPaymentPreference(preference);
      const after = new Date().toISOString();

      expect(new Date(result.validatedAt).getTime()).toBeGreaterThanOrEqual(
        new Date(before).getTime(),
      );
      expect(new Date(result.validatedAt).getTime()).toBeLessThanOrEqual(
        new Date(after).getTime(),
      );
    });

    it("does not expose payroll amounts in preference warnings", () => {
      const preference: RecipientPaymentPreference = {
        id: "recipient-10",
        label: "High earner ($250,000/year)",
        preferredAsset: "USDC",
        isActive: false,
        reason: "Income verification failed: $250,000 required",
      };

      const result = validateRecipientPaymentPreference(preference);

      result.warnings.forEach((warning) => {
        expect(warning.message).not.toContain("250");
        expect(warning.message).not.toContain("$");
      });
    });
  });

  describe("validateRecipientPaymentPreferences", () => {
    it("validates multiple recipients in batch", () => {
      const preferences: RecipientPaymentPreference[] = [
        {
          id: "recipient-1",
          preferredAsset: "USDC",
          isVerified: true,
          isActive: true,
        },
        {
          id: "recipient-2",
          preferredAsset: "USDC",
          isActive: false,
        },
        {
          id: "recipient-3",
          preferredAsset: "BTC",
          isVerified: true,
          isActive: true,
        },
      ];

      const results = validateRecipientPaymentPreferences(preferences, "USDC");

      expect(results.length).toBe(3);
      expect(results[0].isValid).toBe(true);
      expect(results[1].isValid).toBe(false);
      expect(results[2].warnings.some((w) => w.code === "ASSET_MISMATCH")).toBe(
        true,
      );
    });

    it("returns empty array when no preferences provided", () => {
      const results = validateRecipientPaymentPreferences([]);
      expect(results.length).toBe(0);
    });

    it("applies company default asset to all validations", () => {
      const preferences: RecipientPaymentPreference[] = [
        { id: "recipient-1", preferredAsset: "BTC" },
        { id: "recipient-2", preferredAsset: "ETH" },
      ];

      const results = validateRecipientPaymentPreferences(
        preferences,
        "USDC",
      );

      results.forEach((result) => {
        const mismatchWarning = result.warnings.find(
          (w) => w.code === "ASSET_MISMATCH",
        );
        expect(mismatchWarning?.message).toContain("USDC");
      });
    });
  });

  describe("filterPreferencesWithWarnings", () => {
    it("returns only validations that have warnings", () => {
      const validations = [
        {
          recipientId: "1",
          isValid: true,
          warnings: [],
          validatedAt: new Date().toISOString(),
        },
        {
          recipientId: "2",
          isValid: false,
          warnings: [
            {
              code: "INACTIVE_PREFERENCE" as const,
              level: "error" as const,
              message: "Inactive",
            },
          ],
          validatedAt: new Date().toISOString(),
        },
        {
          recipientId: "3",
          isValid: true,
          warnings: [
            {
              code: "MISSING_FALLBACK" as const,
              level: "info" as const,
              message: "No fallback",
            },
          ],
          validatedAt: new Date().toISOString(),
        },
      ];

      const filtered = filterPreferencesWithWarnings(validations);

      expect(filtered.length).toBe(2);
      expect(filtered[0].recipientId).toBe("2");
      expect(filtered[1].recipientId).toBe("3");
    });

    it("returns empty array when no validations have warnings", () => {
      const validations = [
        {
          recipientId: "1",
          isValid: true,
          warnings: [],
          validatedAt: new Date().toISOString(),
        },
        {
          recipientId: "2",
          isValid: true,
          warnings: [],
          validatedAt: new Date().toISOString(),
        },
      ];

      const filtered = filterPreferencesWithWarnings(validations);
      expect(filtered.length).toBe(0);
    });
  });

  describe("getCriticalPreferenceWarnings", () => {
    it("returns only validations with error-level warnings", () => {
      const validations = [
        {
          recipientId: "1",
          isValid: false,
          warnings: [
            {
              code: "INACTIVE_PREFERENCE" as const,
              level: "error" as const,
              message: "Inactive",
            },
          ],
          validatedAt: new Date().toISOString(),
        },
        {
          recipientId: "2",
          isValid: true,
          warnings: [
            {
              code: "MISSING_FALLBACK" as const,
              level: "info" as const,
              message: "No fallback",
            },
          ],
          validatedAt: new Date().toISOString(),
        },
        {
          recipientId: "3",
          isValid: false,
          warnings: [
            {
              code: "INACTIVE_PREFERENCE" as const,
              level: "error" as const,
              message: "Inactive",
            },
            {
              code: "MISSING_FALLBACK" as const,
              level: "info" as const,
              message: "No fallback",
            },
          ],
          validatedAt: new Date().toISOString(),
        },
      ];

      const critical = getCriticalPreferenceWarnings(validations);

      expect(critical.length).toBe(2);
      expect(critical[0].recipientId).toBe("1");
      expect(critical[1].recipientId).toBe("3");
    });

    it("returns empty array when no critical errors", () => {
      const validations = [
        {
          recipientId: "1",
          isValid: true,
          warnings: [
            {
              code: "MISSING_FALLBACK" as const,
              level: "info" as const,
              message: "No fallback",
            },
          ],
          validatedAt: new Date().toISOString(),
        },
      ];

      const critical = getCriticalPreferenceWarnings(validations);
      expect(critical.length).toBe(0);
    });
  });

  describe("boundary and edge cases", () => {
    it("handles preferences with no asset specified", () => {
      const preference: RecipientPaymentPreference = {
        id: "recipient-1",
      };

      const result = validateRecipientPaymentPreference(preference, "USDC");

      // Should not error, and should not generate unverified/inactive warnings
      // since there's no asset to verify or activate
      expect(result.warnings.some((w) => w.code === "ASSET_MISMATCH")).toBe(
        false,
      );
    });

    it("handles preferences with all optional fields missing", () => {
      const preference: RecipientPaymentPreference = { id: "minimal-recipient" };

      const result = validateRecipientPaymentPreference(preference);

      expect(result.recipientId).toBe("minimal-recipient");
      expect(Array.isArray(result.warnings)).toBe(true);
    });

    it("does not expose wallet addresses or sensitive identifiers in warnings", () => {
      const preference: RecipientPaymentPreference = {
        id: "CABC123DEF456GHI789JKL012MNO345PQR678STU",
        label: "sensitive-wallet-address@example.com",
        preferredAsset: "USDC",
        isActive: false,
      };

      const result = validateRecipientPaymentPreference(preference);

      result.warnings.forEach((warning) => {
        // Should use label, not the full ID
        expect(warning.message).not.toContain("CABC123");
      });
    });
  });

  describe("recipient payment preference status coverage (#1138)", () => {
    it("falls back to generic Recipient label when label and id contain sensitive patterns", () => {
      const result = validateRecipientPaymentPreference(
        {
          id: "GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN",
          label: "alice@example.com",
          preferredAsset: "USDC",
          isVerified: false,
          isActive: false,
        },
        "XLM",
      );

      expect(result.isValid).toBe(false);
      for (const warning of result.warnings) {
        expect(warning.message).toMatch(/^Recipient/);
        expect(warning.message).not.toContain("alice@example.com");
        expect(warning.message).not.toContain("GAAZI4");
      }
    });

    it("falls back to generic Recipient label for long labels and labels with 4+ consecutive digits", () => {
      const longLabel = validateRecipientPaymentPreference({
        id: "abcdefghijklmnopqrstuvwxyz1234",
        label: "A".repeat(65),
        preferredAsset: "USDC",
        isVerified: false,
      });
      expect(longLabel.warnings[0]?.message).toMatch(/^Recipient/);

      const digitLabel = validateRecipientPaymentPreference({
        id: "r1",
        label: "Employee 1234",
        preferredAsset: "USDC",
        isVerified: false,
      });
      expect(digitLabel.warnings[0]?.message).toMatch(/^r1/);
    });

    it("handles all settlementSchedule values accurately", () => {
      const standard = validateRecipientPaymentPreference(
        {
          id: "sched-1",
          preferredAsset: "USDC",
          fallbackAsset: "XLM",
          isVerified: true,
          isActive: true,
          settlementSchedule: "standard",
        },
        "USDC",
      );
      expect(standard.isValid).toBe(true);
      expect(standard.warnings).toEqual([]);

      for (const schedule of ["accelerated", "deferred", "custom"] as const) {
        const result = validateRecipientPaymentPreference(
          {
            id: `sched-${schedule}`,
            preferredAsset: "USDC",
            fallbackAsset: "XLM",
            isVerified: true,
            isActive: true,
            settlementSchedule: schedule,
          },
          "USDC",
        );
        expect(result.isValid).toBe(true);
        const warning = result.warnings.find((w) => w.code === "NON_STANDARD_SCHEDULE");
        expect(warning?.level).toBe("info");
        expect(warning?.message).toContain(schedule);
      }
    });

    it("treats omitted isVerified and isActive flags as non-blocking", () => {
      const result = validateRecipientPaymentPreference(
        {
          id: "rec-default-flags",
          label: "Jordan",
          preferredAsset: "USDC",
          fallbackAsset: "EURC",
        },
        "USDC",
      );

      expect(result.isValid).toBe(true);
      expect(result.warnings).toEqual([]);
    });

    it("skips asset-dependent checks when preferredAsset is not set", () => {
      const result = validateRecipientPaymentPreference(
        {
          id: "rec-no-asset",
          label: "Taylor",
          isVerified: false,
          isActive: false,
        },
        "USDC",
      );

      expect(result.isValid).toBe(true);
      expect(result.warnings).toEqual([]);
    });

    it("correctly separates warning and critical entries in batch validation", () => {
      const batch = validateRecipientPaymentPreferences(
        [
          {
            id: "ok",
            label: "Ok",
            preferredAsset: "USDC",
            fallbackAsset: "XLM",
            isVerified: true,
            isActive: true,
          },
          {
            id: "warn-only",
            label: "Warn",
            preferredAsset: "USDC",
            fallbackAsset: "XLM",
            isVerified: false,
            isActive: true,
          },
          {
            id: "critical",
            label: "Crit",
            preferredAsset: "USDC",
            fallbackAsset: "XLM",
            isVerified: true,
            isActive: false,
          },
        ],
        "USDC",
      );

      expect(filterPreferencesWithWarnings(batch).map((v) => v.recipientId)).toEqual([
        "warn-only",
        "critical",
      ]);
      expect(getCriticalPreferenceWarnings(batch).map((v) => v.recipientId)).toEqual([
        "critical",
      ]);
    });
  });

  describe("recipient payment preference status validation", () => {
    const FIXED_NOW = Date.parse("2026-12-18T18:00:00.000Z");

    it("resolves active status when explicit status and verification flags are valid", () => {
      const result = validateRecipientPaymentPreferenceStatus(
        {
          id: "recipient-status-1",
          label: "Alice",
          status: "active",
          preferredAsset: "USDC",
          fallbackAsset: "XLM",
          isVerified: true,
          isActive: true,
          verifiedAt: "2026-12-18T17:00:00.000Z",
          settlementSchedule: "standard",
        },
        "USDC",
        FIXED_NOW,
      );

      expect(result.status).toBe("active");
      expect(result.isValid).toBe(true);
      expect(result.warnings).toEqual([]);
    });

    it("rejects suspended and revoked preference statuses", () => {
      const suspended = validateRecipientPaymentPreferenceStatus({
        id: "recipient-status-2",
        label: "Bob",
        status: "suspended",
        preferredAsset: "USDC",
      });
      expect(suspended.status).toBe("suspended");
      expect(suspended.isValid).toBe(false);
      expect(suspended.warnings.some((w) => w.code === "INVALID_PREFERENCE_STATUS")).toBe(true);

      const revoked = validateRecipientPaymentPreferenceStatus({
        id: "recipient-status-3",
        label: "Carol",
        status: "revoked",
        preferredAsset: "USDC",
      });
      expect(revoked.status).toBe("revoked");
      expect(revoked.isValid).toBe(false);
      expect(revoked.warnings.some((w) => w.code === "INVALID_PREFERENCE_STATUS")).toBe(true);
    });

    it("rejects unrecognized status strings and conflicting active flags", () => {
      const unknownStatus = validateRecipientPaymentPreferenceStatus({
        id: "recipient-status-4",
        label: "Dan",
        status: "archived_unknown",
        preferredAsset: "USDC",
      });
      expect(unknownStatus.status).toBe("invalid");
      expect(unknownStatus.isValid).toBe(false);
      expect(unknownStatus.warnings.some((w) => w.code === "INVALID_PREFERENCE_STATUS")).toBe(true);

      const conflicting = validateRecipientPaymentPreferenceStatus({
        id: "recipient-status-5",
        label: "Erin",
        status: "active",
        preferredAsset: "USDC",
        isVerified: false,
      });
      expect(conflicting.status).toBe("invalid");
      expect(conflicting.isValid).toBe(false);
      expect(conflicting.warnings.some((w) => w.code === "INVALID_PREFERENCE_STATUS")).toBe(true);
    });

    it("errors when active preference has missing or blank preferredAsset", () => {
      const missingAsset = validateRecipientPaymentPreferenceStatus({
        id: "recipient-status-6",
        label: "Frank",
        status: "active",
      });
      expect(missingAsset.status).toBe("invalid");
      expect(missingAsset.isValid).toBe(false);
      expect(missingAsset.warnings.some((w) => w.code === "MISSING_PREFERRED_ASSET")).toBe(true);

      const blankAsset = validateRecipientPaymentPreferenceStatus({
        id: "recipient-status-7",
        label: "Grace",
        preferredAsset: "   ",
      });
      expect(blankAsset.status).toBe("invalid");
      expect(blankAsset.isValid).toBe(false);
      expect(blankAsset.warnings.some((w) => w.code === "MISSING_PREFERRED_ASSET")).toBe(true);
    });

    it("warns when fallback asset matches primary preferred asset", () => {
      const duplicateFallback = validateRecipientPaymentPreferenceStatus({
        id: "recipient-status-8",
        label: "Heidi",
        preferredAsset: "USDC",
        fallbackAsset: "usdc",
        isVerified: true,
        isActive: true,
      });

      expect(duplicateFallback.isValid).toBe(true);
      expect(duplicateFallback.warnings.some((w) => w.code === "DUPLICATE_FALLBACK_ASSET")).toBe(true);
    });

    it("rejects malformed or future verification timestamps and unknown schedules", () => {
      const futureVerifiedAt = validateRecipientPaymentPreferenceStatus(
        {
          id: "recipient-status-9",
          label: "Ivan",
          preferredAsset: "USDC",
          isVerified: true,
          isActive: true,
          verifiedAt: "2026-12-18T19:00:00.000Z",
          settlementSchedule: "invalid_schedule" as unknown as "standard",
        },
        "USDC",
        FIXED_NOW,
      );

      expect(futureVerifiedAt.status).toBe("invalid");
      expect(futureVerifiedAt.isValid).toBe(false);
      expect(futureVerifiedAt.warnings.map((w) => w.code)).toContain("INVALID_VERIFICATION_TIMESTAMP");
      expect(futureVerifiedAt.warnings.map((w) => w.code)).toContain("INVALID_SETTLEMENT_SCHEDULE");
    });

    it("handles null or missing id preference records safely", () => {
      const malformed = validateRecipientPaymentPreferenceStatus(
        { id: "   " },
        "USDC",
        FIXED_NOW,
      );

      expect(malformed.status).toBe("invalid");
      expect(malformed.isValid).toBe(false);
      expect(malformed.warnings[0]?.code).toBe("INVALID_PREFERENCE_INPUT");
    });

    it("summarizes validation statuses without leaking sensitive metadata", () => {
      const validations = validateRecipientPaymentPreferences(
        [
          {
            id: "r1",
            label: "Alice",
            status: "active",
            preferredAsset: "USDC",
            fallbackAsset: "XLM",
            isVerified: true,
            isActive: true,
          },
          {
            id: "r2",
            label: "Bob",
            status: "pending_verification",
            preferredAsset: "USDC",
          },
          {
            id: "r3",
            label: "Carol",
            status: "revoked",
            preferredAsset: "USDC",
          },
        ],
        "USDC",
        FIXED_NOW,
      );

      const summary = summarizeRecipientPaymentPreferenceStatuses(validations);
      expect(summary.total).toBe(3);
      expect(summary.validCount).toBe(1);
      expect(summary.warningCount).toBe(1);
      expect(summary.blockedCount).toBe(1);
      expect(summary.byStatus.active).toBe(1);
      expect(summary.byStatus.pending_verification).toBe(1);
      expect(summary.byStatus.revoked).toBe(1);
      expect(summary.summaryMessage).toContain("1 recipient payment preference blocked");
    });
  });

  describe("unsupported preferred asset (#1136)", () => {
    it("blocks a preferred asset outside the supported allowlist", () => {
      const result = validateRecipientPaymentPreference({
        id: "recipient-unsupported",
        preferredAsset: "DOGE",
        isVerified: true,
        isActive: true,
        fallbackAsset: "USDC",
      });
      const warning = result.warnings.find((w) => w.code === "UNSUPPORTED_PREFERRED_ASSET");
      expect(warning?.level).toBe("error");
      expect(warning?.message).toContain("USDC, XLM, EURC");
      expect(warning?.message).not.toContain("DOGE");
      expect(result.isValid).toBe(false);
      expect(result.status).toBe("invalid");
    });

    it("accepts supported assets regardless of case and spacing", () => {
      const result = validateRecipientPaymentPreference({
        id: "recipient-supported",
        preferredAsset: " eurc ",
        isVerified: true,
        isActive: true,
        fallbackAsset: "USDC",
      });
      expect(result.warnings.some((w) => w.code === "UNSUPPORTED_PREFERRED_ASSET")).toBe(false);
      expect(result.status).toBe("active");
    });

    it("does not check the allowlist when no preferred asset is set", () => {
      const result = validateRecipientPaymentPreference({ id: "recipient-none" });
      expect(result.warnings.some((w) => w.code === "UNSUPPORTED_PREFERRED_ASSET")).toBe(false);
    });
  });
});
