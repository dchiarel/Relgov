import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth/guard";
import { todayInSaoPaulo } from "@/lib/dates";
import { getBill } from "@/lib/data/bills";
import { legislatorsOfHouse } from "@/lib/data/pickers";
import { getAgendaItemForVoting } from "@/lib/data/votes";
import { isUuid } from "@/lib/ids";
import { billLabel, houseLabel } from "@/lib/labels";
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
  const linked = item && item.billId === bill.id ? item : null;
  const today = todayInSaoPaulo();

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Registrar votação" back={{ href: `/projetos/${bill.id}`, label: billLabel(bill) }}>
        Escolha os parlamentares cujo voto você quer registrar. A aderência conta só os votos Sim e Não.
      </PageHeader>
      {bill.position === "none" && (
        <Notice tone="info" title="Este projeto está sem posição da Fecomércio">
          A orientação vem como Liberado e a votação não entra na aderência. Defina a posição na página do projeto, ou escolha Sim ou Não abaixo só para esta votação.
        </Notice>
      )}
      <Panel>
        <VotingForm
          billLabel={`${billLabel(bill)} · ${houseLabel(bill.house)}`}
          legislators={await legislatorsOfHouse(db, user, bill.house)}
          today={today}
          initial={{
            billId: bill.id,
            agendaItemId: linked?.id,
            votedOn: linked ? todayInSaoPaulo(linked.startsAt) : today,
            body: linked?.body ?? "",
            subject: "",
            orientation: orientationFor(bill.position as Position),
            result: "aprovado",
            symbolic: false,
            votes: [],
          }}
        />
      </Panel>
    </div>
  );
}
