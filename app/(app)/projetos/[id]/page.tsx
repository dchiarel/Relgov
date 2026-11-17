import { notFound } from "next/navigation";
import { IconMessages, IconPencilPlus } from "@tabler/icons-react";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth/guard";
import { getBill, listTeam } from "@/lib/data/bills";
import { listContactsForBill } from "@/lib/data/contacts";
import { isUuid } from "@/lib/ids";
import { billLabel, houseLabel, summaryText } from "@/lib/labels";
import { ContactList } from "@/components/contact-list";
import { ButtonLink } from "@/components/ui/button";
import { inputClass } from "@/components/ui/field";
import { Badge, EmptyState, Notice } from "@/components/ui/feedback";
import { PageHeader, Panel } from "@/components/ui/layout";
import { setOwnerAction, untrackAction } from "../actions";

export const metadata = { title: "Projeto" };

export default async function BillPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ salvo?: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const { salvo } = await searchParams;
  const db = getDb();
  const bill = await getBill(db, user, id);
  if (!bill) notFound();
  const team = await listTeam(db, user);
  const contacts = await listContactsForBill(db, user, id);

  return (
    <div className="flex flex-col gap-6">
      {salvo === "1" && <Notice tone="ok">Registro salvo.</Notice>}

      <PageHeader
        back={{ href: "/projetos", label: "Projetos" }}
        kicker={
          <>
            <Badge>{houseLabel(bill.house)}</Badge>
            {!bill.tracked && <Badge tone="warn">Não acompanhado</Badge>}
          </>
        }
        title={<span className="tabular">{billLabel(bill)}</span>}
        actions={
          <ButtonLink href={`/registros/novo?projeto=${bill.id}`} icon={<IconPencilPlus stroke={2} />} className="max-sm:hidden">
            Registrar contato
          </ButtonLink>
        }
      >
        <p className={bill.summary ? "" : "text-warn"}>{summaryText(bill)}</p>
        {bill.author && <p className="mt-1.5 text-[13px] text-ink-faint">Autoria: {bill.author}</p>}
      </PageHeader>

      <ButtonLink href={`/registros/novo?projeto=${bill.id}`} size="lg" icon={<IconPencilPlus stroke={2} />} className="sm:hidden">
        Registrar contato
      </ButtonLink>

      <Panel title="Responsável" description="Recebe os alertas de pauta deste projeto. Sem responsável, a equipe toda recebe.">
        <form action={setOwnerAction} className="flex gap-2">
          <input type="hidden" name="billId" value={bill.id} />
          <select name="ownerId" defaultValue={bill.ownerId ?? ""} aria-label="Responsável" className={`${inputClass} flex-1`}>
            <option value="">Sem responsável</option>
            {team.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <button type="submit" className="h-11 shrink-0 rounded-control border border-line-strong bg-surface px-4 text-[15px] font-medium text-ink hover:bg-sunken">
            Salvar
          </button>
        </form>
      </Panel>

      <Panel id="historico" title="Histórico de contatos" description={contacts.length ? `${contacts.length} registro${contacts.length > 1 ? "s" : ""}` : undefined} flush>
        <ContactList
          contacts={contacts}
          userId={user.id}
          showBills={false}
          empty={
            <EmptyState icon={<IconMessages stroke={1.75} />} title="Nenhum contato registrado sobre este projeto">
              Cada conversa com parlamentar ou assessor sobre este projeto aparece aqui, da mais recente para a mais antiga.
            </EmptyState>
          }
        />
      </Panel>

      {bill.tracked && (
        <form action={untrackAction} className="border-t border-line pt-4">
          <input type="hidden" name="billId" value={bill.id} />
          <button type="submit" className="min-h-11 text-sm text-ink-soft underline-offset-2 hover:text-danger hover:underline">
            Deixar de acompanhar este projeto
          </button>
          <p className="text-[13px] text-ink-faint">O histórico de contatos continua guardado.</p>
        </form>
      )}
    </div>
  );
}
