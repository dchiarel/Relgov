import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth/guard";
import { todayInSaoPaulo } from "@/lib/dates";
import { getBill } from "@/lib/data/bills";
import { legislatorsOfHouse } from "@/lib/data/pickers";
import { getVoting } from "@/lib/data/votes";
import { isUuid } from "@/lib/ids";
import { billLabel } from "@/lib/labels";
import { isManual, originLabel } from "@/lib/manual";
import { PageHeader, Panel } from "@/components/ui/layout";
import { VotingForm } from "../../form";

export const metadata = { title: "Editar votação" };

export default async function EditVotingPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const db = getDb();
  const voting = await getVoting(db, user, id);
  if (!voting) notFound();
  const bill = await getBill(db, user, voting.billId);
  if (!bill) notFound();

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Editar votação" back={{ href: `/projetos/${bill.id}`, label: billLabel(bill) }} />
      <Panel>
        <VotingForm
          billLabel={`${billLabel(bill)} · ${originLabel(bill)}`}
          legislators={await legislatorsOfHouse(db, user, bill.house)}
          resultOnly={isManual(bill)}
          today={todayInSaoPaulo()}
          initial={{
            votingId: voting.id,
            billId: bill.id,
            votedOn: voting.votedOn,
            body: voting.body,
            subject: voting.subject,
            orientation: voting.orientation,
            result: voting.result,
            symbolic: voting.symbolic,
            votes: voting.votes.map((v) => ({ legislatorId: v.legislatorId, vote: v.vote })),
          }}
        />
      </Panel>
    </div>
  );
}
