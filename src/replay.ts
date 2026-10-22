export interface ReplayEvent {
  type: number;
  data: unknown;
  timestamp: number;
  offsetMs: number;
}

export interface ParsedReplay {
  startedAtMs: number;
  durationMs: number;
  events: ReplayEvent[];
}

interface RawReplayEvent {
  type: number;
  data: unknown;
  timestamp: number;
}

export function parseReplay(ndjson: string): ParsedReplay {
  const rawEvents = ndjson
    .split("\n")
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line) as RawReplayEvent);

  const startedAtMs = rawEvents[0]?.timestamp ?? 0;
  const events = rawEvents.map((event) => ({
    ...event,
    offsetMs: event.timestamp - startedAtMs,
  }));

  return {
    startedAtMs,
    durationMs: events.at(-1)?.offsetMs ?? 0,
    events,
  };
}
