import { IconAlertTriangle, IconCalendarEvent, IconCircleCheck, IconClockQuestion } from "@tabler/icons-react";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth/guard";
import { todayInSaoPaulo } from "@/lib/dates";
import { lastCollectorRuns, listUpcomingAgenda, type RunInfo } from "@/lib/data/agenda";
import { pickerData } from "@/lib/data/pickers";
import { formatDateTime } from "@/lib/labels";
import { HOUSES, HOUSE_LABEL, type House } from "@/lib/sources/types";
import { AgendaList } from "@/components/agenda-list";
import { EmptyState } from "@/components/ui/feedback";
import { PageHeader, Panel } from "@/components/ui/layout";
import { ManualAgendaForm } from "./form";

export const metadata = { title: "Em pauta" };

/** Diz se dá para confiar no silêncio: lista vazia com a leitura falhando não significa "nada em pauta". */
function runStatus(house: House, run: RunInfo) {
  const name = house === "alrs" ? "ALRS (plenário)" : HOUSE_LABEL[house];
  if (!run) return { name, text: "ainda não lida", tone: "pending" as const };
  if (!run.ok) return { name, text: `falha na última leitura: ${run.message}`, tone: "bad" as const };
  return { name, text: `lida em ${formatDateTime(run.ranAt)}`, tone: "ok" as const };
}

export default async function AgendaPage() {
  const user = await requireUser();
  const db = getDb();
  const today = todayInSaoPaulo();
  const [items, runs, pickers] = await Promise.all([listUpcomingAgenda(db, user, today), lastCollectorRuns(db, user), pickerData(db, user)]);
  const statuses = HOUSES.map((h) => runStatus(h, runs[h]));
  const anyBad = statuses.some((s) => s.tone !== "ok");

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Em pauta">Projetos acompanhados nas pautas dos próximos 14 dias.</PageHeader>

      <section aria-label="Situação da leitura das pautas" className={`rounded-panel border px-4 py-3 sm:px-5 ${anyBad ? "border-warn/30 bg-warn-soft" : "border-line bg-surface"}`}>
        <ul className="flex flex-col gap-1.5">
          {statuses.map((s) => (
            <li key={s.name} className="flex items-start gap-2 text-[13px] leading-snug">
              {s.tone === "ok" && <IconCircleCheck className="mt-px size-4 shrink-0 text-ok" stroke={1.75} />}
              {s.tone === "bad" && <IconAlertTriangle className="mt-px size-4 shrink-0 text-warn" stroke={1.75} />}
              {s.tone === "pending" && <IconClockQuestion className="mt-px size-4 shrink-0 text-ink-faint" stroke={1.75} />}
              <span className={s.tone === "bad" ? "font-medium text-warn" : "text-ink-soft"}>
                <span className="font-medium text-ink">{s.name}:</span> {s.text}
              </span>
            </li>
          ))}
          <li className="pl-6 text-[13px] text-ink-faint">Comissões da ALRS: por lançamento manual, abaixo.</li>
        </ul>
      </section>

      <Panel flush>
        <AgendaList
          items={items}
          empty={
            <EmptyState icon={<IconCalendarEvent stroke={1.75} />} title="Nenhum projeto acompanhado em pauta">
              A rotina diária lê as pautas da Câmara, do Senado e do plenário da ALRS às 6h. Pautas de comissão da ALRS entram pelo lançamento manual.
            </EmptyState>
          }
        />
      </Panel>

      <ManualAgendaForm bills={pickers.bills} suggestedBillIds={pickers.suggestedBillIds} today={today} />
    </div>
  );
}
