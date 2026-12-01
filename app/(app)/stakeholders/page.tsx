import Link from "next/link";
import { IconBriefcase, IconCake, IconPlus, IconSearch } from "@tabler/icons-react";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth/guard";
import { listStakeholders, stakeholderSub } from "@/lib/data/stakeholders";
import { listUpcomingBirthdays } from "@/lib/data/birthdays";
import { BIRTHDAY_WINDOW, inDaysLabel } from "@/lib/stakeholders/birthdays";
import { todayInSaoPaulo } from "@/lib/dates";
import { SPHERES, SPHERE_LABEL, type Sphere } from "@/lib/stakeholders/validate";
import { LegislatorAvatar } from "@/components/legislator-avatar";
import { ButtonLink } from "@/components/ui/button";
import { inputClass } from "@/components/ui/field";
import { Badge, EmptyState } from "@/components/ui/feedback";
import { PageHeader, Panel } from "@/components/ui/layout";

export const metadata = { title: "Stakeholders" };

export default async function StakeholdersPage({ searchParams }: { searchParams: Promise<{ q?: string; esfera?: string; inativos?: string }> }) {
  const user = await requireUser();
  const { q = "", esfera = "", inativos } = await searchParams;
  const sphere = SPHERES.includes(esfera as Sphere) ? esfera : "";
  const [list, birthdays] = await Promise.all([
    listStakeholders(getDb(), user, { q, sphere: sphere || undefined, includeInactive: inativos === "1" }),
    listUpcomingBirthdays(getDb(), user, todayInSaoPaulo()),
  ]);

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Stakeholders"
        actions={
          <ButtonLink href="/stakeholders/novo" icon={<IconPlus stroke={2} />}>
            Novo stakeholder
          </ButtonLink>
        }
      >
        <p>Secretários, ministros, governadores, prefeitos e outras pessoas fora do Legislativo. Marque-os com @ ao registrar um contato.</p>
      </PageHeader>

      <Panel
        title={`Aniversariantes dos próximos ${BIRTHDAY_WINDOW} dias`}
        icon={<IconCake stroke={1.75} />}
        description={birthdays.length ? undefined : "Ninguém faz aniversário nesse período. Cadastre a data de nascimento em “Editar dados”."}
        flush
      >
        {birthdays.length > 0 && (
          <ul className="divide-y divide-line">
            {birthdays.map((b) => (
              <li key={b.id}>
                <Link href={b.href} className="flex min-h-16 items-center gap-3 px-4 py-3 transition-colors hover:bg-sunken sm:px-5">
                  <LegislatorAvatar id={b.id} name={b.name} size={40} photo={b.photo} />
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="truncate text-[15px] font-medium text-ink">{b.name}</span>
                    <span className="truncate text-[13px] text-ink-faint">{b.sub}</span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-0.5 text-right">
                    <span className={`text-[14px] font-medium ${b.inDays === 0 ? "text-brand" : "text-ink"}`}>{inDaysLabel(b.inDays)}</span>
                    <span className="text-[12px] text-ink-faint">
                      {b.date.slice(8, 10)}/{b.date.slice(5, 7)}
                      {b.turning !== null && ` · faz ${b.turning} anos`}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <form method="get" className="flex flex-wrap items-end gap-2">
        <label className="flex min-w-48 flex-[2] flex-col gap-1 text-[13px] font-medium text-ink-soft">
          Buscar
          <span className="relative">
            <IconSearch className="pointer-events-none absolute top-1/2 left-3 size-[18px] -translate-y-1/2 text-ink-faint" stroke={1.75} aria-hidden />
            <input name="q" defaultValue={q} placeholder="Nome, cargo, órgão ou cidade" className={`${inputClass} pl-10`} />
          </span>
        </label>
        <label className="flex min-w-36 flex-1 flex-col gap-1 text-[13px] font-medium text-ink-soft">
          Esfera
          <select name="esfera" defaultValue={sphere} className={inputClass}>
            <option value="">Todas</option>
            {SPHERES.map((s) => (
              <option key={s} value={s}>
                {SPHERE_LABEL[s]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex h-11 items-center gap-2 text-sm text-ink-soft">
          <input type="checkbox" name="inativos" value="1" defaultChecked={inativos === "1"} className="size-[18px] accent-brand" />
          Mostrar quem saiu do cargo
        </label>
        <button type="submit" className="h-11 rounded-control border border-line-strong bg-surface px-4 text-[15px] font-medium text-ink hover:bg-sunken">
          Filtrar
        </button>
      </form>

      <Panel flush>
        {list.length ? (
          <ul className="divide-y divide-line">
            {list.map((s) => (
              <li key={s.id}>
                <Link href={`/stakeholders/${s.id}`} className="flex min-h-16 items-center gap-3 px-4 py-3 transition-colors hover:bg-sunken sm:px-5">
                  <LegislatorAvatar id={s.id} name={s.name} size={40} photo={false} />
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-[15px] font-medium text-ink">{s.name}</span>
                    <span className="line-clamp-1 text-[13px] text-ink-faint">{stakeholderSub(s)}</span>
                  </span>
                  {s.sphere && <Badge>{SPHERE_LABEL[s.sphere as Sphere]}</Badge>}
                  {!s.active && <Badge tone="warn">Saiu do cargo</Badge>}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            icon={<IconBriefcase stroke={1.75} />}
            title={q || sphere ? "Ninguém encontrado com esse filtro" : "Nenhum stakeholder cadastrado"}
            action={!q && !sphere ? <ButtonLink href="/stakeholders/novo" variant="secondary">Cadastrar o primeiro</ButtonLink> : undefined}
          >
            {q || sphere ? "Tente outra palavra ou limpe a esfera." : "Cadastre quem a equipe procura fora do Legislativo para registrar os contatos com essa pessoa."}
          </EmptyState>
        )}
      </Panel>
    </div>
  );
}
