# Receipts

An outcome gate for computer-use agents: a claimed result cannot reach a downstream system until fresh evidence satisfies a typed contract.

[![CI](https://github.com/neerajbhargav/receipts/actions/workflows/ci.yml/badge.svg)](https://github.com/neerajbhargav/receipts/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Status: early prototype. A TypeScript library and a small CLI with tests. No agent integration and no measured accuracy numbers yet.

## The problem

Agents report "done" when the system state says otherwise. An agent says "appeal submitted", and a fresh read of the portal says "denied". If a ledger or a CRM acts on the agent's claim, the error spreads. Receipts sits between the claim and the downstream write. A success contract says what must be true. Fresh observations are checked against it. Every verdict points at its evidence.

## What works today

| Piece | File | What it does |
|---|---|---|
| Contract gate | `src/core/contract.ts` | `evaluateContract` checks a success contract against observations. It returns `verified`, `challenged` or `inconclusive`, and `allowDownstream` is true only for `verified`. |
| Evidence receipt | `src/receipt.ts` | `createEvidenceReceipt` binds a claim to its source URL, title, excerpt, the sha256 of a screenshot and an offset into the session replay. |
| Replay parser | `src/replay.ts` | `parseReplay` turns an rrweb NDJSON recording into events with millisecond offsets. |
| Signed run manifest | `src/manifest.ts` | `RunLog` appends inputs, actions, observations, artifacts (sha256 and size), outputs and the verdict as a hash chain, then `seal` signs the head with Ed25519 (`node:crypto`). `verifyRun` recomputes every hash and link and checks the signature, an optional pinned signer and every artifact's bytes. It fails closed: an unsealed or empty log is not proof. |
| CLI | `src/cli.ts` | `receipts keygen <dir>`, `receipts verify <run.jsonl> [--artifacts dir] [--pubkey file]` (exit 1 on any tampering), `receipts show <run.jsonl> [--report report.html]` (timeline with `#t=` replay links). |
| Report | `src/report/build.ts` | `buildReport` writes one HTML file. Each obligation has a seek button that moves the replay to the moment of its evidence. The rrweb player is inlined, so the file makes no network requests. |

The gate fails closed:

- A contract with no obligations is `inconclusive`. An empty contract proves nothing.
- For each fact, the latest read wins. Reads are ranked by parsed instant, not by string, so `22:00+02:00` is older than `21:14Z`.
- A timestamp needs an explicit offset (`Z` or `+hh:mm`). An invalid, offset-free or missing `observedAt` throws `InvalidObservationError`.
- If reads of a fact at the same instant disagree, the obligation is `contradicted`. Input order never decides.

## Results

None yet. The evaluation under "Planned" will produce the first numbers. This README will quote only numbers from a committed results file, with n.

## Quickstart

Requires Node 24.

```sh
npm ci
npm test
```

Expected last lines: `Test Files  5 passed (5)` and `Tests  27 passed (27)`.

Use the gate from TypeScript:

```ts
import { evaluateContract, type SuccessContract } from "./src/core/contract.js";

const contract: SuccessContract = {
  id: "appeal-submitted",
  subject: "SYN-8842",
  obligations: [
    {
      id: "status",
      description: "Claim status is Appeal received",
      fact: "portal.status",
      operator: "equals",
      expected: "appeal_received",
    },
    {
      id: "confirmation",
      description: "Portal issued a confirmation ID",
      fact: "portal.confirmation_id",
      operator: "present",
    },
  ],
};

const result = evaluateContract(contract, [
  { fact: "portal.status", value: "appeal_received", observedAt: "2026-08-31T21:14:03Z", observationId: "obs-agent" },
  { fact: "portal.confirmation_id", value: "AP-TEMP", observedAt: "2026-08-31T21:14:03Z", observationId: "obs-agent-id" },
  { fact: "portal.status", value: "denied", observedAt: "2026-08-31T21:14:12Z", observationId: "obs-fresh" },
]);

// result.verdict === "challenged", result.allowDownstream === false
// result.obligations[0] is { id: "status", status: "contradicted", observationId: "obs-fresh" }
```

## Signed run manifest

```ts
import { RunLog, verifyRun } from "@neerajbhargav/receipts";

const log = new RunLog("apply-run-42");
log.append("input", { job: "https://jobs.example.com/123" });
log.append("action", { tool: "fill", field: "Email" }, { replayOffsetMs: 5000 });
log.append("artifact", { step: "confirmation" }, { artifacts: [{ name: "confirm.png", bytes: png }], replayOffsetMs: 9000 });
log.append("verdict", evaluateContract(contract, observations));
log.seal(privateKeyPem);                     // nothing can be appended after this
writeFileSync("run.jsonl", log.toJsonl());
```

```sh
receipts verify run.jsonl --artifacts ./artifacts --pubkey signing.pub
# OK  5 entries, sealed by key 246fac69e9df93dd (pinned)
```

Edit a value, drop or reorder an entry, swap a screenshot, append after the seal or re-sign with another key, and `verify` names the entry and exits 1.

## Using it as proof for job-application agents

An agent that submits job applications (for example cronjobs, a self-hosted auto-apply app) has the same problem as the claims portal: "submitted" is a claim. A run could:

1. Log the posting URL, the résumé file (as an artifact hash, not its text) and each form action with its replay offset.
2. Log the confirmation page screenshot and the employer's confirmation email as artifacts.
3. Run the gate with obligations such as `ats.confirmation_visible equals true` and `email.receipt present`, log the verdict, then seal.
4. Mark the application "submitted" only when the gate says `verified`, and keep `run.jsonl` plus the artifacts as the record a user can check with `receipts verify`.

This is a design note; cronjobs does not use Receipts yet.

## How it works

```mermaid
flowchart LR
  claim["Agent claim:<br/>appeal submitted"] -.->|defines| contract["Success contract<br/>(obligations on facts)"]
  reads["Fresh observations<br/>(fact, value, observedAt)"] --> gate{"evaluateContract"}
  contract --> gate
  gate -->|verified| allow["allowDownstream = true"]
  gate -->|challenged or inconclusive| block["allowDownstream = false"]
  reads --> receipt["Evidence receipts<br/>(URL, sha256, replay offset)"]
  receipt --> report["HTML report<br/>with replay seek"]
```

A success contract lists obligations. Each obligation names a fact and an operator: `equals` an expected value, or `present`. The gate keeps the latest read of each fact and marks each obligation satisfied, contradicted or missing. Any contradiction makes the verdict `challenged`. Any missing evidence makes it `inconclusive`. Today the caller wires these pieces together. There is no orchestrator.

## Design decisions

- Fail closed over fail open. Missing, empty or ambiguous evidence blocks the write, because a false "done" costs more than a retry.
- Rank reads by parsed instant over string order. Sources stamp times in different offsets.
- Treat a same-instant disagreement as a contradiction over picking a winner. Picking one by input order made the verdict depend on how the caller sorted its list.
- Inline the replay player over loading it from a CDN. A receipt must open offline, and must not change when a CDN path changes. The old CDN path returned 404.
- One runtime dependency (`rrweb-player`). Validation and hashing use the Node standard library.

## Limitations

- No orchestrator or agent integration. You supply the observations.
- The gate trusts its observations. If a model extracts `portal.status` from a page, the gate moves trust to that extractor.
- No source authority. The latest read wins, whatever its source.
- `equals` uses `Object.is`. Objects compare by reference, so a deep-equal object reads as contradicted. This fails closed, but it limits what a contract can express.
- An `EvidenceReceipt` on its own holds an unsigned sha256. Put it in a sealed `RunLog` to make edits detectable. The signature proves who sealed the log, not that the agent's observations were true; that is the gate's job.
- Key handling is yours: `keygen` writes the private key with mode 0600 and nothing rotates or revokes keys.
- `replayOffsetMs` subtracts timestamps that can come from different clocks. Negative offsets and unsorted recordings are not rejected.
- rrweb records the DOM, including form input values unless masking is on. Treat recordings as sensitive data.
- `buildReport` takes its own `ReportInput`. No adapter maps a `ContractResult` to it yet.

## Planned

Not built yet, in rough order:

1. An adapter from `ContractResult` and receipts to `ReportInput`.
2. A synthetic local portal for a claims appeal, with seeded failure modes (queued then denied, a temporary confirmation ID, a silent no-op, a stale cached page). Playwright drives it with rrweb recording, so the demo runs offline with no account.
3. An evaluation on that portal: false-accept and false-reject rates of the agent's self-report against the gate, per failure mode, with n.
4. Optional adapters for hosted browser providers.

The demo scenario is a synthetic claims appeal (claim `SYN-8842`). It uses no real people, records or systems.

## Repo map

```
src/core/contract.ts    success contract and gate
src/receipt.ts          evidence receipt
src/manifest.ts         signed, hash-chained run manifest
src/cli.ts              keygen, verify, show
src/replay.ts           rrweb NDJSON parser
src/report/build.ts     self-contained HTML report
tests/                  vitest suite, offline
```

Run the checks:

```sh
npm run typecheck   # tsc --noEmit, strict
npm run lint        # biome check
npm test            # vitest
```

CI runs all three on every push and pull request.

## License

MIT. See [LICENSE](LICENSE).
