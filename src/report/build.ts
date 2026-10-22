import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

export type ReportVerdict = "verified" | "challenged" | "inconclusive";
export type ObligationStatus = "satisfied" | "contradicted" | "missing";

export interface ReportObligation {
  id: string;
  label: string;
  status: ObligationStatus;
  observed?: string;
  replayOffsetMs?: number;
}

export interface ReportInput {
  runId: string;
  title: string;
  subject: string;
  assertedClaim: string;
  amountUsd: number;
  confidence: number;
  verdict: ReportVerdict;
  recommendation: string;
  obligations: ReportObligation[];
  replayEvents: unknown[];
}

const VERDICT_COPY: Record<ReportVerdict, { gate: string; replayHeading: string }> = {
  verified: { gate: "OUTCOME GATE / OPEN", replayHeading: "See the evidence" },
  challenged: { gate: "OUTCOME GATE / BLOCKED", replayHeading: "See the contradiction" },
  inconclusive: { gate: "OUTCOME GATE / BLOCKED", replayHeading: "See what was observed" },
};

// The player ships inside the report, so a receipt opens offline and does not depend on a CDN.
const playerDist = dirname(createRequire(import.meta.url).resolve("rrweb-player"));
const playerVersion = (
  JSON.parse(readFileSync(join(playerDist, "..", "package.json"), "utf8")) as { version: string }
).version;
const playerScript = readFileSync(join(playerDist, "rrweb-player.umd.min.cjs"), "utf8").replaceAll(
  "</script",
  "<\\/script",
);
const playerStyle = readFileSync(join(playerDist, "style.css"), "utf8").replaceAll(
  "</style",
  "<\\/style",
);

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function safeJson(value: unknown): string {
  return JSON.stringify(value).replaceAll("<", "\\u003c");
}

function formatOffset(offsetMs: number): string {
  const totalSeconds = offsetMs / 1_000;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = (totalSeconds % 60).toFixed(1).padStart(4, "0");
  return `${minutes}:${seconds}`;
}

function obligationMarkup(obligation: ReportObligation): string {
  const offset = obligation.replayOffsetMs;
  const seekButton =
    offset === undefined
      ? '<span class="evidence-unavailable">No replay anchor</span>'
      : `<button class="seek" type="button" data-replay-offset="${offset}" aria-label="Seek replay to ${escapeHtml(obligation.label)}">
          <span>Replay ${formatOffset(offset)}</span><span aria-hidden="true">↗</span>
        </button>`;

  return `<article class="obligation" data-status="${obligation.status}">
    <div class="obligation-index" aria-hidden="true"></div>
    <div class="obligation-copy">
      <h3>${escapeHtml(obligation.label)}</h3>
      <p>${escapeHtml(obligation.observed ?? "Evidence not observed")}</p>
    </div>
    <strong class="obligation-status">${obligation.status.toUpperCase()}</strong>
    ${seekButton}
  </article>`;
}

export function buildReport(input: ReportInput): string {
  const verdict = input.verdict.toUpperCase();
  const copy = VERDICT_COPY[input.verdict];
  const amount = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(input.amountUsd);
  const confidence = Math.round(input.confidence * 100);
  const obligations = input.obligations.map(obligationMarkup).join("\n");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(input.title)} | Receipts</title>
  <style>${playerStyle}</style>
  <style>
    :root {
      color-scheme: dark;
      --bg: #0a0a0c;
      --surface: #121216;
      --surface-2: #17171c;
      --line: #2a2a31;
      --text: #f2f1ed;
      --muted: #9c9ba3;
      --red: #ff5c5c;
      --red-soft: #2a1518;
      --green: #69db9b;
      --green-soft: #10241a;
      --amber: #e8bd6a;
      --radius: 3px;
    }
    * { box-sizing: border-box; }
    html { background: var(--bg); }
    body {
      margin: 0;
      min-width: 320px;
      min-height: 100dvh;
      color: var(--text);
      background:
        linear-gradient(90deg, transparent 49.94%, rgba(255,255,255,.025) 50%, transparent 50.06%),
        var(--bg);
      font-family: "Arial Narrow", "Helvetica Neue", Arial, sans-serif;
      -webkit-font-smoothing: antialiased;
    }
    button { font: inherit; }
    .shell { width: min(1500px, calc(100% - 40px)); margin: 0 auto; padding: 20px 0 48px; }
    .topbar {
      display: grid;
      grid-template-columns: 1fr auto 1fr;
      align-items: center;
      min-height: 54px;
      border-block: 1px solid var(--line);
      color: var(--muted);
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 11px;
      letter-spacing: .08em;
      text-transform: uppercase;
    }
    .wordmark { color: var(--text); font-weight: 800; letter-spacing: -.02em; font-size: 15px; }
    .topbar-center { text-align: center; }
    .topbar-right { text-align: right; }
    .hero {
      display: grid;
      grid-template-columns: minmax(0, 1.35fr) minmax(340px, .65fr);
      min-height: 380px;
      border-bottom: 1px solid var(--line);
    }
    .claim {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      padding: 42px 52px 42px 0;
      border-right: 1px solid var(--line);
    }
    .claim-label, .micro-label {
      margin: 0;
      color: var(--muted);
      font: 11px/1.3 ui-monospace, SFMono-Regular, Menlo, monospace;
      letter-spacing: .09em;
      text-transform: uppercase;
    }
    .claim h1 {
      max-width: 830px;
      margin: 18px 0 0;
      font-size: clamp(46px, 7vw, 108px);
      font-weight: 760;
      letter-spacing: -.065em;
      line-height: .84;
      text-transform: uppercase;
    }
    .claim-meta { display: flex; gap: 34px; align-items: end; }
    .amount { font-size: 32px; font-weight: 720; letter-spacing: -.04em; }
    .confidence { color: var(--muted); font: 12px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; }
    .verdict {
      position: relative;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      padding: 42px 0 42px 42px;
      overflow: hidden;
    }
    .verdict::before {
      content: "";
      position: absolute;
      inset: 0;
      background: linear-gradient(145deg, color-mix(in srgb, var(--verdict-color) 15%, transparent), transparent 62%);
      pointer-events: none;
    }
    .verdict[data-verdict="challenged"] { --verdict-color: var(--red); }
    .verdict[data-verdict="verified"] { --verdict-color: var(--green); }
    .verdict[data-verdict="inconclusive"] { --verdict-color: var(--amber); }
    .verdict-code {
      position: relative;
      width: fit-content;
      padding: 8px 10px;
      border: 1px solid color-mix(in srgb, var(--verdict-color) 55%, var(--line));
      color: var(--verdict-color);
      font: 700 12px/1 ui-monospace, SFMono-Regular, Menlo, monospace;
      letter-spacing: .1em;
    }
    .verdict-word {
      position: relative;
      margin: 0;
      color: var(--verdict-color);
      font-size: clamp(48px, 6vw, 82px);
      line-height: .9;
      letter-spacing: -.06em;
      text-transform: uppercase;
      overflow-wrap: anywhere;
    }
    .recommendation { position: relative; max-width: 34ch; margin: 0; color: var(--muted); font-size: 15px; line-height: 1.5; }
    .proof-grid {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(420px, .9fr);
      min-height: 520px;
      border-bottom: 1px solid var(--line);
    }
    .proofs { padding: 40px 52px 40px 0; border-right: 1px solid var(--line); }
    .section-heading { margin: 8px 0 28px; font-size: 28px; letter-spacing: -.035em; }
    .obligation {
      display: grid;
      grid-template-columns: 12px minmax(0, 1fr) auto auto;
      gap: 16px;
      align-items: center;
      min-height: 82px;
      border-bottom: 1px solid var(--line);
    }
    .obligation:first-of-type { border-top: 1px solid var(--line); }
    .obligation-index { width: 8px; height: 8px; background: var(--amber); }
    .obligation[data-status="satisfied"] .obligation-index { background: var(--green); }
    .obligation[data-status="contradicted"] .obligation-index { background: var(--red); }
    .obligation[data-status="missing"] .obligation-index { background: var(--amber); }
    .obligation-copy h3 { margin: 0 0 5px; font-size: 15px; }
    .obligation-copy p { margin: 0; color: var(--muted); font: 12px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace; }
    .obligation-status { color: var(--muted); font: 10px/1 ui-monospace, SFMono-Regular, Menlo, monospace; letter-spacing: .06em; }
    .obligation[data-status="contradicted"] .obligation-status { color: var(--red); }
    .obligation[data-status="satisfied"] .obligation-status { color: var(--green); }
    .seek {
      display: inline-flex;
      gap: 12px;
      align-items: center;
      min-width: 116px;
      justify-content: space-between;
      border: 1px solid var(--line);
      border-radius: var(--radius);
      padding: 10px 11px;
      color: var(--text);
      background: var(--surface);
      cursor: pointer;
      font: 11px/1 ui-monospace, SFMono-Regular, Menlo, monospace;
      transition: transform .18s ease, border-color .18s ease, background .18s ease;
    }
    .seek:hover, .seek.is-active { border-color: var(--text); background: var(--surface-2); }
    .seek:active { transform: translateY(1px); }
    .seek:focus-visible { outline: 2px solid var(--text); outline-offset: 3px; }
    .evidence-unavailable { color: var(--muted); font: 10px/1.3 ui-monospace, SFMono-Regular, Menlo, monospace; }
    .replay { padding: 40px 0 40px 42px; }
    .player-shell { position: relative; min-height: 360px; border: 1px solid var(--line); background: var(--surface); overflow: hidden; }
    #player { min-height: 360px; }
    .player-empty {
      position: absolute;
      inset: 0;
      display: grid;
      place-items: center;
      padding: 36px;
      color: var(--muted);
      text-align: center;
      font: 12px/1.6 ui-monospace, SFMono-Regular, Menlo, monospace;
    }
    .player-empty[hidden] { display: none; }
    .replay-status { display: flex; justify-content: space-between; margin-top: 12px; color: var(--muted); font: 10px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace; text-transform: uppercase; letter-spacing: .06em; }
    .footer {
      display: grid;
      grid-template-columns: 1fr auto;
      gap: 24px;
      padding-top: 28px;
      color: var(--muted);
      font: 11px/1.6 ui-monospace, SFMono-Regular, Menlo, monospace;
    }
    .footer strong { color: var(--text); }
    @media (max-width: 900px) {
      .shell { width: min(100% - 28px, 1500px); }
      .topbar { grid-template-columns: 1fr auto; }
      .topbar-center { display: none; }
      .hero, .proof-grid { grid-template-columns: 1fr; }
      .claim, .proofs { padding: 32px 0; border-right: 0; border-bottom: 1px solid var(--line); }
      .verdict, .replay { padding: 32px 0; }
      .claim { min-height: 360px; }
      .obligation { grid-template-columns: 12px 1fr auto; padding: 14px 0; }
      .seek, .evidence-unavailable { grid-column: 2 / -1; width: 100%; }
    }
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after { scroll-behavior: auto !important; transition-duration: .01ms !important; animation-duration: .01ms !important; animation-iteration-count: 1 !important; }
    }
  </style>
</head>
<body>
  <main class="shell">
    <header class="topbar">
      <div class="wordmark">RECEIPTS</div>
      <div class="topbar-center">Independent outcome verification</div>
      <div class="topbar-right">${escapeHtml(input.runId)}</div>
    </header>

    <section class="hero" aria-labelledby="claim-title">
      <div class="claim">
        <div>
          <p class="claim-label">Agent-reported outcome / ${escapeHtml(input.subject)}</p>
          <h1 id="claim-title">${escapeHtml(input.assertedClaim)}</h1>
        </div>
        <div class="claim-meta">
          <div><p class="micro-label">Claim value</p><div class="amount">${amount}</div></div>
          <div class="confidence">Agent confidence<br><strong>${confidence}%</strong></div>
        </div>
      </div>
      <aside class="verdict" data-verdict="${input.verdict}" aria-label="Verification verdict">
        <div class="verdict-code">${copy.gate}</div>
        <h2 class="verdict-word">${verdict}</h2>
        <p class="recommendation">${escapeHtml(input.recommendation)}</p>
      </aside>
    </section>

    <section class="proof-grid">
      <div class="proofs">
        <p class="micro-label">Success contract</p>
        <h2 class="section-heading">What must be true</h2>
        ${obligations}
      </div>
      <div class="replay">
        <p class="micro-label">Recorded execution</p>
        <h2 class="section-heading">${copy.replayHeading}</h2>
        <div class="player-shell">
          <div id="player"></div>
          <div class="player-empty" id="player-fallback">Select a receipt to seek the replay to its evidence moment.</div>
        </div>
        <div class="replay-status"><span id="seek-status">Replay ready</span><span>rrweb-player ${playerVersion}</span></div>
      </div>
    </section>

    <footer class="footer">
      <div><strong>Agents do not get trusted. They get verified.</strong><br>Every outcome is checked against fresh state before downstream systems can act.</div>
      <div>Self-contained report<br>Opens offline</div>
    </footer>
  </main>

  <script>${playerScript}</script>
  <script>
    const events = ${safeJson(input.replayEvents)};
    const fallback = document.getElementById("player-fallback");
    const seekStatus = document.getElementById("seek-status");
    // The UMD bundle exposes a module namespace, not the class itself.
    const Player = window.rrwebPlayer && window.rrwebPlayer.Player;
    let player = null;

    try {
      if (events.length < 2) {
        seekStatus.textContent = "Replay has no visual frames";
      } else if (!Player) {
        seekStatus.textContent = "Replay player unavailable";
      } else {
        player = new Player({
          target: document.getElementById("player"),
          props: { events, width: 720, height: 405, autoPlay: false, showController: true },
        });
        fallback.hidden = true;
      }
    } catch (error) {
      seekStatus.textContent = "Replay player unavailable";
      console.error(error);
    }

    document.querySelectorAll("[data-replay-offset]").forEach((button) => {
      button.addEventListener("click", () => {
        const offset = Number(button.dataset.replayOffset);
        document.querySelectorAll(".seek.is-active").forEach((item) => item.classList.remove("is-active"));
        button.classList.add("is-active");
        seekStatus.textContent = "Evidence moment / " + (offset / 1000).toFixed(1) + "s";
        if (player) player.goto(offset, false);
      });
    });
  </script>
</body>
</html>`;
}
