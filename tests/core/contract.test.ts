import { describe, expect, it } from "vitest";

import { evaluateContract } from "../../src/core/contract.js";

const appealSubmittedContract = {
  id: "appeal-submitted",
  subject: "SYN-8842",
  obligations: [
    {
      id: "status-changed",
      description: "Claim status changed to Appeal received",
      fact: "portal.status",
      operator: "equals" as const,
      expected: "appeal_received",
    },
    {
      id: "confirmation-issued",
      description: "Portal issued a confirmation ID",
      fact: "portal.confirmation_id",
      operator: "present" as const,
    },
  ],
};

describe("evaluateContract", () => {
  it("fails closed when required evidence is missing", () => {
    const result = evaluateContract(appealSubmittedContract, [
      {
        fact: "portal.status",
        value: "appeal_received",
        observedAt: "2026-08-31T21:14:03.000Z",
        observationId: "obs-status",
      },
    ]);

    expect(result.verdict).toBe("inconclusive");
    expect(result.obligations).toEqual([
      {
        id: "status-changed",
        status: "satisfied",
        observationId: "obs-status",
      },
      {
        id: "confirmation-issued",
        status: "missing",
      },
    ]);
    expect(result.allowDownstream).toBe(false);
  });

  it("challenges an earlier success when a later authoritative read contradicts it", () => {
    const result = evaluateContract(appealSubmittedContract, [
      {
        fact: "portal.status",
        value: "appeal_received",
        observedAt: "2026-08-31T21:14:03.000Z",
        observationId: "obs-queued",
      },
      {
        fact: "portal.confirmation_id",
        value: "AP-TEMP",
        observedAt: "2026-08-31T21:14:03.000Z",
        observationId: "obs-temp-confirmation",
      },
      {
        fact: "portal.status",
        value: "denied",
        observedAt: "2026-08-31T21:14:12.000Z",
        observationId: "obs-fresh-read",
      },
    ]);

    expect(result.verdict).toBe("challenged");
    expect(result.obligations[0]).toEqual({
      id: "status-changed",
      status: "contradicted",
      observationId: "obs-fresh-read",
    });
    expect(result.allowDownstream).toBe(false);
  });
});
