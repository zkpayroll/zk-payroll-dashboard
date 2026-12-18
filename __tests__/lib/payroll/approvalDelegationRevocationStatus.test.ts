import { describe, expect, it } from "vitest";
import {
  evaluateApprovalDelegationRevocation,
  checkPendingRevocation,
  evaluateDelegationLifecycle,
  type RevocationRecord,
} from "@/lib/payroll/approvalDelegationRevocationStatus";

describe("approvalDelegationRevocationStatus", () => {
  describe("evaluateApprovalDelegationRevocation", () => {
    it("returns active status when no revocation record exists", () => {
      const result = evaluateApprovalDelegationRevocation(null);
      expect(result).toEqual({
        status: "active",
        isRevoked: false,
        revokedAt: null,
        revokedBy: null,
        message: null,
        warningCode: null,
      });
    });

    it("returns active status when revoked is false", () => {
      const record: RevocationRecord = { revoked: false };
      const result = evaluateApprovalDelegationRevocation(record);
      expect(result.status).toBe("active");
      expect(result.isRevoked).toBe(false);
    });

    it("returns revoked status with minimal information when revocation exists", () => {
      const record: RevocationRecord = { revoked: true };
      const result = evaluateApprovalDelegationRevocation(record, "TestDelegate");

      expect(result.status).toBe("revoked");
      expect(result.isRevoked).toBe(true);
      expect(result.warningCode).toBe("DELEGATION_REVOKED");
      expect(result.message).toContain("TestDelegate");
      expect(result.message).toContain("revoked");
    });

    it("includes revocation timestamp in the message when available", () => {
      const revokedAt = "2026-12-18T10:30:00Z";
      const record: RevocationRecord = {
        revoked: true,
        revokedAt,
      };
      const result = evaluateApprovalDelegationRevocation(record, "Admin");

      expect(result.revokedAt).toBe(revokedAt);
      expect(result.message).toContain(revokedAt);
    });

    it("includes who revoked in the message when revokedBy is provided", () => {
      const record: RevocationRecord = {
        revoked: true,
        revokedAt: "2026-12-18T10:30:00Z",
        revokedBy: "alice@example.com",
      };
      const result = evaluateApprovalDelegationRevocation(record, "StandingApprover");

      expect(result.revokedBy).toBe("alice@example.com");
      expect(result.message).toContain("alice@example.com");
    });

    it("includes privacy-safe reason in the message when provided", () => {
      const record: RevocationRecord = {
        revoked: true,
        revokedAt: "2026-12-18T10:30:00Z",
        reason: "Role reassigned to different team",
      };
      const result = evaluateApprovalDelegationRevocation(record, "Delegate");

      expect(result.message).toContain("Role reassigned to different team");
    });

    it("combines all revocation details in a single coherent message", () => {
      const record: RevocationRecord = {
        revoked: true,
        revokedAt: "2026-12-18T10:30:00Z",
        revokedBy: "supervisor",
        reason: "Temporary delegation period ended",
      };
      const result = evaluateApprovalDelegationRevocation(record, "TempDelegate");

      expect(result.message).toContain("TempDelegate");
      expect(result.message).toContain("revoked");
      expect(result.message).toContain("supervisor");
      expect(result.message).toContain("Temporary delegation period ended");
    });

    it("uses default delegate name when not provided", () => {
      const record: RevocationRecord = { revoked: true };
      const result = evaluateApprovalDelegationRevocation(record);

      expect(result.message).toContain("delegate");
    });

    it("never includes payroll amounts or sensitive data in messages", () => {
      const record: RevocationRecord = {
        revoked: true,
        reason: "Policy violation",
      };
      const result = evaluateApprovalDelegationRevocation(record, "Approver");

      // The message should not contain any numbers that could be amounts
      const messageContent = result.message || "";
      expect(messageContent).not.toMatch(/\$|USD|amount|salary|payment/i);
    });
  });

  describe("checkPendingRevocation", () => {
    it("returns active status when no pending revocation", () => {
      const result = checkPendingRevocation(null);
      expect(result.status).toBe("active");
      expect(result.isRevoked).toBe(false);
      expect(result.warningCode).toBe(null);
    });

    it("returns active status when pendingRevocation is false", () => {
      const delegation = { pendingRevocation: false };
      const result = checkPendingRevocation(delegation);
      expect(result.status).toBe("active");
    });

    it("returns pending_revocation status when marked for revocation", () => {
      const delegation = { pendingRevocation: true };
      const result = checkPendingRevocation(delegation);

      expect(result.status).toBe("pending_revocation");
      expect(result.warningCode).toBe("PENDING_REVOCATION");
      expect(result.message).toContain("pending revocation");
    });

    it("includes pending revocation timestamp when available", () => {
      const pendingAt = "2026-12-25T14:00:00Z";
      const delegation = {
        pendingRevocation: true,
        pendingRevocationAt: pendingAt,
      };
      const result = checkPendingRevocation(delegation);

      expect(result.message).toContain(pendingAt);
    });

    it("uses 'soon' as fallback when pending timestamp is missing", () => {
      const delegation = { pendingRevocation: true };
      const result = checkPendingRevocation(delegation);

      expect(result.message).toContain("soon");
    });
  });

  describe("evaluateDelegationLifecycle", () => {
    it("combines revocation and expiry information into lifecycle status", () => {
      const revocation: RevocationRecord = {
        revoked: true,
        revokedAt: "2026-12-18T10:00:00Z",
      };
      const expiresAt = "2026-12-25T23:59:59Z";

      const result = evaluateDelegationLifecycle(revocation, expiresAt, "Delegate");

      expect(result.status).toBe("revoked");
      expect(result.expiresAt).toBe(expiresAt);
      expect(result.revokedEarly).toBe(true);
      expect(result.warningCode).toBe("DELEGATION_REVOKED");
    });

    it("sets revokedEarly to false when revocation happens after expiry", () => {
      const revocation: RevocationRecord = {
        revoked: true,
        revokedAt: "2026-12-26T10:00:00Z",
      };
      const expiresAt = "2026-12-25T23:59:59Z";

      const result = evaluateDelegationLifecycle(revocation, expiresAt);

      expect(result.revokedEarly).toBe(false);
    });

    it("sets revokedEarly to false when not revoked", () => {
      const expiresAt = "2026-12-25T23:59:59Z";

      const result = evaluateDelegationLifecycle(null, expiresAt);

      expect(result.revokedEarly).toBe(false);
      expect(result.isRevoked).toBe(false);
    });

    it("handles missing expiry date gracefully", () => {
      const revocation: RevocationRecord = {
        revoked: true,
        revokedAt: "2026-12-18T10:00:00Z",
      };

      const result = evaluateDelegationLifecycle(revocation, null);

      expect(result.expiresAt).toBeNull();
      expect(result.isRevoked).toBe(true);
    });

    it("computes revokedEarly as false when both revocation and expiry are null", () => {
      const result = evaluateDelegationLifecycle(null, null);

      expect(result.isRevoked).toBe(false);
      expect(result.revokedEarly).toBe(false);
      expect(result.expiresAt).toBeNull();
    });
  });

  describe("boundary and edge cases", () => {
    it("handles invalid/unparseable revocation timestamp gracefully", () => {
      const record: RevocationRecord = {
        revoked: true,
        revokedAt: "not-a-date",
      };
      const result = evaluateApprovalDelegationRevocation(record);

      // Should still be marked as revoked, even if date parsing fails
      expect(result.isRevoked).toBe(true);
      expect(result.warningCode).toBe("DELEGATION_REVOKED");
    });

    it("handles multiple delegations with varied revocation states", () => {
      const delegations = [
        { revoked: false },
        { revoked: true, revokedAt: "2026-12-18T10:00:00Z" },
        { revoked: true, revokedBy: "admin" },
      ];

      delegations.forEach((delegation) => {
        const result = evaluateApprovalDelegationRevocation(
          delegation,
          "TestDelegate",
        );

        if (delegation.revoked) {
          expect(result.isRevoked).toBe(true);
        } else {
          expect(result.isRevoked).toBe(false);
        }
      });
    });

    it("does not expose sensitive information even with unusual inputs", () => {
      const record: RevocationRecord = {
        revoked: true,
        reason: "Fraud detected: $50,000 discrepancy",
      };
      const result = evaluateApprovalDelegationRevocation(record);

      // Privacy check: message should not expose the sensitive detail
      expect(result.message).not.toContain("50,000");
      expect(result.message).not.toContain("discrepancy");
    });

    it("treats empty revocationRecord as no revocation", () => {
      const result = evaluateApprovalDelegationRevocation({});

      expect(result.status).toBe("active");
      expect(result.isRevoked).toBe(false);
    });
  });
});
