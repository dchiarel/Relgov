import { notFound } from "next/navigation";
import { IconCheckbox, IconMessages, IconPencilPlus } from "@tabler/icons-react";
import { legislatorAdherence } from "@/lib/data/votes";
import { AdherenceList, AdherenceMeter } from "@/components/adherence-panel";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth/guard";
import { listContactsForLegislator } from "@/lib/data/contacts";
import { getLegislator } from "@/lib/data/pickers";
import { isUuid } from "@/lib/ids";
import { houseLabel } from "@/lib/labels";
import { ContactList } from "@/components/contact-list";
import { ButtonLink } from "@/components/ui/button";
import { Badge, EmptyState } from "@/components/ui/feedback";
import { PageHeader, Panel } from "@/components/ui/layout";

export const metadata = { title: "Parlamentar" };

export default async function LegislatorPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const db = getDb();
  const legislator = await getLegislator(db, user, id);
  if (!legislator) notFound();
  const contacts = await listContactsForLegislator(db, user, id);
  const record = await legislatorAdherence(db, user, id);
  const party = legislator.party ? (legislator.house === "alrs" || !legislator.state ? legislator.party : `${legislator.party}-${legislator.state}`) : null;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        kicker={
          <>
            <Badge>{houseLabel(legislator.house)}</Badge>
            {party && <span className="font-medium text-ink-soft">{party}</span>}
            {!legislator.active && <Badge tone="warn">Fora de exercício</Badge>}
          </>
        }
        title={legislator.name}
        actions={
          <ButtonLink href={`/registros/novo?parlamentar=${legislator.id}`} icon={<IconPencilPlus stroke={2} />} className="max-sm:hidden">
            Registrar contato
          </ButtonLink>
        }
      />
      <ButtonLink href={`/registros/novo?parlamentar=${legislator.id}`} size="lg" icon={<IconPencilPlus stroke={2} />} className="sm:hidden">
        Registrar contato
      </ButtonLink>
      <Panel
        title="Aderência"
        description={
          record.summary.counted
            ? `Votou com a Fecomércio em ${record.summary.aligned} de ${record.summary.counted} ${record.summary.counted === 1 ? "votação" : "votações"}`
            : "Sem votos que entrem na conta"
        }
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
