"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth/guard";
import { todayInSaoPaulo } from "@/lib/dates";
import { markNoVote, saveVoting, updateVoting } from "@/lib/data/votes";
import type { NoVoteReason, Orientation, Result, Vote } from "@/lib/votes/position";
import type { VotingInput } from "@/lib/votes/validate";

export type VotingFormState = { errors: Record<string, string> } | null;

function parseVotes(text: FormDataEntryValue | null): VotingInput["votes"] {
  try {
    const v = JSON.parse(String(text ?? "[]"));
    return Array.isArray(v) ? v.filter((x) => x && typeof x.legislatorId === "string" && typeof x.vote === "string").map((x) => ({ legislatorId: x.legislatorId, vote: x.vote as Vote })) : [];
  } catch {
    return [];
  }
}

export async function saveVotingAction(_prev: VotingFormState, formData: FormData): Promise<VotingFormState> {
  const user = await requireUser();
  const s = (k: string) => String(formData.get(k) ?? "");
  const symbolic = formData.get("symbolic") === "1";
  const input: VotingInput = {
    billId: s("billId"),
    agendaItemId: s("agendaItemId") || null,
    votedOn: s("votedOn"),
    body: s("body"),
    subject: s("subject"),
    orientation: s("orientation") as Orientation,
    result: s("result") as Result,
    symbolic,
    votes: symbolic ? [] : parseVotes(formData.get("votes")),
  };
  const id = s("votingId");
  const db = getDb();
  const today = todayInSaoPaulo();
  // Na edição, o vínculo com o item de pauta não muda.
  const result = id ? await updateVoting(db, user, id, { ...input, agendaItemId: undefined }, today) : await saveVoting(db, user, input, today);
  if (!result.ok) return { errors: result.errors };
  revalidatePath("/", "layout");
  redirect(`/projetos/${input.billId}?votacao=1#votacoes`);
}

export async function markNoVoteAction(formData: FormData) {
  const user = await requireUser();
  await markNoVote(getDb(), user, String(formData.get("agendaItemId") ?? ""), String(formData.get("reason") ?? "") as NoVoteReason);
  revalidatePath("/");
}
