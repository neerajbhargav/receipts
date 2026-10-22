import { describe, expect, it } from "vitest";

import { createEvidenceReceipt } from "../src/receipt.js";
import { parseReplay } from "../src/replay.js";

describe("createEvidenceReceipt", () => {
  it("binds a claim to a screenshot hash and exact replay offset", () => {
    const replay = parseReplay(
      [
        JSON.stringify({ type: 4, data: { href: "about:blank" }, timestamp: 1_000 }),
        JSON.stringify({ type: 4, data: { href: "https://example.com" }, timestamp: 1_500 }),
      ].join("\n"),
    );

    const receipt = createEvidenceReceipt({
      claim: {
        id: "claim-example-purpose",
        statement: "Example Domain is reserved for documentation examples.",
      },
      source: {
        url: "https://example.com/",
        title: "Example Domain",
        excerpt: "This domain is for use in documentation examples.",
      },
      observedAtMs: 1_275,
      screenshot: Buffer.from("screenshot"),
      replay,
    });

    expect(receipt).toEqual({
      schemaVersion: 1,
      claim: {
        id: "claim-example-purpose",
        statement: "Example Domain is reserved for documentation examples.",
      },
      evidence: {
        url: "https://example.com/",
        title: "Example Domain",
        excerpt: "This domain is for use in documentation examples.",
        observedAtMs: 1_275,
        replayOffsetMs: 275,
        screenshotSha256: "4441146b0fe1d5c6845af126ba5ce6003ea77d6b4cb04d14114f86a925c5dbca",
      },
    });
  });
});
