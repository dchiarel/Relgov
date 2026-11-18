import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth/guard";
import { todayInSaoPaulo } from "@/lib/dates";
import { getBill } from "@/lib/data/bills";
import { legislatorsOfHouse } from "@/lib/data/pickers";
import type { PickerItem } from "@/components/search-picker";
import { getVoting } from "@/lib/data/votes";
import { isUuid } from "@/lib/ids";
import { billLabel } from "@/lib/labels";
import { isManual, originLabel } from "@/lib/manual";
import { PageHeader, Panel } from "@/components/ui/layout";
import { VotingForm } from "../../form";

/** Quem votou e já saiu de exercício continua aparecendo com o nome na edição. */
function withFormer(list: PickerItem[], votes: { legislatorId: string; name: string; party: string }[]): PickerItem[] {
  const known = new Set(list.map((l) => l.id));
  const former = votes.filter((v) => !known.has(v.legislatorId)).map((v) => ({ id: v.legislatorId, label: v.name, sub: [v.party, "fora de exercício"].filter(Boolean).join(" · ") }));
  return [...list, ...former];
}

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
          legislators={withFormer(await legislatorsOfHouse(db, user, bill.house), voting.votes)}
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
