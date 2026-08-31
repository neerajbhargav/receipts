# Build plan (working doc)

Target: ship in 3–4 days. Submission = repo + 45s demo video + X/LinkedIn post tagging
@harrychow_ and @getsolari.

## Day 1 — SDK spike (de-risk everything)
- [ ] Solari account + `slr_live_` key (Starter plan: 2 concurrent sandbox/desktop, stealth, 5h sessions)
- [ ] Browser: launch w/ `recording: true`, drive w/ Playwright, release, poll + download replay
      (upload is async ~30s; replay endpoint 404s if recording wasn't requested at create)
- [ ] Confirm replay artifact format → decide deep-link mechanism (self-hosted player +
      `video.currentTime = offset` is the fallback that always works)
- [ ] Sandbox: `code.run` stateful kernel; port-preview public URL serving static HTML
- [ ] Desktop: create, VNC stream URL, screenshot/click/type surface
- [ ] Cost telemetry: log est. spend per run

## Day 2 — pipeline
- [ ] Orchestrator (TypeScript, their reference SDK): plan → N parallel browser sessions
- [ ] Evidence store: JSONL of {claim_id, fact, url, ts, screenshot_hash, session_id, replay_offset}
- [ ] Analysis in sandbox (Python via code.run): cross-checks, aggregates, charts
- [ ] Report generator: HTML w/ receipt chips → click = scrub replay player to offset

## Day 3 — verifier + hardening
- [ ] Verifier agent in desktop VM: fresh visits to cited sources, no access to researcher
      conclusions; emits ✅/⚠️/❌ per claim
- [ ] Evidence manifest: sha256 per artifact + chained manifest hash
- [ ] Graceful degradation: desktop unavailable → verifier falls back to a fresh browser session
- [ ] Gotchas from cookbook encoded: await close() hang, kill() vs close(), argv not shell,
      rolling idle timeout

## Day 4 — ship
- [ ] Demo video: one continuous run, click-to-scrub moment front and center
- [ ] README polish + architecture diagram
- [ ] Upstream PR to solari-cookbook: distilled "session-replay evidence links" example
- [ ] X + LinkedIn posts

## Framing (for the post)
Pinetree builds "reliable labor" (long-horizon computer-use agents). Reliable labor is only
deployable in compliance-heavy industries (their own market: healthcare RCM) if the work is
auditable. Receipts is that layer, demonstrated on genuinely fragmented real-world systems:
NYC public records.
