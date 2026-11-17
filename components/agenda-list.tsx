import Link from "next/link";
import type { ReactNode } from "react";
import { IconGavel, IconHandStop, IconTrash } from "@tabler/icons-react";
import type { AgendaRow } from "@/lib/data/agenda";
import { todayInSaoPaulo } from "@/lib/dates";
import { billLabel, houseLabel } from "@/lib/labels";
import { Badge } from "@/components/ui/feedback";
import { removeAgendaItemAction } from "@/app/(app)/pauta/actions";

const tz = "America/Sao_Paulo";
const timeFmt = new Intl.DateTimeFormat("pt-BR", { timeZone: tz, hour: "2-digit", minute: "2-digit" });
const dayFmt = new Intl.DateTimeFormat("pt-BR", { timeZone: tz, weekday: "long", day: "numeric", month: "long" });

function dayLabel(day: string, sample: Date) {
  const today = todayInSaoPaulo();
  const tomorrow = todayInSaoPaulo(new Date(Date.now() + 86_400_000));
  const full = dayFmt.format(sample);
  if (day === today) return `Hoje, ${full.split(", ")[1] ?? full}`;
  if (day === tomorrow) return `Amanhã, ${full.split(", ")[1] ?? full}`;
  return full;
}

/** Itens de pauta agrupados por dia, no horário de Brasília. Hora à esquerda, em coluna. */
export function AgendaList({ items, empty }: { items: AgendaRow[]; empty: ReactNode }) {
  if (items.length === 0) return <>{empty}</>;
  const days = new Map<string, AgendaRow[]>();
  for (const item of items) {
    const day = todayInSaoPaulo(item.startsAt);
    days.set(day, [...(days.get(day) ?? []), item]);
  }
  return (
    <div>
      {[...days.entries()].map(([day, list]) => (
        <section key={day}>
          <h3 className="border-b border-line bg-sunken/60 px-4 py-2 text-[13px] font-semibold text-ink-soft first-letter:uppercase sm:px-5">
            <time dateTime={day}>{dayLabel(day, list[0].startsAt)}</time>
          </h3>
          <ul className="divide-y divide-line">
            {list.map((item) => {
              const removed = item.status === "removed";
              return (
                <li key={item.id} className="flex gap-4 px-4 py-3.5 sm:px-5">
                  <time dateTime={item.startsAt.toISOString()} className={`w-12 shrink-0 pt-px text-[15px] font-semibold text-ink ${removed ? "text-ink-faint line-through" : ""}`}>
                    {timeFmt.format(item.startsAt)}
                  </time>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <Link href={`/projetos/${item.billId}`} className={`text-[15px] font-semibold text-brand hover:underline ${removed ? "line-through" : ""}`}>
                        {billLabel({ type: item.billType, number: item.billNumber, year: item.billYear })}
                      </Link>
                      <Badge>{houseLabel(item.house)}</Badge>
                      {removed && <Badge tone="danger">Retirado de pauta</Badge>}
                      {!removed && item.source === "manual" && <Badge tone="gold" icon={<IconHandStop stroke={1.75} />}>Lançado à mão</Badge>}
                    </div>
                    <p className={`mt-1 text-sm text-ink ${removed ? "text-ink-faint line-through" : ""}`}>{item.body}</p>
                    {item.rapporteur && (
                      <p className="mt-1 flex items-center gap-1 text-[13px] text-ink-soft">
                        <IconGavel className="size-3.5 shrink-0" stroke={1.75} />
                        Relator: {item.rapporteur}
                      </p>
                    )}
                    {item.billSummary && <p className="mt-1.5 line-clamp-2 max-w-[68ch] text-[13px] leading-snug text-ink-faint">{item.billSummary}</p>}
                  </div>
                  {item.source === "manual" && !removed && (
                    <form action={removeAgendaItemAction} className="shrink-0">
                      <input type="hidden" name="id" value={item.id} />
                      <button type="submit" aria-label="Retirar item lançado à mão" title="Retirar" className="flex size-9 items-center justify-center rounded-control text-ink-faint hover:bg-danger-soft hover:text-danger">
                        <IconTrash className="size-[18px]" stroke={1.75} />
                      </button>
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
