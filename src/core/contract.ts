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

function isPresent(value: unknown): boolean {
  return value !== null && value !== undefined && value !== "";
}

export function evaluateContract(
  contract: SuccessContract,
  observations: ProofObservation[],
): ContractResult {
  const latestByFact = new Map<string, ProofObservation>();
  for (const observation of observations) {
    const current = latestByFact.get(observation.fact);
    if (!current || observation.observedAt > current.observedAt) {
      latestByFact.set(observation.fact, observation);
    }
  }

  const obligations = contract.obligations.map<ObligationResult>((obligation) => {
    const observation = latestByFact.get(obligation.fact);
    if (!observation) {
      return { id: obligation.id, status: "missing" };
    }

    const satisfied =
      obligation.operator === "present"
        ? isPresent(observation.value)
        : Object.is(observation.value, obligation.expected);

    return {
      id: obligation.id,
      status: satisfied ? "satisfied" : "contradicted",
      observationId: observation.observationId,
    };
  });

  const challenged = obligations.some((obligation) => obligation.status === "contradicted");
  const verified = obligations.every((obligation) => obligation.status === "satisfied");
  const verdict = challenged ? "challenged" : verified ? "verified" : "inconclusive";

  return {
    verdict,
    obligations,
    allowDownstream: verdict === "verified",
  };
}
