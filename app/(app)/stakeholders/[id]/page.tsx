import Link from "next/link";
import { personRequestTally } from "@/lib/data/requests";
import { successRate } from "@/lib/requests/kinds";
import { notFound } from "next/navigation";
import { IconCake, IconMail, IconMapPin, IconMessages, IconPencil, IconPencilPlus, IconPhone, IconUserCheck, IconUserOff } from "@tabler/icons-react";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth/guard";
import { getStakeholder } from "@/lib/data/stakeholders";
import { listContactsForStakeholder } from "@/lib/data/contacts";
import { SPHERE_LABEL, type Sphere } from "@/lib/stakeholders/validate";
import { birthdayLabel } from "@/lib/stakeholders/birthdays";
import { formatDate } from "@/lib/labels";
import { ContactList } from "@/components/contact-list";
import { LegislatorAvatar } from "@/components/legislator-avatar";
import { ButtonLink } from "@/components/ui/button";
import { Badge, EmptyState, Notice } from "@/components/ui/feedback";
import { PageHeader, Panel } from "@/components/ui/layout";
import { setActiveAction } from "../actions";

export const metadata = { title: "Stakeholder" };

export default async function StakeholderPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ salvo?: string; novo?: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const { salvo, novo } = await searchParams;
  const db = getDb();
  const s = await getStakeholder(db, user, id);
  if (!s) notFound();
  const [contacts, requests] = await Promise.all([listContactsForStakeholder(db, user, id), personRequestTally(db, user, { stakeholderId: id })]);
  const requestRate = successRate(requests.yes, requests.no);
  const last = contacts[0];

  return (
    <div className="flex flex-col gap-6">
      {novo === "1" && <Notice tone="ok">Stakeholder cadastrado. Já dá para marcar com @ nos registros.</Notice>}
      {salvo === "1" && <Notice tone="ok">Dados salvos.</Notice>}

      <PageHeader
        back={{ href: "/stakeholders", label: "Stakeholders" }}
        kicker={
          <>
            {s.sphere && <Badge>{SPHERE_LABEL[s.sphere as Sphere]}</Badge>}
            {!s.active && <Badge tone="warn">Saiu do cargo</Badge>}
          </>
        }
        title={
          <span className="flex items-center gap-3">
            <LegislatorAvatar id={s.id} name={s.name} size={48} photo={false} />
            {s.name}
          </span>
        }
        actions={
          s.active && (
            <ButtonLink href={`/registros/novo?stakeholder=${s.id}`} icon={<IconPencilPlus stroke={2} />} className="max-sm:hidden">
              Registrar contato
            </ButtonLink>
          )
        }
      >
        <p className="font-medium text-ink">{s.role}</p>
        {s.organization && <p>{s.organization}</p>}
        <div className="mt-2 flex flex-col gap-0.5 text-sm">
          {s.city && (
            <span className="flex min-h-8 items-center gap-1.5">
              <IconMapPin className="size-4 text-ink-faint" stroke={1.75} aria-hidden />
              {s.city}
            </span>
          )}
          {s.birthDay && (
            <span className="flex min-h-8 items-center gap-1.5">
              <IconCake className="size-4 text-ink-faint" stroke={1.75} aria-hidden />
              Aniversário: {birthdayLabel(s)}
            </span>
          )}
          {s.email && (
            <a href={`mailto:${s.email}`} className="flex min-h-8 w-fit items-center gap-1.5 hover:text-brand">
              <IconMail className="size-4 text-ink-faint" stroke={1.75} aria-hidden />
              {s.email}
            </a>
          )}
          {s.phone && (
            <a href={`tel:${s.phone.replace(/[^\d+]/g, "")}`} className="flex min-h-8 w-fit items-center gap-1.5 hover:text-brand">
              <IconPhone className="size-4 text-ink-faint" stroke={1.75} aria-hidden />
              {s.phone}
            </a>
          )}
        </div>
        {s.notes && <p className="mt-2 whitespace-pre-line">{s.notes}</p>}
        {requests.yes + requests.no + requests.pending > 0 && (
          <p className="mt-2 text-sm">
            <Link href={`/pedidos?stakeholder=${s.id}&periodo=tudo`} className="font-medium text-ink hover:text-brand hover:underline">
              Pedidos atendidos
            </Link>
            : <span className="tabular font-semibold text-ink">{requestRate === null ? "poucos dados" : `${requestRate}%`}</span>{" "}
            <span className="text-ink-faint">
              ({requests.yes} de {requests.yes + requests.no} respondidos · {requests.pending} aguardando)
            </span>
          </p>
        )}
      </PageHeader>

      {/* No celular o botão fica abaixo do cabeçalho, em largura total, para não espremer o nome. */}
      {s.active && (
        <ButtonLink href={`/registros/novo?stakeholder=${s.id}`} icon={<IconPencilPlus stroke={2} />} className="w-full sm:hidden">
          Registrar contato
        </ButtonLink>
      )}

      <Panel
        title="Histórico de ações"
        icon={<IconMessages stroke={1.75} />}
        description={contacts.length ? `${contacts.length} registro${contacts.length > 1 ? "s" : ""}${last ? `, o último em ${formatDate(last.contactDate)}` : ""}` : undefined}
        flush
      >
        <ContactList
          contacts={contacts}
          userId={user.id}
          empty={
            <EmptyState icon={<IconMessages stroke={1.75} />} title="Nenhum contato registrado com esta pessoa">
              Ao registrar um contato, marque a pessoa com @ no assunto ou escolha em “Com quem”.
            </EmptyState>
          }
        />
      </Panel>

      <div className="flex flex-wrap gap-x-4 gap-y-2 border-t border-line pt-4">
        <ButtonLink href={`/stakeholders/${s.id}/editar`} variant="ghost" size="sm" icon={<IconPencil stroke={1.75} />}>
          Editar dados
        </ButtonLink>
        <form action={setActiveAction}>
          <input type="hidden" name="id" value={s.id} />
          <input type="hidden" name="active" value={s.active ? "0" : "1"} />
          <button type="submit" className="flex h-9 items-center gap-1.5 rounded-control px-3 text-sm text-ink-soft hover:bg-sunken hover:text-ink">
            {s.active ? <IconUserOff className="size-4" stroke={1.75} aria-hidden /> : <IconUserCheck className="size-4" stroke={1.75} aria-hidden />}
            {s.active ? "Saiu do cargo (desativar)" : "Voltou ao cargo (reativar)"}
          </button>
        </form>
      </div>
      {s.active && <p className="-mt-4 text-[13px] text-ink-faint">Quem sai do cargo some da @ e das listas; esta página e o histórico continuam.</p>}
    </div>
  );
}
