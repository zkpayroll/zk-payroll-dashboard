import { describe, expect, it } from "vitest";
import {
  validateRecipientPaymentPreference,
  validateRecipientPaymentPreferences,
  filterPreferencesWithWarnings,
  getCriticalPreferenceWarnings,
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
});
