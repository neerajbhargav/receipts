import { createHash } from "node:crypto";

import type { ParsedReplay } from "./replay.js";

export interface Claim {
  id: string;
  statement: string;
}

export interface EvidenceSource {
  url: string;
  title: string;
  excerpt: string;
}

export interface EvidenceReceipt {
  schemaVersion: 1;
  claim: Claim;
  evidence: EvidenceSource & {
    observedAtMs: number;
    replayOffsetMs: number;
    screenshotSha256: string;
  };
}

export interface CreateEvidenceReceiptInput {
  claim: Claim;
  source: EvidenceSource;
  observedAtMs: number;
  screenshot: Uint8Array;
  replay: ParsedReplay;
}

export function createEvidenceReceipt(input: CreateEvidenceReceiptInput): EvidenceReceipt {
  return {
    schemaVersion: 1,
    claim: input.claim,
    evidence: {
      ...input.source,
      observedAtMs: input.observedAtMs,
      replayOffsetMs: input.observedAtMs - input.replay.startedAtMs,
      screenshotSha256: createHash("sha256").update(input.screenshot).digest("hex"),
    },
  };
}
