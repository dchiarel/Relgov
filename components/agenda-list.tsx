import Link from "next/link";
import type { AgendaRow } from "@/lib/data/agenda";
import { todayInSaoPaulo } from "@/lib/dates";
import { billLabel, formatDate, houseLabel } from "@/lib/labels";
import { removeAgendaItemAction } from "@/app/(app)/pauta/actions";

const timeFmt = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
const weekdayFmt = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "long" });

/** Itens de pauta agrupados por dia (no horário de Brasília). */
export function AgendaList({ items, empty }: { items: AgendaRow[]; empty: string }) {
  if (items.length === 0) return <p className="rounded-lg bg-white p-4 text-sm text-slate-600">{empty}</p>;
  const days = new Map<string, AgendaRow[]>();
  for (const item of items) {
    const day = todayInSaoPaulo(item.startsAt);
    days.set(day, [...(days.get(day) ?? []), item]);
  }
  return (
    <div className="flex flex-col gap-4">
      {[...days.entries()].map(([day, list]) => (
        <section key={day} className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold capitalize text-slate-700">
            {weekdayFmt.format(list[0].startsAt)}, {formatDate(day)}
          </h3>
          <ul className="flex flex-col gap-2">
            {list.map((item) => {
              const removed = item.status === "removed";
              return (
                <li key={item.id} className={`rounded-lg bg-white p-4 shadow-sm ${removed ? "opacity-70" : ""}`}>
                  <div className="flex items-baseline justify-between gap-2">
                    <Link href={`/projetos/${item.billId}`} className={`font-semibold underline ${removed ? "line-through" : ""}`}>
                      {billLabel({ type: item.billType, number: item.billNumber, year: item.billYear })}
                    </Link>
                    <span className="text-xs text-slate-500">{houseLabel(item.house)}</span>
                  </div>
                  <p className={`mt-1 text-sm ${removed ? "line-through" : ""}`}>
                    {timeFmt.format(item.startsAt).replace(":", "h")} · {item.body}
                  </p>
                  {item.rapporteur && <p className="text-xs text-slate-600">Relator: {item.rapporteur}</p>}
                  {item.billSummary && <p className="mt-1 line-clamp-2 text-xs text-slate-600">{item.billSummary}</p>}
                  <div className="mt-1 flex items-center justify-between text-xs text-slate-500">
                    <span>{removed ? "Retirado de pauta" : item.source === "manual" ? "Lançado à mão" : ""}</span>
                    {item.source === "manual" && !removed && (
                      <form action={removeAgendaItemAction}>
                        <input type="hidden" name="id" value={item.id} />
                        <button type="submit" className="min-h-11 underline">
                          Retirar
                        </button>
                      </form>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
