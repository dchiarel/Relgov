import { expect, test } from "vitest";
import { todayInSaoPaulo } from "@/lib/dates";
import { validateContact, type ContactInput } from "@/lib/contacts/validate";

test("hoje em São Paulo às 23h50 locais", () => {
  expect(todayInSaoPaulo(new Date("2026-11-18T02:50:00Z"))).toBe("2026-11-17");
});
test("hoje em São Paulo às 00h10 locais", () => {
  expect(todayInSaoPaulo(new Date("2026-11-18T03:10:00Z"))).toBe("2026-11-18");
});

const TODAY = "2026-11-17";
const base: ContactInput = {
  billIds: ["b1"],
  parties: [{ legislatorId: "l1", viaAide: false }],
  date: TODAY,
  content: "Conversa sobre o PL.",
};
const errorsOf = (input: ContactInput) => {
  const r = validateContact(input, TODAY);
  return r.ok ? {} : r.errors;
};

test("mínimo válido", () => expect(validateContact(base, TODAY)).toEqual({ ok: true }));
test("sem projeto", () => expect(errorsOf({ ...base, billIds: [] })).toEqual({ billIds: "Escolha ao menos um projeto." }));
test("sem interlocutor", () => expect(errorsOf({ ...base, parties: [] })).toEqual({ parties: "Informe com quem você falou." }));
test("conteúdo vazio", () => expect(errorsOf({ ...base, content: "  " })).toEqual({ content: "Escreva o assunto." }));
test("data futura", () => expect(errorsOf({ ...base, date: "2026-11-18" })).toEqual({ date: "A data não pode ser futura." }));
test("data malformada", () => expect(errorsOf({ ...base, date: "17/11/2026" })).toEqual({ date: "Data inválida." }));
test("data impossível", () => expect(errorsOf({ ...base, date: "2026-02-30" })).toEqual({ date: "Data inválida." }));
test("data passada é aceita", () => expect(validateContact({ ...base, date: "2026-01-05" }, TODAY)).toEqual({ ok: true }));
test("prazo sem próxima ação", () => {
  expect(errorsOf({ ...base, dueDate: "2026-11-20" })).toEqual({ nextAction: "Descreva a próxima ação do prazo." });
});
test("próxima ação com prazo futuro é aceita", () => {
  expect(validateContact({ ...base, nextAction: "Ligar para o relator", dueDate: "2026-11-20", status: "open" }, TODAY)).toEqual({ ok: true });
});
test("prazo malformado", () => {
  expect(errorsOf({ ...base, nextAction: "Ligar", dueDate: "amanhã" })).toEqual({ dueDate: "Prazo inválido." });
});
test("interlocutor 'outro' exige nome", () => {
  expect(errorsOf({ ...base, parties: [{ otherName: " ", otherRole: "Secretário" }] })).toEqual({
    parties: "Informe o nome do interlocutor.",
  });
});
test("interlocutor 'outro' com nome é aceito, cargo é opcional", () => {
  expect(validateContact({ ...base, parties: [{ otherName: "Fulano", otherRole: "" }] }, TODAY)).toEqual({ ok: true });
});
test("status desconhecido", () => {
  expect(errorsOf({ ...base, status: "talvez" as never })).toEqual({ status: "Status inválido." });
});
test("conteúdo longo demais", () => {
  expect(errorsOf({ ...base, content: "a".repeat(10001) })).toEqual({ content: "O assunto passa de 10.000 caracteres." });
});
test("junta vários erros", () => {
  expect(Object.keys(errorsOf({ ...base, billIds: [], parties: [], content: "" })).sort()).toEqual(["billIds", "content", "parties"]);
});
