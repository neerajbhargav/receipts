import {
  createHash,
  createPublicKey,
  generateKeyPairSync,
  type KeyObject,
  sign,
  verify as verifySig,
} from "node:crypto";

/**
 * Signed run manifest: an append-only, hash-chained log of what an agent run saw and did
 * (inputs, actions, observations, screenshots, outputs, the gate's verdict), sealed with an
 * Ed25519 signature. Anyone holding the log, the artifacts and the public key can check that
 * nothing was edited, dropped, reordered or swapped after the run.
 */

export type EntryKind =
  | "input"
  | "action"
  | "observation"
  | "artifact"
  | "output"
  | "verdict"
  | "seal";

export interface ArtifactRef {
  /** File name, relative to the run's artifact folder. */
  name: string;
  sha256: string;
  size: number;
}

export interface Entry {
  v: 1;
  seq: number;
  /** ISO 8601 with an explicit offset. */
  at: string;
  kind: EntryKind;
  data: unknown;
  artifacts?: ArtifactRef[];
  /** Milliseconds into the session replay where this entry happened. */
  replayOffsetMs?: number;
  /** Hash of the previous entry; null for the first. */
  prev: string | null;
  /** sha256 of the canonical JSON of every other field (and of `signature` excluded). */
  hash: string;
  /** Seal only: base64 Ed25519 signature over the seal's hash. */
  signature?: string;
}

export interface SealData {
  runId: string;
  count: number;
  head: string | null;
  publicKey: string;
  keyId: string;
}

const sha256 = (data: string | Uint8Array) => createHash("sha256").update(data).digest("hex");

/** JSON with object keys sorted at every level. Rejects values JSON cannot round-trip. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value === "boolean" || typeof value === "string")
    return JSON.stringify(value);
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new TypeError("non-finite numbers cannot be signed");
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (typeof value === "object") {
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj)
      .filter((k) => obj[k] !== undefined)
      .sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(",")}}`;
  }
  throw new TypeError(`cannot sign a value of type ${typeof value}`);
}

function entryHash(e: Omit<Entry, "hash" | "signature">): string {
  return sha256(canonicalJson(e));
}

export function keyIdOf(publicKeyB64: string): string {
  return sha256(Buffer.from(publicKeyB64, "base64")).slice(0, 16);
}

export function generateSigningKeys(): {
  privateKeyPem: string;
  publicKeyPem: string;
  keyId: string;
} {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const spki = publicKey.export({ type: "spki", format: "der" }).toString("base64");
  return {
    privateKeyPem: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
    publicKeyPem: publicKey.export({ type: "spki", format: "pem" }).toString(),
    keyId: keyIdOf(spki),
  };
}

const OFFSET_RE = /(Z|[+-]\d{2}:\d{2})$/;

export interface AppendOptions {
  artifacts?: { name: string; bytes: Uint8Array }[];
  replayOffsetMs?: number;
  at?: string;
}

export class RunLog {
  readonly runId: string;
  private readonly entries: Entry[] = [];
  private sealed = false;

  constructor(runId: string) {
    if (!runId) throw new TypeError("runId is required");
    this.runId = runId;
  }

  append(kind: Exclude<EntryKind, "seal">, data: unknown, opts: AppendOptions = {}): Entry {
    if (this.sealed) throw new Error("this run is sealed; start a new log");
    const at = opts.at ?? new Date().toISOString();
    if (!OFFSET_RE.test(at) || Number.isNaN(Date.parse(at)))
      throw new TypeError(`timestamp needs an explicit offset: ${at}`);
    const last = this.entries.at(-1);
    const base: Omit<Entry, "hash"> = {
      v: 1,
      seq: this.entries.length,
      at,
      kind,
      data,
      prev: last ? last.hash : null,
      ...(opts.artifacts?.length
        ? {
            artifacts: opts.artifacts.map((a) => ({
              name: a.name,
              sha256: sha256(a.bytes),
              size: a.bytes.byteLength,
            })),
          }
        : {}),
      ...(opts.replayOffsetMs !== undefined ? { replayOffsetMs: opts.replayOffsetMs } : {}),
    };
    const entry: Entry = { ...base, hash: entryHash(base) };
    this.entries.push(entry);
    return entry;
  }

  /** Close the log with an Ed25519 signature. Nothing can be appended afterwards. */
  seal(privateKeyPem: string, at = new Date().toISOString()): Entry[] {
    if (this.sealed) throw new Error("already sealed");
    const pub = createPublicKey(privateKeyPem)
      .export({ type: "spki", format: "der" })
      .toString("base64");
    const last = this.entries.at(-1);
    const data: SealData = {
      runId: this.runId,
      count: this.entries.length,
      head: last ? last.hash : null,
      publicKey: pub,
      keyId: keyIdOf(pub),
    };
    const base: Omit<Entry, "hash"> = {
      v: 1,
      seq: this.entries.length,
      at,
      kind: "seal",
      data,
      prev: data.head,
    };
    const hash = entryHash(base);
    const signature = sign(null, Buffer.from(hash, "hex"), privateKeyPem).toString("base64");
    this.entries.push({ ...base, hash, signature });
    this.sealed = true;
    return [...this.entries];
  }

  toJsonl(): string {
    return `${this.entries.map((e) => JSON.stringify(e)).join("\n")}\n`;
  }

  list(): Entry[] {
    return [...this.entries];
  }
}

export function parseJsonl(text: string): Entry[] {
  return text
    .split("\n")
    .filter((l) => l.trim())
    .map((l, i) => {
      try {
        return JSON.parse(l) as Entry;
      } catch {
        throw new SyntaxError(`line ${i + 1} is not valid JSON`);
      }
    });
}

export interface VerifyOptions {
  /** Pin the signer: a PEM public key the seal must match. Without it, the embedded key is reported but not trusted. */
  trustedPublicKeyPem?: string;
  /** Read an artifact's bytes by name to check its hash. Omit to skip artifact checks. */
  readArtifact?: (name: string) => Uint8Array | null;
}

export interface VerifyResult {
  ok: boolean;
  sealed: boolean;
  keyId: string | null;
  pinned: boolean;
  count: number;
  errors: { seq: number; reason: string }[];
}

export function verifyRun(entries: Entry[], opts: VerifyOptions = {}): VerifyResult {
  const errors: VerifyResult["errors"] = [];
  let prev: string | null = null;
  let lastAt = Number.NEGATIVE_INFINITY;
  let keyId: string | null = null;
  let pinned = false;
  let sealed = false;

  entries.forEach((e, i) => {
    const fail = (reason: string) =>
      errors.push({ seq: typeof e.seq === "number" ? e.seq : i, reason });
    if (e.v !== 1) fail(`unknown version ${String(e.v)}`);
    if (e.seq !== i)
      fail(`sequence number ${e.seq} at position ${i} (entry dropped, added or reordered)`);
    if (e.prev !== prev) fail("previous-hash link broken (entry dropped, added or reordered)");
    const { hash, signature, ...rest } = e;
    let recomputed = "";
    try {
      recomputed = entryHash(rest);
    } catch (err) {
      fail(`cannot hash entry: ${(err as Error).message}`);
    }
    if (recomputed && recomputed !== hash) fail("content does not match its hash (entry edited)");
    const t = Date.parse(e.at);
    if (!OFFSET_RE.test(e.at ?? "") || Number.isNaN(t))
      fail(`timestamp without an explicit offset: ${e.at}`);
    else if (t < lastAt) fail("timestamp goes backwards");
    else lastAt = t;

    if (e.kind === "seal") {
      if (i !== entries.length - 1)
        fail("seal is not the last entry (entries appended after sealing)");
      const d = e.data as SealData;
      if (d.count !== i) fail(`seal counts ${d.count} entries, log has ${i}`);
      if (d.head !== prev) fail("seal head does not match the last entry");
      try {
        const key: KeyObject = createPublicKey({
          key: Buffer.from(d.publicKey, "base64"),
          format: "der",
          type: "spki",
        });
        if (
          !signature ||
          !verifySig(null, Buffer.from(hash, "hex"), key, Buffer.from(signature, "base64"))
        )
          fail("signature does not verify");
        keyId = keyIdOf(d.publicKey);
        if (d.keyId !== keyId) fail("seal keyId does not match its public key");
        if (opts.trustedPublicKeyPem) {
          const trusted = createPublicKey(opts.trustedPublicKeyPem)
            .export({ type: "spki", format: "der" })
            .toString("base64");
          if (trusted !== d.publicKey) fail("signed by a different key than the pinned one");
          else pinned = true;
        }
        sealed = true;
      } catch (err) {
        fail(`bad seal: ${(err as Error).message}`);
      }
    }

    if (opts.readArtifact) {
      for (const a of e.artifacts ?? []) {
        const bytes = opts.readArtifact(a.name);
        if (!bytes) fail(`artifact missing: ${a.name}`);
        else if (sha256(bytes) !== a.sha256 || bytes.byteLength !== a.size)
          fail(`artifact changed: ${a.name}`);
      }
    }
    prev = hash;
  });

  if (!entries.length) errors.push({ seq: 0, reason: "empty log" });
  else if (!sealed && !errors.some((x) => x.reason.startsWith("bad seal")))
    errors.push({ seq: entries.length, reason: "not sealed: an unsigned log proves nothing" });
  return { ok: errors.length === 0, sealed, keyId, pinned, count: entries.length, errors };
}
