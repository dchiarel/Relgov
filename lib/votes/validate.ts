import { isIsoDate } from "@/lib/dates";
import { ORIENTATIONS, RESULTS, VOTES, type Orientation, type Result, type Vote } from "./position";

export type VotingInput = {
  billId: string;
  agendaItemId?: string | null;
  votedOn: string;
  body: string;
  subject: string;
  orientation: Orientation;
  result: Result;
  symbolic: boolean;
  votes: { legislatorId: string; vote: Vote }[];
};

export function validateVoting(input: VotingInput, today: string): { ok: true } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  if (!input.billId) errors.billId = "Escolha o projeto.";
  if (!isIsoDate(input.votedOn)) errors.votedOn = "Data inválida.";
  else if (input.votedOn > today) errors.votedOn = "A data não pode ser futura.";
  if (!input.body.trim()) errors.body = "Informe a comissão ou o plenário.";
  if (!ORIENTATIONS.includes(input.orientation)) errors.orientation = "Orientação inválida.";
  if (!RESULTS.includes(input.result)) errors.result = "Resultado inválido.";

  if (input.votes.some((v) => !VOTES.includes(v.vote) || !v.legislatorId)) errors.votes = "Voto inválido.";
  else if (input.symbolic && input.votes.length > 0) errors.votes = "Votação simbólica não tem votos nominais.";
  else if (!input.symbolic && input.votes.length === 0) errors.votes = "Escolha ao menos um parlamentar, ou marque votação simbólica.";

  return Object.keys(errors).length ? { ok: false, errors } : { ok: true };
}
