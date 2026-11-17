import { expect, test } from "vitest";
import { sortPending } from "@/lib/contacts/pending";

const TODAY = "2026-11-17";
const row = (id: string, dueDate: string | null, status = "open", nextAction = `ação ${id}`) => ({ id, nextAction, dueDate, status });

test("vencidas primeiro, depois por prazo, sem prazo por último; concluídas ficam fora", () => {
  const r = sortPending([row("sem", null), row("dia20", "2026-11-20"), row("vencida", "2026-11-10"), row("feita", "2026-11-12", "done")], TODAY);
  expect(r).toEqual([
    { id: "vencida", nextAction: "ação vencida", dueDate: "2026-11-10", overdue: true },
    { id: "dia20", nextAction: "ação dia20", dueDate: "2026-11-20", overdue: false },
    { id: "sem", nextAction: "ação sem", dueDate: null, overdue: false },
  ]);
});

test("prazo de hoje não está vencido", () => {
  expect(sortPending([row("hoje", TODAY)], TODAY)[0].overdue).toBe(false);
});

test("canceladas e registros sem próxima ação ficam fora", () => {
  expect(sortPending([row("c", "2026-11-18", "cancelled"), row("v", "2026-11-18", "open", "  ")], TODAY)).toEqual([]);
});

test("duas vencidas: a mais antiga primeiro", () => {
  expect(sortPending([row("b", "2026-11-12"), row("a", "2026-11-01")], TODAY).map((x) => x.id)).toEqual(["a", "b"]);
});
