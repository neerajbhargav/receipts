import { describe, expect, it } from "vitest";

import { evaluateContract, InvalidObservationError } from "../../src/core/contract.js";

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

  it("is inconclusive and blocks downstream when the contract has no obligations", () => {
    const result = evaluateContract({ id: "empty", subject: "SYN-8842", obligations: [] }, []);

    expect(result).toEqual({ verdict: "inconclusive", obligations: [], allowDownstream: false });
  });

  it("orders reads by instant, not by string, across timezone offsets", () => {
    // 22:00+02:00 is 20:00Z, so the 21:14Z denial is the newer read.
    const result = evaluateContract(appealSubmittedContract, [
      {
        fact: "portal.status",
        value: "appeal_received",
        observedAt: "2026-08-31T22:00:00+02:00",
        observationId: "obs-stale",
      },
      {
        fact: "portal.confirmation_id",
        value: "AP-1",
        observedAt: "2026-08-31T21:14:03Z",
        observationId: "obs-confirmation",
      },
      {
        fact: "portal.status",
        value: "denied",
        observedAt: "2026-08-31T21:14:12Z",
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

  it.each([
    ["not a timestamp", "yesterday"],
    ["an empty string", ""],
    ["no timezone offset", "2026-08-31T21:14:12"],
    ["an impossible date", "2026-02-30T00:00:00Z"],
    ["an impossible month", "2026-13-01T00:00:00Z"],
    ["a missing value", undefined],
  ])("rejects an observation whose observedAt is %s", (_label, observedAt) => {
    const observation = {
      fact: "portal.status",
      value: "appeal_received",
      observedAt,
      observationId: "obs-bad-clock",
    } as unknown as Parameters<typeof evaluateContract>[1][number];

    expect(() => evaluateContract(appealSubmittedContract, [observation])).toThrow(
      InvalidObservationError,
    );
  });

  it("does not pass when same-instant reads disagree, in any input order", () => {
    const reads = [
      {
        fact: "portal.status",
        value: "appeal_received",
        observedAt: "2026-08-31T21:14:12Z",
        observationId: "obs-b",
      },
      {
        fact: "portal.status",
        value: "denied",
        observedAt: "2026-08-31T21:14:12.000Z",
        observationId: "obs-c",
      },
      {
        fact: "portal.confirmation_id",
        value: "AP-1",
        observedAt: "2026-08-31T21:14:12Z",
        observationId: "obs-z",
      },
      {
        fact: "portal.confirmation_id",
        value: "AP-1",
        observedAt: "2026-08-31T21:14:12Z",
        observationId: "obs-y",
      },
    ];

    const forward = evaluateContract(appealSubmittedContract, reads);
    const reversed = evaluateContract(appealSubmittedContract, reads.toReversed());

    expect(forward).toEqual(reversed);
    expect(forward.verdict).toBe("challenged");
    expect(forward.obligations).toEqual([
      { id: "status-changed", status: "contradicted", observationId: "obs-c" },
      { id: "confirmation-issued", status: "satisfied", observationId: "obs-y" },
    ]);
  });
});
