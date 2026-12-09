import Link from "next/link";
import type { ReactNode } from "react";
import { IconHourglass, IconListDetails, IconTargetArrow, IconUsers } from "@tabler/icons-react";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth/guard";
import { listAwaitingRequests, requestStats, type Tally } from "@/lib/data/requests";
import { todayInSaoPaulo } from "@/lib/dates";
import { formatDate, houseLabel } from "@/lib/labels";
import { PERSON_ORDERS, REQUEST_KIND_LABEL, sortPeople, successRate, type PersonOrder } from "@/lib/requests/kinds";
import { isUuid } from "@/lib/ids";
import { HOUSES, HOUSE_LABEL, type House } from "@/lib/sources/types";
import { RequestResultButtons } from "@/components/request-result";
import { LegislatorAvatar } from "@/components/legislator-avatar";
import { Button } from "@/components/ui/button";
import { inputClass } from "@/components/ui/field";
import { EmptyState, Notice } from "@/components/ui/feedback";
import { PageHeader, Panel, RowList } from "@/components/ui/layout";

export const metadata = { title: "Pedidos" };

const PERIODS = { "3m": "Últimos 3 meses", "6m": "Últimos 6 meses", "12m": "Últimos 12 meses", "24m": "Últimos 24 meses", tudo: "Todo o período" } as const;
type Period = keyof typeof PERIODS;

/** Início do período: hoje menos N meses (data ISO). */
function periodStart(today: string, period: Period): string {
  if (period === "tudo") return "1900-01-01";
  const [y, m, d] = today.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1 - Number(period.replace("m", "")), d));
  return date.toISOString().slice(0, 10);
}

function Stat({ label, value, sub, testId }: { label: string; value: ReactNode; sub?: ReactNode; testId?: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 px-4 py-3 sm:px-5">
      <span className="text-[13px] text-ink-faint">{label}</span>
      <span data-testid={testId} className="tabular text-xl leading-tight font-semibold text-ink">
        {value}
      </span>
      {sub && <span className="text-[13px] text-ink-soft">{sub}</span>}
    </div>
  );
}

/** Taxa em barra, com "x de y"; com menos de 3 respondidos, "poucos dados". */
function RateMeter({ t }: { t: Tally }) {
  const rate = successRate(t.yes, t.no);
  return (
    <div className="flex items-center gap-3">
      <span className="hidden text-right text-[13px] text-ink-soft sm:block">
        {t.yes} de {t.yes + t.no}
      </span>
      <span className="tabular w-24 text-right text-[15px] font-semibold whitespace-nowrap text-ink">{rate === null ? <span className="text-[13px] font-normal text-ink-faint">poucos dados</span> : `${rate}%`}</span>
      <span aria-hidden className="h-2 w-24 overflow-hidden rounded-full bg-sunken">
        <span className="block h-full rounded-full bg-brand" style={{ width: `${rate ?? 0}%` }} />
      </span>
    </div>
  );
}

export default async function RequestsPage({
  searchParams,
}: {
  searchParams: Promise<{ periodo?: string; casa?: string; ordem?: string; parlamentar?: string; stakeholder?: string }>;
}) {
  const user = await requireUser();
  const { periodo = "12m", casa = "", ordem = "respondidos", parlamentar = "", stakeholder = "" } = await searchParams;
  const period: Period = periodo in PERIODS ? (periodo as Period) : "12m";
  const house = HOUSES.includes(casa as House) ? (casa as House) : undefined;
  const order: PersonOrder = ordem in PERSON_ORDERS ? (ordem as PersonOrder) : "respondidos";
  // Aberta a partir do cartão de uma pessoa: só os pedidos dela.
  const person = isUuid(parlamentar) ? { legislatorId: parlamentar } : isUuid(stakeholder) ? { stakeholderId: stakeholder } : {};
  const today = todayInSaoPaulo();
  const db = getDb();
  const filters = { from: periodStart(today, period), to: today, house, ...person };
  const [stats, awaiting] = await Promise.all([requestStats(db, user, filters), listAwaitingRequests(db, user, filters)]);
  const { total } = stats;
  const rate = successRate(total.yes, total.no);
  const people = sortPeople(stats.byPerson, order);
  const personName = "legislatorId" in person || "stakeholderId" in person ? (stats.byPerson[0]?.name ?? awaiting[0]?.personName ?? "esta pessoa") : null;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Pedidos">
        Quanto dos pedidos feitos a parlamentares e stakeholders (voto, vista, parecer…) foi atendido. Soma os registros do RelGov e o histórico do CMS antigo. A taxa conta só os
        pedidos já respondidos.
      </PageHeader>

      {personName && (
        <Notice tone="info" title={`Pedidos de ${personName}`}>
          <Link href="/pedidos" className="font-medium text-brand hover:underline">
            Ver os pedidos de todos
          </Link>
        </Notice>
      )}

      <form action="/pedidos" className="flex flex-col gap-3 sm:flex-row sm:items-end">
        {"legislatorId" in person && <input type="hidden" name="parlamentar" value={person.legislatorId} />}
        {"stakeholderId" in person && <input type="hidden" name="stakeholder" value={person.stakeholderId} />}
        <label className="flex flex-1 flex-col gap-1.5 text-sm font-medium text-ink">
          Período
          <select name="periodo" defaultValue={period} className={inputClass}>
            {Object.entries(PERIODS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-1 flex-col gap-1.5 text-sm font-medium text-ink">
          Casa
          <select name="casa" defaultValue={house ?? ""} className={inputClass}>
            <option value="">Todas</option>
            {HOUSES.map((h) => (
              <option key={h} value={h}>
                {HOUSE_LABEL[h]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-1 flex-col gap-1.5 text-sm font-medium text-ink">
          Ordenar pessoas por
          <select name="ordem" defaultValue={order} className={inputClass}>
            {Object.entries(PERSON_ORDERS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <Button type="submit" variant="secondary">
          Filtrar
        </Button>
      </form>

      <section className="grid grid-cols-2 divide-line overflow-hidden rounded-panel border border-line bg-surface shadow-panel sm:grid-cols-4 sm:divide-x [&>*:nth-child(-n+2)]:max-sm:border-b [&>*:nth-child(-n+2)]:max-sm:border-line [&>*:nth-child(odd)]:max-sm:border-r [&>*:nth-child(odd)]:max-sm:border-line">
        <Stat label="Taxa de sucesso" value={rate === null ? "poucos dados" : `${rate}%`} sub={`${total.yes + total.no} respondidos`} testId="stat-taxa" />
        <Stat label="Atendidos" value={total.yes} testId="stat-atendidos" />
        <Stat label="Não atendidos" value={total.no} testId="stat-nao-atendidos" />
        <Stat
          label="Aguardando"
          value={total.pending - stats.pendingFromCms}
          sub={stats.pendingFromCms > 0 ? `e ${stats.pendingFromCms} do CMS antigo, sem resposta` : undefined}
          testId="stat-aguardando"
        />
      </section>

      <Panel title="Por tipo de pedido" icon={<IconListDetails stroke={1.75} />} flush>
        {stats.byKind.length === 0 ? (
          <EmptyState icon={<IconTargetArrow stroke={1.75} />} title="Nenhum pedido neste período">
            Os pedidos entram quando um registro marca o tipo de pedido em &quot;Mais detalhes&quot;.
          </EmptyState>
        ) : (
          <RowList>
            {stats.byKind.map((k) => (
              <li key={k.kind} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-semibold text-ink">{REQUEST_KIND_LABEL[k.kind]}</span>
                  {k.pending > 0 && <span className="block text-[13px] text-ink-faint">{k.pending} aguardando</span>}
                </span>
                <RateMeter t={k} />
              </li>
            ))}
          </RowList>
        )}
      </Panel>

      <Panel id="por-pessoa" title="Por pessoa" icon={<IconUsers stroke={1.75} />} description={`Parlamentares e stakeholders · ${PERSON_ORDERS[order]}`} flush>
        {people.length === 0 ? (
          <EmptyState icon={<IconUsers stroke={1.75} />} title="Ninguém com pedidos neste filtro" />
        ) : (
          <RowList>
            {people.map((p) => {
              const id = p.legislatorId ?? p.stakeholderId!;
              const sub = p.legislatorId ? [p.party, p.house ? houseLabel(p.house) : null].filter(Boolean).join(", ") : "Stakeholder";
              return (
                <li key={id}>
                  <Link
                    href={p.legislatorId ? `/parlamentares/${p.legislatorId}` : `/stakeholders/${p.stakeholderId}`}
                    className="group flex items-center gap-3 px-4 py-3 transition-colors hover:bg-sunken/70 sm:gap-4 sm:px-5"
                  >
                    <LegislatorAvatar id={id} name={p.name} size={40} photo={!!p.legislatorId} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-semibold text-ink group-hover:text-brand">{p.name}</span>
                      <span className="block text-[13px] text-ink-faint">
                        {sub}
                        {p.pending > 0 && ` · ${p.pending} aguardando`}
                        {p.fromCms > 0 && ` · inclui ${p.fromCms} do CMS`}
                      </span>
                      <span className="block text-[13px] text-ink-soft sm:hidden">
                        {p.yes} de {p.yes + p.no}
                      </span>
                    </span>
                    <RateMeter t={p} />
                  </Link>
                </li>
              );
            })}
          </RowList>
        )}
      </Panel>

      <Panel id="aguardando" title="Aguardando resposta" icon={<IconHourglass stroke={1.75} />} description="Do pedido mais antigo para o mais novo" flush>
        {awaiting.length === 0 ? (
          <EmptyState icon={<IconHourglass stroke={1.75} />} title="Nenhum pedido aguardando" />
        ) : (
          <RowList>
            {awaiting.map((a) => (
              <li key={a.partyId} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:gap-4 sm:px-5">
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-semibold text-ink">
                    {a.personName} <span className="font-normal text-ink-soft">· {REQUEST_KIND_LABEL[a.kind]}</span>
                  </span>
                  <span className="block text-[13px] text-ink-faint">
                    {formatDate(a.contactDate)}
                    {a.billId && (
                      <>
                        {" · "}
                        <Link href={`/projetos/${a.billId}`} className="font-medium text-brand hover:underline">
                          {a.billLabel}
                        </Link>
                      </>
                    )}
                    {` · registrado por ${a.authorName}`}
                  </span>
                </span>
                {a.authorId === user.id && <RequestResultButtons partyId={a.partyId} result="aguardando" />}
              </li>
            ))}
          </RowList>
        )}
      </Panel>
    </div>
  );
}
