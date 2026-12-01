import Link from "next/link";
import { IconSearch, IconTemperature } from "@tabler/icons-react";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth/guard";
import { todayInSaoPaulo } from "@/lib/dates";
import { formatDate } from "@/lib/labels";
import { REL_GROUPS, filterRelationship, listRelationship, type RelGroup, type RelPerson } from "@/lib/data/relationship";
import { BLUE, HEAT, LEVEL_LABEL, NEUTRAL, RED, heatColor, heatLevel, sinceLabel, type HeatLevel } from "@/lib/relationship/heat";
import { LegislatorAvatar } from "@/components/legislator-avatar";
import { inputClass } from "@/components/ui/field";
import { EmptyState } from "@/components/ui/feedback";
import { PageHeader, Panel } from "@/components/ui/layout";

export const metadata = { title: "Relacionamento" };

const GROUP_LABEL: Record<RelGroup, string> = {
  alrs: "Dep. estaduais",
  camara: "Dep. federais",
  senado: "Senadores",
  stakeholder: "Stakeholders",
};

const LEVELS: HeatLevel[] = ["frio", "esfriando", "quente", "nunca"];

function href(group: string, q: string) {
  const p = new URLSearchParams();
  if (group) p.set("grupo", group);
  if (q) p.set("q", q);
  const s = p.toString();
  return s ? `/relacionamento?${s}` : "/relacionamento";
}

function Swatch({ days, size = 12 }: { days: number | null; size?: number }) {
  return (
    <span
      aria-hidden
      style={{ width: size, height: size, background: days === null ? "transparent" : heatColor(days), borderColor: days === null ? NEUTRAL : "transparent" }}
      className="inline-block shrink-0 rounded-full border-[1.5px]"
    />
  );
}

function Row({ p }: { p: RelPerson }) {
  return (
    <li id={`p-${p.id}`} className="scroll-mt-24 target:bg-brand-soft">
      <Link href={p.href} className="flex min-h-16 items-center gap-3 px-4 py-3 transition-colors hover:bg-sunken sm:px-5">
        <LegislatorAvatar id={p.id} name={p.name} size={40} photo={p.photo} />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate text-[15px] font-medium text-ink">{p.name}</span>
          <span className="truncate text-[13px] text-ink-faint">{p.sub}</span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-0.5 text-right">
          <span className="flex items-center gap-1.5 text-[14px] font-medium text-ink">
            <Swatch days={p.days} />
            {sinceLabel(p.days)}
          </span>
          {p.lastDate && (
            <span className="max-w-[9rem] truncate text-[12px] text-ink-faint">
              {formatDate(p.lastDate)}
              {p.lastBy && ` · ${p.lastBy.split(" ")[0]}`}
            </span>
          )}
        </span>
      </Link>
    </li>
  );
}

export default async function RelacionamentoPage({ searchParams }: { searchParams: Promise<{ grupo?: string | string[]; q?: string | string[] }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const grupo = typeof sp.grupo === "string" ? sp.grupo : "";
  const q = typeof sp.q === "string" ? sp.q.slice(0, 100) : "";
  const group = REL_GROUPS.includes(grupo as RelGroup) ? grupo : "";
  const all = await listRelationship(getDb(), user, todayInSaoPaulo());
  const inGroup = filterRelationship(all, { group });
  const list = filterRelationship(inGroup, { q });
  const contacted = list.filter((p) => p.days !== null);
  const never = list.filter((p) => p.days === null);
  const counts = Object.fromEntries(LEVELS.map((l) => [l, list.filter((p) => heatLevel(p.days) === l).length])) as Record<HeatLevel, number>;
  const warmPct = (HEAT.warmDays / HEAT.coldDays) * 100;

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Relacionamento">
        <p>
          Há quanto tempo a equipe não fala com cada parlamentar e stakeholder. Azul até {HEAT.warmDays} dias; vermelho depois de {HEAT.coldDays}. Toque numa
          pessoa para registrar um contato.
        </p>
      </PageHeader>

      <nav aria-label="Grupos" className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
        {[{ key: "", label: "Todos", n: all.length }, ...REL_GROUPS.map((g) => ({ key: g, label: GROUP_LABEL[g], n: all.filter((p) => p.group === g).length }))].map((t) => {
          const active = t.key === group;
          return (
            <Link
              key={t.key || "todos"}
              href={href(t.key, q)}
              aria-current={active ? "page" : undefined}
              className={`flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-[14px] font-medium transition-colors ${
                active ? "border-brand bg-brand text-white" : "border-line-strong bg-surface text-ink-soft hover:bg-sunken"
              }`}
            >
              {t.label}
              <span className={active ? "text-white/80" : "text-ink-faint"}>{t.n}</span>
            </Link>
          );
        })}
      </nav>

      <Panel>
        <div className="flex flex-col gap-4">
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
            {LEVELS.map((l) => (
              <div key={l} className="flex items-center gap-2">
                <dt className="flex items-center gap-2 text-[14px] text-ink-soft">
                  <Swatch days={l === "frio" ? HEAT.coldDays + 1 : l === "esfriando" ? HEAT.warmDays + 30 : l === "quente" ? 0 : null} />
                  {LEVEL_LABEL[l]}
                </dt>
                <dd className="ml-auto text-[15px] font-semibold text-ink tabular-nums sm:ml-0">{counts[l]}</dd>
              </div>
            ))}
          </dl>

          {list.length > 0 && (
            <div aria-hidden className="grid grid-cols-[repeat(auto-fill,minmax(16px,1fr))] gap-[3px]">
              {[...contacted, ...never].map((p) => (
                <a
                  key={p.id}
                  href={`#p-${p.id}`}
                  tabIndex={-1}
                  title={`${p.name}: ${sinceLabel(p.days)}`}
                  style={{ background: p.days === null ? "transparent" : heatColor(p.days), borderColor: p.days === null ? NEUTRAL : "transparent" }}
                  className="aspect-square rounded-[3px] border-[1.5px] transition-transform hover:scale-125"
                />
              ))}
            </div>
          )}

          <div aria-hidden className="flex flex-col gap-1">
            <div
              className="h-2 rounded-full"
              style={{ background: `linear-gradient(90deg, ${BLUE} 0%, ${BLUE} ${warmPct}%, ${NEUTRAL} ${(warmPct + 100) / 2}%, ${RED} 100%)` }}
            />
            <div className="relative h-4 text-[12px] text-ink-faint">
              <span className="absolute left-0">hoje</span>
              <span className="absolute -translate-x-1/2" style={{ left: `${warmPct}%` }}>
                {HEAT.warmDays} dias
              </span>
              <span className="absolute right-0">{HEAT.coldDays}+</span>
            </div>
          </div>
        </div>
      </Panel>

      <form method="get" role="search" className="flex items-end gap-2">
        {group && <input type="hidden" name="grupo" value={group} />}
        <label className="flex min-w-0 flex-1 flex-col gap-1 text-[13px] font-medium text-ink-soft">
          Buscar
          <span className="relative">
            <IconSearch className="pointer-events-none absolute top-1/2 left-3 size-[18px] -translate-y-1/2 text-ink-faint" stroke={1.75} aria-hidden />
            <input name="q" defaultValue={q} placeholder="Nome, partido ou cargo" className={`${inputClass} pl-10`} />
          </span>
        </label>
        <button type="submit" className="h-11 rounded-control border border-line-strong bg-surface px-4 text-[15px] font-medium text-ink hover:bg-sunken">
          Buscar
        </button>
      </form>

      {list.length === 0 ? (
        <Panel>
          <EmptyState icon={<IconTemperature stroke={1.75} />} title="Ninguém encontrado">
            {q ? "Tente outra palavra ou outro grupo." : "Não há ninguém neste grupo ainda."}
          </EmptyState>
        </Panel>
      ) : (
        <>
          {contacted.length > 0 && (
            <Panel flush title="Do mais frio ao mais quente" description="Pelo último contato registrado como concluído.">
              <ul className="divide-y divide-line">
                {contacted.map((p) => (
                  <Row key={p.id} p={p} />
                ))}
              </ul>
            </Panel>
          )}
          {never.length > 0 && (
            <Panel flush title={`Sem contato registrado (${never.length})`} description="Ninguém da equipe registrou contato com estas pessoas.">
              <ul className="divide-y divide-line">
                {never.map((p) => (
                  <Row key={p.id} p={p} />
                ))}
              </ul>
            </Panel>
          )}
        </>
      )}
    </div>
  );
}
