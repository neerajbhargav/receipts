import { describe, expect, it } from "vitest";

import { parseReplay } from "../src/replay.js";

describe("parseReplay", () => {
  it("normalizes rrweb timestamps into millisecond offsets", () => {
    const ndjson = [
      JSON.stringify({ type: 4, data: { href: "about:blank" }, timestamp: 1_000 }),
      JSON.stringify({ type: 4, data: { href: "https://example.com" }, timestamp: 1_275 }),
    ].join("\n");

    expect(parseReplay(ndjson)).toEqual({
      startedAtMs: 1_000,
      durationMs: 275,
      events: [
        { type: 4, data: { href: "about:blank" }, timestamp: 1_000, offsetMs: 0 },
        { type: 4, data: { href: "https://example.com" }, timestamp: 1_275, offsetMs: 275 },
      ],
    });
  });
});
