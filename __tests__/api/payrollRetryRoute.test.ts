import { describe, it, expect } from "vitest";
import { PATCH } from "@/app/api/payroll/[id]/route";
import { NextRequest } from "next/server";

function retry(id: string) {
  const request = new NextRequest(`http://localhost:3000/api/payroll/${id}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ status: "pending" }),
  });
  return PATCH(request, { params: { id } });
}

describe("PATCH /api/payroll/[id] retry eligibility (Issue #1203)", () => {
  it("allows retrying a run that failed reconciliation", async () => {
    const response = await retry("tx_005");
    expect(response.status).toBe(200);
    const json = await response.json();
    expect(json.data.status).toBe("pending");
  });

  it("rejects a run with a blocking failure cause", async () => {
    const response = await retry("tx_004");
    expect(response.status).toBe(409);
    const json = await response.json();
    expect(json.error.code).toBe("RETRY_NOT_ALLOWED");
    expect(json.error.message).toContain("Retry blocked");
  });

  it("rejects a run that already settled", async () => {
    const response = await retry("tx_001");
    expect(response.status).toBe(409);
    const json = await response.json();
    expect(json.error.message).toContain("settlement receipt");
  });
});
