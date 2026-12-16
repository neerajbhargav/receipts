#!/usr/bin/env node
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { type Entry, generateSigningKeys, parseJsonl, verifyRun } from "./manifest.js";

const USAGE = `receipts: signed, hash-chained proof of what an agent run did

Usage:
  receipts keygen <dir>                                     write signing.key (0600) and signing.pub
  receipts verify <run.jsonl> [--artifacts <dir>] [--pubkey <file>]
                                                            exit 0 only if the log is intact, sealed
                                                            and every artifact matches its hash
  receipts show <run.jsonl> [--report <report.html>]        timeline with replay links

A log is written by RunLog (import { RunLog } from "receipts").`;

function flag(args: string[], name: string): string | undefined {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
}

function readLog(file: string): Entry[] {
  if (!existsSync(file)) throw new Error(`no such file: ${file}`);
  return parseJsonl(readFileSync(file, "utf-8"));
}

export function main(argv: string[]): number {
  const [cmd, target, ...rest] = argv;
  if (!cmd || cmd === "-h" || cmd === "--help") {
    console.log(USAGE);
    return cmd ? 0 : 1;
  }

  if (cmd === "keygen") {
    const dir = resolve(target ?? ".");
    mkdirSync(dir, { recursive: true });
    const keyFile = join(dir, "signing.key");
    if (existsSync(keyFile)) {
      console.error(`refusing to overwrite ${keyFile}`);
      return 1;
    }
    const keys = generateSigningKeys();
    writeFileSync(keyFile, keys.privateKeyPem, { mode: 0o600 });
    chmodSync(keyFile, 0o600);
    writeFileSync(join(dir, "signing.pub"), keys.publicKeyPem);
    console.log(
      `key ${keys.keyId}\nprivate ${keyFile} (keep it off shared disks)\npublic  ${join(dir, "signing.pub")} (give this to whoever verifies)`,
    );
    return 0;
  }

  if (!target) {
    console.error(USAGE);
    return 1;
  }

  if (cmd === "verify") {
    const file = resolve(target);
    const artifacts = flag(rest, "--artifacts") ?? join(dirname(file), "artifacts");
    const pub = flag(rest, "--pubkey");
    const result = verifyRun(readLog(file), {
      ...(pub ? { trustedPublicKeyPem: readFileSync(pub, "utf-8") } : {}),
      readArtifact: (name) => {
        const p = join(artifacts, name);
        return p.startsWith(resolve(artifacts)) && existsSync(p) ? readFileSync(p) : null;
      },
    });
    if (result.ok) {
      console.log(
        `OK  ${result.count} entries, sealed by key ${result.keyId}${result.pinned ? " (pinned)" : " (not pinned: pass --pubkey to trust a signer)"}`,
      );
      return 0;
    }
    console.log(`FAIL ${result.errors.length} problem(s) in ${result.count} entries`);
    for (const e of result.errors) console.log(`  #${e.seq}: ${e.reason}`);
    return 1;
  }

  if (cmd === "show") {
    const report = flag(rest, "--report");
    for (const e of readLog(resolve(target))) {
      const replay =
        e.replayOffsetMs !== undefined ? `  ${report ?? "replay"}#t=${e.replayOffsetMs}` : "";
      const files = e.artifacts?.length ? `  [${e.artifacts.map((a) => a.name).join(", ")}]` : "";
      const summary = e.kind === "seal" ? "signed" : JSON.stringify(e.data).slice(0, 100);
      console.log(
        `${String(e.seq).padStart(3)} ${e.at} ${e.kind.padEnd(11)} ${summary}${files}${replay}`,
      );
    }
    return 0;
  }

  console.error(`unknown command: ${cmd}\n\n${USAGE}`);
  return 1;
}

const invokedDirectly = (() => {
  try {
    return !!process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url);
  } catch {
    return false;
  }
})();
if (invokedDirectly) process.exitCode = main(process.argv.slice(2));
