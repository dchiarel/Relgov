import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth/guard";
import { todayInSaoPaulo } from "@/lib/dates";
import { lastCollectorRuns, listUpcomingAgenda, type RunInfo } from "@/lib/data/agenda";
import { pickerData } from "@/lib/data/pickers";
import { formatDateTime } from "@/lib/labels";
import { HOUSES, HOUSE_LABEL, type House } from "@/lib/sources/types";
import { AgendaList } from "@/components/agenda-list";
import { ManualAgendaForm } from "./form";

/** Diz se dá para confiar no silêncio: uma lista vazia com a leitura falhando não significa "nada em pauta". */
function runLine(house: House, run: RunInfo): { text: string; bad: boolean } {
  const scope = house === "alrs" ? "plenário " : "";
  const tail = house === "alrs" ? "; comissões por lançamento manual" : "";
  if (!run) return { text: `${HOUSE_LABEL[house]}: ${scope}ainda não lida${tail}`, bad: true };
  if (!run.ok) return { text: `${HOUSE_LABEL[house]}: falha na última leitura (${run.message})${tail}`, bad: true };
  return { text: `${HOUSE_LABEL[house]}: ${scope}atualizada em ${formatDateTime(run.ranAt)}${tail}`, bad: false };
}

export default async function AgendaPage() {
  const user = await requireUser();
  const db = getDb();
  const today = todayInSaoPaulo();
  const [items, runs, pickers] = await Promise.all([listUpcomingAgenda(db, user, today), lastCollectorRuns(db, user), pickerData(db, user)]);

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-xl font-bold">Em pauta</h1>
      <ul className="flex flex-col gap-1 rounded-lg bg-white p-3 text-xs shadow-sm">
        {HOUSES.map((house) => {
          const line = runLine(house, runs[house]);
          return (
            <li key={house} className={line.bad ? "font-semibold text-amber-800" : "text-slate-600"}>
              {line.text}
            </li>
          );
        })}
      </ul>
      <AgendaList items={items} empty="Nenhum projeto acompanhado em pauta nos próximos 14 dias." />
      <ManualAgendaForm bills={pickers.bills} suggestedBillIds={pickers.suggestedBillIds} today={today} />
    </section>
  );
}
