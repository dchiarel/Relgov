import { notFound } from "next/navigation";
import { IconCake, IconCheckbox, IconMail, IconMessages, IconPencilPlus, IconUsersGroup } from "@tabler/icons-react";
import { legislatorAdherence } from "@/lib/data/votes";
import { AdherenceList, AdherenceMeter } from "@/components/adherence-panel";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth/guard";
import { listContactsForLegislator } from "@/lib/data/contacts";
import { personRequestTally } from "@/lib/data/requests";
import { successRate } from "@/lib/requests/kinds";
import { getLegislator } from "@/lib/data/pickers";
import { getCommittees } from "@/lib/data/legislators";
import { isUuid } from "@/lib/ids";
import { formatDate, houseLabel } from "@/lib/labels";
import { sourceFor, type Committee } from "@/lib/sources";
import { ContactList } from "@/components/contact-list";
import { birthdayLabel } from "@/lib/stakeholders/birthdays";
import { LegislatorBirthForm } from "./birth-form";
import { LegislatorAvatar } from "@/components/legislator-avatar";
import { ButtonLink } from "@/components/ui/button";
import { Badge, EmptyState } from "@/components/ui/feedback";
import { Panel, RowList } from "@/components/ui/layout";
import Link from "next/link";
import { IconChevronLeft } from "@tabler/icons-react";

export const metadata = { title: "Parlamentar" };

/** A fonte de comissões pode demorar: depois de 4 segundos, a tela segue com o que estava guardado. */
async function committeesWithin(promise: Promise<{ list: Committee[]; supported: boolean }>, fallback: { list: Committee[]; supported: boolean }) {
  return Promise.race([promise, new Promise<typeof fallback>((resolve) => setTimeout(() => resolve(fallback), 4000))]);
}

function Stat({ label, value, sub }: { label: React.ReactNode; value: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 px-4 py-3 sm:px-5">
      <span className="text-[13px] text-ink-faint">{label}</span>
      <span className="tabular text-xl leading-tight font-semibold text-ink">{value}</span>
      {sub && <span className="text-[13px] text-ink-soft">{sub}</span>}
    </div>
  );
}

export default async function LegislatorPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const db = getDb();
  const legislator = await getLegislator(db, user, id);
  if (!legislator) notFound();
  const [contacts, record, committees, requests] = await Promise.all([
    listContactsForLegislator(db, user, id),
    legislatorAdherence(db, user, id),
    committeesWithin(getCommittees(db, user, id, (h) => sourceFor(h)), { list: legislator.committees ?? [], supported: legislator.house !== "alrs" }),
    personRequestTally(db, user, { legislatorId: id }),
  ]);
  const requestRate = successRate(requests.yes, requests.no);
  const party = legislator.party ? (legislator.house === "alrs" || !legislator.state ? legislator.party : `${legislator.party}-${legislator.state}`) : null;
  const role = legislator.house === "senado" ? "Senado Federal" : legislator.house === "camara" ? "Câmara dos Deputados" : "Assembleia Legislativa do RS";
  const last = contacts[0];
  const { aligned, counted } = record.summary;
  const titulares = committees.list.filter((c) => /titular|presidente|relator|vice/i.test(c.role));
  const outras = committees.list.filter((c) => !titulares.includes(c));

  return (
    <div className="flex flex-col gap-6">
      <Link href="/aderencia" className="-ml-1.5 flex min-h-9 w-fit items-center gap-0.5 rounded-control pr-2 text-sm text-ink-soft hover:text-brand">
        <IconChevronLeft className="size-[18px]" stroke={1.75} />
        Parlamentares
      </Link>

      <section className="overflow-hidden rounded-panel border border-line bg-surface shadow-panel">
        <div className="relative bg-brand px-4 pt-4 pb-12 sm:px-6">
          <div aria-hidden className="absolute inset-x-0 bottom-0 h-1 bg-gold" />
          <p className="text-[13px] font-medium text-white/85">{role}</p>
        </div>
        <div className="relative px-4 sm:px-6">
          <LegislatorAvatar id={legislator.id} name={legislator.name} size={96} className="-mt-12 ring-4 ring-surface" />
        </div>
        <div className="flex flex-col gap-4 px-4 pt-3 pb-5 sm:flex-row sm:items-end sm:gap-5 sm:px-6">
          <div className="min-w-0 flex-1">
            <div className="mb-1.5 flex flex-wrap items-center gap-2">
              <Badge>{houseLabel(legislator.house)}</Badge>
              {party && <Badge tone="brand">{party}</Badge>}
              {!legislator.active && <Badge tone="warn">Fora de exercício</Badge>}
            </div>
            <h1 className="text-[1.5rem] leading-tight font-semibold tracking-[-0.01em] text-ink sm:text-[1.75rem]">{legislator.name}</h1>
            {legislator.email && (
              <a href={`mailto:${legislator.email}`} className="mt-1.5 flex min-h-9 w-fit items-center gap-1.5 text-sm text-ink-soft hover:text-brand">
                <IconMail className="size-4" stroke={1.75} aria-hidden />
                {legislator.email}
              </a>
            )}
            {legislator.birthDay && (
              <p className="flex min-h-9 items-center gap-1.5 text-sm text-ink-soft">
                <IconCake className="size-4" stroke={1.75} aria-hidden />
                Aniversário: {birthdayLabel(legislator)}
              </p>
            )}
            {legislator.house === "alrs" && (
              <LegislatorBirthForm
                id={legislator.id}
                initial={{
                  birthDay: legislator.birthDay ? String(legislator.birthDay) : "",
                  birthMonth: legislator.birthMonth ? String(legislator.birthMonth) : "",
                  birthYear: legislator.birthYear ? String(legislator.birthYear) : "",
                }}
              />
            )}
          </div>
          <ButtonLink href={`/registros/novo?parlamentar=${legislator.id}`} icon={<IconPencilPlus stroke={2} />} className="w-full sm:w-auto">
            Registrar contato
          </ButtonLink>
        </div>
        <div className="grid grid-cols-1 divide-y divide-line border-t border-line sm:grid-cols-4 sm:divide-x sm:divide-y-0">
          <Stat
            label="Aderência à Fecomércio"
            value={counted ? `${Math.round((aligned / counted) * 100)}%` : "sem dado"}
            sub={counted ? `${aligned} de ${counted} ${counted === 1 ? "votação" : "votações"}` : "Nenhum voto na conta ainda"}
          />
          <Stat label="Contatos registrados" value={contacts.length} sub={last ? `Último em ${formatDate(last.contactDate)}` : "Nenhum ainda"} />
          <Stat
            label="Comissões e órgãos"
            value={committees.supported ? committees.list.length : "—"}
            sub={committees.supported ? `${titulares.length} como titular` : "A ALRS não publica"}
          />
          <Stat
            label={
              <Link href={`/pedidos?parlamentar=${legislator.id}&periodo=tudo`} className="hover:text-brand hover:underline">
                Pedidos atendidos
              </Link>
            }
            value={requestRate === null ? "poucos dados" : `${requestRate}%`}
            sub={`${requests.yes} de ${requests.yes + requests.no} respondidos · ${requests.pending} aguardando`}
          />
        </div>
      </section>

      <Panel
        id="comissoes"
        title="Comissões e órgãos"
        description={committees.supported ? "Composição atual, segundo a fonte oficial" : undefined}
        flush
      >
        {!committees.supported ? (
          <p className="px-4 py-4 text-sm text-ink-soft sm:px-5">A Assembleia Legislativa não publica as comissões de cada deputado em formato que o sistema consiga ler.</p>
        ) : committees.list.length === 0 ? (
          <EmptyState icon={<IconUsersGroup stroke={1.75} />} title="Nenhuma comissão informada">
            A fonte oficial não lista comissões atuais para este parlamentar, ou não respondeu agora.
          </EmptyState>
        ) : (
          <RowList>
            {[...titulares, ...outras].map((c, i) => (
              <li key={`${c.acronym}-${c.role}-${i}`} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                <span className="tabular flex h-8 min-w-14 shrink-0 items-center justify-center rounded-control bg-brand-soft px-2 text-xs font-semibold text-brand">{c.acronym}</span>
                <span className="min-w-0 flex-1 text-sm text-ink">{c.name}</span>
                <Badge tone={titulares.includes(c) ? "gold" : "neutral"}>{c.role || "Membro"}</Badge>
              </li>
            ))}
          </RowList>
        )}
      </Panel>

      <Panel
        title="Aderência"
        description={counted ? `Votou com a Fecomércio em ${aligned} de ${counted} ${counted === 1 ? "votação" : "votações"}` : "Sem votos que entrem na conta"}
        actions={<AdherenceMeter {...record.summary} />}
        flush
      >
        {record.votes.length ? (
          <AdherenceList votes={record.votes} />
        ) : (
          <EmptyState icon={<IconCheckbox stroke={1.75} />} title="Nenhum voto registrado">
            Os votos deste parlamentar aparecem aqui quando forem lançados nas votações dos projetos.
          </EmptyState>
        )}
      </Panel>

      <Panel title="Histórico de contatos" description={contacts.length ? `${contacts.length} registro${contacts.length > 1 ? "s" : ""}` : undefined} flush>
        <ContactList
          contacts={contacts}
          userId={user.id}
          empty={
            <EmptyState icon={<IconMessages stroke={1.75} />} title="Nenhum contato registrado com este parlamentar">
              Conversas com o parlamentar ou com a assessoria dele aparecem aqui.
            </EmptyState>
          }
        />
      </Panel>
    </div>
  );
}
