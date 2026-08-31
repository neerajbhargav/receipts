# Receipts

**The audit layer for agent labor.** Agents can do the work — Receipts proves they did it right.

Built on [Solari](https://getsolari.com) (cloud browsers + sandboxes + desktops behind one API).

## The problem

Computer-use agents are starting to do real operational work: compliance checks, reconciliation,
due diligence, claims processing. Long-horizon runs across fragmented systems — dozens of sites,
hundreds of steps. And when the run finishes, you get... a summary. A wall of text you either
trust blindly or redo by hand, which defeats the point.

Industries where agent labor is most valuable (healthcare RCM, finance, legal, compliance) are
exactly the ones where "trust me" is not an acceptable audit trail.

## What Receipts does

Point it at a real long-horizon task — the flagship demo runs end-to-end due diligence on a
NYC property/business across fragmented public-records systems (ACRIS, DOB, PLUTO, state
registries). It produces a **verifiable work product**:

1. **Every claim has a receipt.** Evidence gathering runs in Solari cloud browsers with session
   recording on. Every extracted fact is logged with its URL, timestamp, screenshot, and the
   offset into the session replay. In the final report, **click any sentence and the replay
   video scrubs to the exact moment the agent saw that evidence.**

2. **A second agent tries to break the report.** Before you see anything, an independent
   verifier agent — running in a Solari desktop VM, with no access to the researcher's
   conclusions — re-opens each cited source and stamps every claim
   ✅ verified / ⚠️ unverified / ❌ contradicted.

3. **Receipts don't rot.** Session replays expire; audit trails can't. Receipts downloads the
   replay artifacts, hashes every screenshot and extraction into a signed evidence manifest,
   and bundles the whole thing into a self-contained report — tamper-evident and permanent.

4. **The report is live.** Served from the analysis sandbox on a public preview URL the moment
   the run completes.

## Architecture

```
                 ┌─ Solari cloud browsers (xN, recording:true) ── evidence store
plan ── orchestrate ─┤                                             (facts + screenshots
                 │                                                  + replay offsets)
                 ├─ Solari sandbox ── analysis (code.run) ── report w/ receipt chips
                 │                └── public port-preview URL
                 └─ Solari desktop VM ── adversarial verifier ── claim badges
                                                └── signed evidence manifest
```

- **Browsers**: parallel evidence gathering, stealth + recording, one session per source system.
- **Sandbox**: stateful analysis kernel (cross-checks, aggregation, chart rendering), report
  assembly, and hosting.
- **Desktop**: the verifier runs in a real GUI environment, independent of the researcher.

## Status

Work in progress — built for the [Pinetree Research × Solari challenge](https://x.com/harrychow_/status/2094437473912844480).

## License

MIT
