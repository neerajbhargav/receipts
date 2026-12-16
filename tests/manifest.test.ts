import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { main } from "../src/cli.js";
import {
  canonicalJson,
  type Entry,
  generateSigningKeys,
  parseJsonl,
  RunLog,
  verifyRun,
} from "../src/manifest.js";

const keys = generateSigningKeys();
const other = generateSigningKeys();
const shot = new TextEncoder().encode("PNG bytes of the confirmation page");

function sampleRun(): Entry[] {
  const log = new RunLog("apply-run-42");
  log.append(
    "input",
    { job: "https://jobs.example.com/123", resume: "resume-v3.pdf" },
    { at: "2026-12-16T15:00:00Z" },
  );
  log.append(
    "action",
    { tool: "fill", field: "Email", value: "alex@example.com" },
    { at: "2026-12-16T15:00:05Z", replayOffsetMs: 5000 },
  );
  log.append(
    "artifact",
    { step: "confirmation" },
    {
      at: "2026-12-16T15:00:09Z",
      artifacts: [{ name: "confirm.png", bytes: shot }],
      replayOffsetMs: 9000,
    },
  );
  log.append(
    "verdict",
    { verdict: "verified", allowDownstream: true },
    { at: "2026-12-16T15:00:10Z" },
  );
  return log.seal(keys.privateKeyPem, "2026-12-16T15:00:11Z");
}

const reread = (name: string) => (name === "confirm.png" ? shot : null);

describe("signed run manifest", () => {
  it("verifies an intact, sealed run and pins the signer", () => {
    const r = verifyRun(sampleRun(), {
      trustedPublicKeyPem: keys.publicKeyPem,
      readArtifact: reread,
    });
    expect(r).toMatchObject({ ok: true, sealed: true, pinned: true, count: 5, keyId: keys.keyId });
  });

  it("catches an edited entry", () => {
    const run = sampleRun();
    (run[1]?.data as { value: string }).value = "someone@else.com";
    const r = verifyRun(run);
    expect(r.ok).toBe(false);
    expect(r.errors.map((e) => e.reason).join(" ")).toMatch(/edited/);
  });

  it("catches a dropped entry", () => {
    const run = sampleRun();
    run.splice(1, 1);
    expect(verifyRun(run).ok).toBe(false);
  });

  it("catches reordering", () => {
    const run = sampleRun();
    const [first, second] = [run[1], run[2]];
    if (!first || !second) throw new Error("sample run is too short");
    [run[1], run[2]] = [second, first];
    expect(verifyRun(run).ok).toBe(false);
  });

  it("catches a swapped screenshot", () => {
    const r = verifyRun(sampleRun(), {
      readArtifact: () => new TextEncoder().encode("a different picture"),
    });
    expect(r.errors.map((e) => e.reason)).toContain("artifact changed: confirm.png");
  });

  it("rejects a log re-signed by another key when the signer is pinned", () => {
    const log = new RunLog("apply-run-42");
    log.append("input", { job: "x" }, { at: "2026-12-16T15:00:00Z" });
    const forged = log.seal(other.privateKeyPem, "2026-12-16T15:00:01Z");
    const r = verifyRun(forged, { trustedPublicKeyPem: keys.publicKeyPem });
    expect(r.ok).toBe(false);
    expect(r.errors[0]?.reason).toMatch(/different key/);
  });

  it("fails closed on an unsealed log", () => {
    const log = new RunLog("r");
    log.append("output", { status: "submitted" }, { at: "2026-12-16T15:00:00Z" });
    expect(verifyRun(log.list()).errors.at(-1)?.reason).toMatch(/not sealed/);
  });

  it("refuses entries after the seal and timestamps without an offset", () => {
    const run = sampleRun();
    const log = new RunLog("r");
    expect(() => log.append("input", {}, { at: "2026-12-16 15:00:00" })).toThrow(/offset/);
    const head = run[0];
    if (!head) throw new Error("sample run is empty");
    run.push({ ...head, seq: run.length });
    expect(verifyRun(run).ok).toBe(false);
  });

  it("hashes the same data the same way regardless of key order", () => {
    expect(canonicalJson({ b: 1, a: { d: 2, c: [3, { f: 4, e: 5 }] } })).toBe(
      '{"a":{"c":[3,{"e":5,"f":4}],"d":2},"b":1}',
    );
  });

  it("round-trips through JSONL and the verify command", () => {
    const dir = mkdtempSync(join(tmpdir(), "receipts-"));
    try {
      const log = new RunLog("cli-run");
      log.append(
        "artifact",
        { step: "done" },
        { at: "2026-12-16T15:00:00Z", artifacts: [{ name: "confirm.png", bytes: shot }] },
      );
      log.seal(keys.privateKeyPem, "2026-12-16T15:00:01Z");
      writeFileSync(join(dir, "run.jsonl"), log.toJsonl());
      mkdirSync(join(dir, "artifacts"));
      writeFileSync(join(dir, "artifacts", "confirm.png"), shot);
      writeFileSync(join(dir, "signing.pub"), keys.publicKeyPem);
      expect(parseJsonl(readFileSync(join(dir, "run.jsonl"), "utf-8"))).toHaveLength(2);
      expect(main(["verify", join(dir, "run.jsonl"), "--pubkey", join(dir, "signing.pub")])).toBe(
        0,
      );
      writeFileSync(join(dir, "artifacts", "confirm.png"), "tampered");
      expect(main(["verify", join(dir, "run.jsonl")])).toBe(1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
