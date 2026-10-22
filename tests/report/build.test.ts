import { describe, expect, it } from "vitest";

import { buildReport } from "../../src/report/build.js";

describe("buildReport", () => {
  it("renders a challenged claim with replay-seek evidence controls", () => {
    const html = buildReport({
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
      replayEvents: [
        { type: 4, data: { href: "https://portal.test" }, timestamp: 1_000 },
      ],
    });

    expect(html).toContain("The Appeal That Never Filed");
    expect(html).toContain("CHALLENGED");
    expect(html).toContain("$12,480");
    expect(html).toContain('data-replay-offset="18400"');
    expect(html).toContain("player.goto(offset, false)");
    expect(html).toContain("Status changed");
    expect(html).toContain("Denied");
  });
});
