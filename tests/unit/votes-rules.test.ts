import { expect, test } from "vitest";
import { orientationFor, POSITION_LABEL } from "@/lib/votes/position";
import { validateVoting, type VotingInput } from "@/lib/votes/validate";
import { adherence } from "@/lib/votes/adherence";

// ---------- posição ----------

test.each([
  ["favor", "sim"],
  ["favor_reservas", "sim"],
  ["contra", "nao"],
  ["none", "liberado"],
] as const)("posição %s orienta %s", (p, o) => expect(orientationFor(p)).toBe(o));

test("rótulos das posições", () => {
  expect(POSITION_LABEL).toEqual({ favor: "Favorável", favor_reservas: "Favorável com ressalvas", contra: "Não favorável", none: "Sem posição" });
});

// ---------- validação ----------

const TODAY = "2026-11-17";
const base: VotingInput = {
  billId: "b1",
  votedOn: "2026-11-16",
  body: "Comissão de Finanças",
  subject: "Parecer do relator",
  orientation: "sim",
  result: "aprovado",
  symbolic: false,
  votes: [{ legislatorId: "l1", vote: "sim" }],
};
const errs = (i: VotingInput) => {
  const r = validateVoting(i, TODAY);
  return r.ok ? {} : r.errors;
};

test("votação mínima válida", () => expect(validateVoting(base, TODAY)).toEqual({ ok: true }));
test("data de hoje é aceita", () => expect(validateVoting({ ...base, votedOn: TODAY }, TODAY)).toEqual({ ok: true }));
test("data futura", () => expect(errs({ ...base, votedOn: "2026-11-18" })).toEqual({ votedOn: "A data não pode ser futura." }));
test("data inválida", () => expect(errs({ ...base, votedOn: "16/11/2026" })).toEqual({ votedOn: "Data inválida." }));
test("sem colegiado", () => expect(errs({ ...base, body: "  " })).toEqual({ body: "Informe a comissão ou o plenário." }));
test("sem projeto", () => expect(errs({ ...base, billId: "" })).toEqual({ billId: "Escolha o projeto." }));
test("nominal sem votos", () => expect(errs({ ...base, votes: [] })).toEqual({ votes: "Escolha ao menos um parlamentar, ou marque votação simbólica." }));
test("simbólica sem votos é aceita", () => expect(validateVoting({ ...base, symbolic: true, votes: [] }, TODAY)).toEqual({ ok: true }));
test("simbólica com votos é recusada", () => expect(errs({ ...base, symbolic: true })).toEqual({ votes: "Votação simbólica não tem votos nominais." }));
test("valores fora da lista", () => {
  expect(Object.keys(errs({ ...base, orientation: "talvez" as never, result: "empate" as never, votes: [{ legislatorId: "l1", vote: "x" as never }] })).sort()).toEqual([
    "orientation",
    "result",
    "votes",
  ]);
});
test("o que foi votado é opcional", () => expect(validateVoting({ ...base, subject: "" }, TODAY)).toEqual({ ok: true }));

// ---------- aderência ----------

const row = (orientation: "sim" | "nao" | "liberado", vote: "sim" | "nao" | "abstencao" | "ausente", symbolic = false) => ({ orientation, vote, symbolic });

test("conta só voto Sim/Não em orientação Sim/Não", () => {
  expect(
    adherence([row("sim", "sim"), row("sim", "nao"), row("nao", "nao"), row("sim", "abstencao"), row("nao", "ausente"), row("liberado", "sim")]),
  ).toEqual({ aligned: 2, counted: 3 });
});
test("votação simbólica não entra", () => expect(adherence([row("sim", "sim", true)])).toEqual({ aligned: 0, counted: 0 }));
test("sem votos", () => expect(adherence([])).toEqual({ aligned: 0, counted: 0 }));
