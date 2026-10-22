export interface ProofObservation {
  fact: string;
  value: unknown;
  observedAt: string;
  observationId: string;
}

export type ProofObligation =
  | {
      id: string;
      description: string;
      fact: string;
      operator: "equals";
      expected: unknown;
    }
  | {
      id: string;
      description: string;
      fact: string;
      operator: "present";
    };

export interface SuccessContract {
  id: string;
  subject: string;
  obligations: ProofObligation[];
}

export interface ObligationResult {
  id: string;
  status: "satisfied" | "contradicted" | "missing";
  observationId?: string;
}

export interface ContractResult {
  verdict: "verified" | "challenged" | "inconclusive";
  obligations: ObligationResult[];
  allowDownstream: boolean;
}

/** Thrown when an observation cannot be placed in time, so the gate cannot rank it. */
export class InvalidObservationError extends Error {
  override name = "InvalidObservationError";
}

// An instant needs an explicit offset; a local time means different things on different machines.
const ISO_INSTANT = /^(\d{4}-\d{2}-\d{2})T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/;

function observedAtMs(observation: ProofObservation): number {
  const raw: unknown = observation.observedAt;
  const day = typeof raw === "string" ? ISO_INSTANT.exec(raw)?.[1] : undefined;
  // Date.parse rolls 2026-02-30 over to March, so the calendar day must round-trip too.
  // Month 13 is an Invalid Date, whose toISOString throws a RangeError, so check it first.
  const midnight = day ? new Date(`${day}T00:00:00Z`) : undefined;
  const ms =
    typeof raw === "string" &&
    day &&
    midnight &&
    !Number.isNaN(midnight.getTime()) &&
    midnight.toISOString().startsWith(day)
      ? Date.parse(raw)
      : Number.NaN;
  if (Number.isNaN(ms)) {
    throw new InvalidObservationError(
      `Observation ${observation.observationId} has invalid observedAt ${JSON.stringify(raw)}`,
    );
  }
  return ms;
}

function isPresent(value: unknown): boolean {
  return value !== null && value !== undefined && value !== "";
}

function satisfies(obligation: ProofObligation, value: unknown): boolean {
  return obligation.operator === "present"
    ? isPresent(value)
    : Object.is(value, obligation.expected);
}

const byId = (a: ProofObservation, b: ProofObservation) =>
  Number(a.observationId > b.observationId) - Number(a.observationId < b.observationId);

export function evaluateContract(
  contract: SuccessContract,
  observations: ProofObservation[],
): ContractResult {
  // Every read of a fact at its latest instant. Ties are kept, not broken by input order.
  const latestByFact = new Map<string, { ms: number; reads: ProofObservation[] }>();
  for (const observation of observations) {
    const ms = observedAtMs(observation);
    const current = latestByFact.get(observation.fact);
    if (!current || ms > current.ms) {
      latestByFact.set(observation.fact, { ms, reads: [observation] });
    } else if (ms === current.ms) {
      current.reads.push(observation);
    }
  }

  const obligations = contract.obligations.map<ObligationResult>((obligation) => {
    const reads = (latestByFact.get(obligation.fact)?.reads ?? []).toSorted(byId);
    // Same-instant reads that disagree must not pass: any failing read wins, lowest id first.
    const failing = reads.find((read) => !satisfies(obligation, read.value));
    const observation = failing ?? reads[0];
    if (!observation) {
      return { id: obligation.id, status: "missing" };
    }

    return {
      id: obligation.id,
      status: failing ? "contradicted" : "satisfied",
      observationId: observation.observationId,
    };
  });

  const challenged = obligations.some((obligation) => obligation.status === "contradicted");
  // An empty contract proves nothing, so it cannot verify.
  const verified =
    obligations.length > 0 && obligations.every((obligation) => obligation.status === "satisfied");
  const verdict = challenged ? "challenged" : verified ? "verified" : "inconclusive";

  return {
    verdict,
    obligations,
    allowDownstream: verdict === "verified",
  };
}
