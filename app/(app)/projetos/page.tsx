import Link from "next/link";
import { IconBriefcase, IconChevronRight, IconDownload, IconFileText, IconPlus, IconScale, IconSearch, IconSettings, IconSpeakerphone, IconTemperature } from "@tabler/icons-react";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth/guard";
import { listBills } from "@/lib/data/bills";
import { billLabel, summaryText } from "@/lib/labels";
import { originLabel } from "@/lib/manual";
import { Button, ButtonLink } from "@/components/ui/button";
import { inputClass } from "@/components/ui/field";
import { Badge, EmptyState } from "@/components/ui/feedback";
import { PageHeader, Panel, RowList } from "@/components/ui/layout";

export const metadata = { title: "Projetos" };

export default async function BillsPage({ searchParams }: { searchParams: Promise<{ q?: string; meus?: string }> }) {
  const user = await requireUser();
  const { q = "", meus } = await searchParams;
  const mine = meus === "1";
  const bills = await listBills(getDb(), user, { q, mine });
  const filtered = !!q || mine;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Projetos acompanhados"
        actions={
          <ButtonLink href="/projetos/novo" icon={<IconPlus stroke={2} />}>
            Acompanhar
          </ButtonLink>
        }
      />

      <form action="/projetos" role="search" className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <IconSearch className="pointer-events-none absolute top-1/2 left-3 size-[18px] -translate-y-1/2 text-ink-faint" stroke={1.75} />
          <input name="q" defaultValue={q} placeholder="Número, palavra da ementa ou local" aria-label="Buscar projeto" className={`${inputClass} pl-10`} />
        </div>
        <div className="flex items-center justify-between gap-3">
          <label className="flex h-11 cursor-pointer items-center gap-2.5 rounded-control border border-line-strong bg-surface px-3 text-sm text-ink has-checked:border-brand has-checked:bg-brand-soft has-checked:text-brand">
            <input type="checkbox" name="meus" value="1" defaultChecked={mine} className="size-[18px] accent-brand" />
            Só os meus
          </label>
          <Button type="submit" variant="secondary">
            Buscar
          </Button>
        </div>
      </form>

      <Panel flush description={undefined}>
        {bills.length === 0 ? (
          <EmptyState
            icon={<IconFileText stroke={1.75} />}
            title={filtered ? "Nenhum projeto encontrado" : "Nenhum projeto acompanhado ainda"}
            action={!filtered ? <ButtonLink href="/projetos/novo" variant="secondary" icon={<IconPlus stroke={2} />}>Acompanhar projeto</ButtonLink> : undefined}
          >
            {filtered ? "Tente outro número, outra palavra ou tire o filtro Só os meus." : "Informe a Casa e o número; ementa e autoria vêm da fonte oficial."}
          </EmptyState>
        ) : (
          <RowList>
            {bills.map((b) => (
              <li key={b.id}>
                <Link href={`/projetos/${b.id}`} className="group flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-sunken/70 sm:px-5">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="tabular text-[15px] font-semibold text-ink group-hover:text-brand">{billLabel(b)}</span>
                      <Badge tone={b.house === "manual" ? "gold" : "neutral"}>{originLabel(b)}</Badge>
                      {b.nickname && <span className="text-sm font-semibold text-brand-deep">{b.nickname}</span>}
                    </div>
                    <p className={`mt-1 line-clamp-2 max-w-[68ch] text-sm leading-snug ${b.summary ? "text-ink-soft" : "text-warn"}`}>{summaryText(b)}</p>
                    <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[13px] text-ink-faint">
                      {b.statusText && <span className="font-medium text-brand-deep">{b.statusText}</span>}
                      <span>{b.ownerName ? `Responsável: ${b.ownerName}` : "Sem responsável"}</span>
                    </p>
                  </div>
                  <IconChevronRight className="size-[18px] shrink-0 text-line-strong group-hover:text-brand" stroke={1.75} />
                </Link>
              </li>
            ))}
          </RowList>
        )}
      </Panel>

      {/* No computador, estes atalhos estão na barra lateral. */}
      <div className="flex flex-wrap gap-2 lg:hidden">
        <ButtonLink href="/relacionamento" variant="ghost" size="sm" icon={<IconTemperature stroke={1.75} />}>
          Relacionamento
        </ButtonLink>
        <ButtonLink href="/stakeholders" variant="ghost" size="sm" icon={<IconBriefcase stroke={1.75} />}>
          Stakeholders
        </ButtonLink>
        <ButtonLink href="/aderencia" variant="ghost" size="sm" icon={<IconScale stroke={1.75} />}>
          Aderência
        </ButtonLink>
        <ButtonLink href="/mobilizacao" variant="ghost" size="sm" icon={<IconSpeakerphone stroke={1.75} />}>
          Mobilização
        </ButtonLink>
        <ButtonLink href="/exportar" variant="ghost" size="sm" icon={<IconDownload stroke={1.75} />}>
          Exportar dados
        </ButtonLink>
        {user.role === "admin" && (
          <ButtonLink href="/admin" variant="ghost" size="sm" icon={<IconSettings stroke={1.75} />}>
            Administração
          </ButtonLink>
        )}
      </div>
    </div>
  );
}
