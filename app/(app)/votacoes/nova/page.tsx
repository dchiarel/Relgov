import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth/guard";
import { todayInSaoPaulo } from "@/lib/dates";
import { getBill } from "@/lib/data/bills";
import { legislatorsOfHouse } from "@/lib/data/pickers";
import { getAgendaItemForVoting, listUnrecordedVotes } from "@/lib/data/votes";
import { isUuid } from "@/lib/ids";
import { billLabel, formatDateTime } from "@/lib/labels";
import { isManual, originLabel } from "@/lib/manual";
import { orientationFor, type Position } from "@/lib/votes/position";
import { Notice } from "@/components/ui/feedback";
import { PageHeader, Panel } from "@/components/ui/layout";
import { VotingForm } from "../form";

export const metadata = { title: "Registrar votação" };

export default async function NewVotingPage({ searchParams }: { searchParams: Promise<{ projeto?: string; pauta?: string }> }) {
  const user = await requireUser();
  const { projeto, pauta } = await searchParams;
  if (!projeto || !isUuid(projeto)) notFound();
  const db = getDb();
  const bill = await getBill(db, user, projeto);
  if (!bill) notFound();
  const item = pauta && isUuid(pauta) ? await getAgendaItemForVoting(db, user, pauta) : null;
  const today = todayInSaoPaulo();
  // Sem item de pauta na URL: oferece os itens pendentes do projeto, já escolhendo o mais recente.
  const pending = await listUnrecordedVotes(db, user, today, { billId: bill.id });
  const agendaOptions = pending
    .slice()
    .reverse()
    .map((p) => ({ id: p.id, label: `${p.body}, ${formatDateTime(p.startsAt)}` }));
  const fromUrl = item && item.billId === bill.id ? item : null;
  const linked = fromUrl ?? (pending.length ? pending[pending.length - 1] : null);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Registrar votação" back={{ href: `/projetos/${bill.id}`, label: billLabel(bill) }}>
        Escolha os parlamentares cujo voto você quer registrar. A aderência conta só os votos Sim e Não.
      </PageHeader>
      {bill.position === "none" && !isManual(bill) && (
        <Notice tone="info" title="Este projeto está sem posição da Fecomércio">
          A orientação vem como Liberado e a votação não entra na aderência. Defina a posição na página do projeto, ou escolha Sim ou Não abaixo só para esta votação.
        </Notice>
      )}
      <Panel>
        <VotingForm
          billLabel={`${billLabel(bill)} · ${originLabel(bill)}`}
          legislators={await legislatorsOfHouse(db, user, bill.house)}
          resultOnly={isManual(bill)}
          today={today}
          agendaOptions={fromUrl ? [] : agendaOptions}
          initial={{
            billId: bill.id,
            agendaItemId: linked?.id,
            votedOn: linked ? todayInSaoPaulo(linked.startsAt) : today,
            body: linked?.body ?? "",
            subject: "",
            orientation: orientationFor(bill.position as Position),
            result: "aprovado",
            symbolic: isManual(bill),
            votes: [],
          }}
        />
      </Panel>
    </div>
  );
}
