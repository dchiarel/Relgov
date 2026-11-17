export type Position = "favor" | "favor_reservas" | "contra" | "none";
export type Orientation = "sim" | "nao" | "liberado";
export type Vote = "sim" | "nao" | "abstencao" | "ausente";
export type Result = "aprovado" | "rejeitado" | "sem_resultado";
export type NoVoteReason = "adiado" | "retirado" | "vista" | "outro";

export const POSITIONS: Position[] = ["favor", "favor_reservas", "contra", "none"];
export const ORIENTATIONS: Orientation[] = ["sim", "nao", "liberado"];
export const VOTES: Vote[] = ["sim", "nao", "abstencao", "ausente"];
export const RESULTS: Result[] = ["aprovado", "rejeitado", "sem_resultado"];
export const NO_VOTE_REASONS: NoVoteReason[] = ["adiado", "retirado", "vista", "outro"];

export const POSITION_LABEL: Record<Position, string> = {
  favor: "Favorável",
  favor_reservas: "Favorável com ressalvas",
  contra: "Não favorável",
  none: "Sem posição",
};
export const ORIENTATION_LABEL: Record<Orientation, string> = { sim: "Sim", nao: "Não", liberado: "Liberado" };
export const VOTE_LABEL: Record<Vote, string> = { sim: "Sim", nao: "Não", abstencao: "Abstenção", ausente: "Ausente" };
export const RESULT_LABEL: Record<Result, string> = { aprovado: "Aprovado", rejeitado: "Rejeitado", sem_resultado: "Sem resultado" };
export const NO_VOTE_LABEL: Record<NoVoteReason, string> = { adiado: "Adiado", retirado: "Retirado de pauta", vista: "Pedido de vista", outro: "Outro motivo" };

/** Orientação sugerida para uma votação a partir da posição do projeto. Pode ser trocada em cada votação. */
export function orientationFor(position: Position): Orientation {
  if (position === "favor" || position === "favor_reservas") return "sim";
  if (position === "contra") return "nao";
  return "liberado";
}
