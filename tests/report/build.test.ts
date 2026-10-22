import { describe, expect, it } from "vitest";

import { buildReport, type ReportInput } from "../../src/report/build.js";

const challengedInput: ReportInput = {
  runId: "run-syn-8842",
  title: "The Appeal That Never Filed",
  subject: "SYN-8842",
  assertedClaim: "Appeal submitted successfully",
  amountUsd: 12_480,
  confidence: 0.99,
  verdict: "challenged",
  recommendation: "Block downstream ledger update and retry",
  obligations: [
    {
      id: "status-changed",
      label: "Status changed",
      status: "contradicted",
      observed: "Denied",
      replayOffsetMs: 18_400,
    },
  ],
  replayEvents: [{ type: 4, data: { href: "https://portal.test" }, timestamp: 1_000 }],
};

describe("buildReport", () => {
  it("renders a challenged claim with replay-seek evidence controls", () => {
    const html = buildReport(challengedInput);

    expect(html).toContain("The Appeal That Never Filed");
    expect(html).toContain("CHALLENGED");
    expect(html).toContain("OUTCOME GATE / BLOCKED");
    expect(html).toContain("$12,480");
    expect(html).toContain('data-replay-offset="18400"');
    expect(html).toContain("player.goto(offset, false)");
    expect(html).toContain("Status changed");
    expect(html).toContain("Denied");
  });

  it("labels a verified outcome as passing the gate, never as blocked", () => {
    const html = buildReport({
      ...challengedInput,
      assertedClaim: "Invoice INV-77 marked paid",
      verdict: "verified",
      recommendation: "Allow the ledger update",
      obligations: [{ id: "paid", label: "Invoice status is Paid", status: "satisfied" }],
    });

    expect(html).toContain("OUTCOME GATE / OPEN");
    expect(html).not.toContain("BLOCKED");
    expect(html).not.toContain("submitted");
    expect(html).not.toContain("failure");
  });

  it("holds an inconclusive outcome at the gate", () => {
    const html = buildReport({ ...challengedInput, verdict: "inconclusive" });

    expect(html).toContain("OUTCOME GATE / BLOCKED");
    expect(html).toContain("INCONCLUSIVE");
  });

  it("is self-contained: the replay player is inlined, nothing loads from the network", () => {
    const html = buildReport(challengedInput);

    expect(html).not.toMatch(/<script[^>]*\ssrc=/);
    expect(html).not.toMatch(/<link[^>]*\shref=/);
    expect(html).not.toContain("cdn.jsdelivr.net");
    expect(html).toContain('g["rrwebPlayer"]');
    expect(html).toContain(".rr-player");
  });
});
