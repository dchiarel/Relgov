import { and, asc, desc, eq, ilike, max, ne, or, sql } from "drizzle-orm";
import type { Db } from "@/lib/db";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { allowedEmails, bills, noteArguments, noteVersions } from "@/db/schema";
import type { User } from "@/lib/auth/types";
import { billLabel } from "@/lib/labels";
import { validateArgument, validateForApproval, type ArgumentInput } from "@/lib/notes/validate";
import { POSITIONS, type Position } from "@/lib/votes/position";

export type NoteArgument = { id: string; ord: number; icon: string; title: string; body: string };
export type NoteView = {
  id: string;
  billId: string;
  version: number;
  status: "draft" | "approved" | "superseded";
  shortName: string;
  summary: string;
  position: Position;
  createdBy: string | null;
  createdByName: string | null;
  updatedBy: string | null;
  updatedByName: string | null;
  updatedAt: Date;
  approvedBy: string | null;
  approvedByName: string | null;
  approvedAt: Date | null;
  arguments: NoteArgument[];
};

const NOT_DRAFT = "Só o rascunho pode ser alterado.";
type ArgResult = { ok: true } | { ok: false; errors: Record<string, string> };

async function loadVersion(db: Db, id: string): Promise<NoteView | null> {
  const name = (col: AnyPgColumn) => sql<string | null>`(select name from users u where u.id = ${col})`;
  const [v] = await db
    .select({
      v: noteVersions,
      createdByName: name(noteVersions.createdBy),
      updatedByName: name(noteVersions.updatedBy),
      approvedByName: name(noteVersions.approvedBy),
    })
    .from(noteVersions)
    .where(eq(noteVersions.id, id));
  if (!v) return null;
  const args = await db.select().from(noteArguments).where(eq(noteArguments.versionId, id)).orderBy(asc(noteArguments.ord));
  return {
    ...v.v,
    status: v.v.status as NoteView["status"],
    position: v.v.position as Position,
    createdByName: v.createdByName,
    updatedByName: v.updatedByName,
    approvedByName: v.approvedByName,
    arguments: args.map(({ id: argId, ord, icon, title, body }) => ({ id: argId, ord, icon, title, body })),
  };
}

/** A nota aprovada que vale hoje e o rascunho em andamento, se houver. */
export async function getNoteState(db: Db, _user: User, billId: string): Promise<{ approved: NoteView | null; draft: NoteView | null }> {
  const [approved] = await db
    .select({ id: noteVersions.id })
    .from(noteVersions)
    .where(and(eq(noteVersions.billId, billId), eq(noteVersions.status, "approved")))
    .orderBy(desc(noteVersions.version))
    .limit(1);
  const [draft] = await db
    .select({ id: noteVersions.id })
    .from(noteVersions)
    .where(and(eq(noteVersions.billId, billId), eq(noteVersions.status, "draft")));
  return { approved: approved ? await loadVersion(db, approved.id) : null, draft: draft ? await loadVersion(db, draft.id) : null };
}

/**
 * Abre o rascunho do projeto. Se já existe, devolve o mesmo. Se há nota aprovada, o rascunho começa
 * como cópia dela (a aprovada continua valendo até a nova aprovação).
 */
export async function startDraft(db: Db, user: User, billId: string): Promise<string> {
  const current = await getNoteState(db, user, billId);
  if (current.draft) return current.draft.id;
  const [bill] = await db.select().from(bills).where(eq(bills.id, billId));
  if (!bill) throw new Error("Projeto não encontrado.");
  const [{ last }] = await db.select({ last: max(noteVersions.version) }).from(noteVersions).where(eq(noteVersions.billId, billId));
  const base = current.approved;
  try {
    return await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(noteVersions)
        .values({
          billId,
          version: (last ?? 0) + 1,
          status: "draft",
          shortName: base?.shortName ?? "",
          summary: base?.summary ?? "",
          position: base?.position ?? (bill.position as Position),
          createdBy: user.id,
          updatedBy: user.id,
        })
        .returning({ id: noteVersions.id });
      if (base?.arguments.length) {
        await tx.insert(noteArguments).values(base.arguments.map((a) => ({ versionId: row.id, ord: a.ord, icon: a.icon, title: a.title, body: a.body })));
      }
      return row.id;
    });
  } catch (err) {
    // Duas abas ao mesmo tempo: o índice único de rascunho barra a segunda, que usa o da primeira.
    const again = await getNoteState(db, user, billId);
    if (again.draft) return again.draft.id;
    throw err;
  }
}

async function draftOrNull(db: Db, versionId: string) {
  const [v] = await db.select().from(noteVersions).where(eq(noteVersions.id, versionId));
  return v && v.status === "draft" ? v : null;
}

async function touch(db: Db, versionId: string, user: User) {
  await db.update(noteVersions).set({ updatedBy: user.id, updatedAt: sql`now()` }).where(eq(noteVersions.id, versionId));
}

export async function updateDraftHeader(
  db: Db,
  user: User,
  versionId: string,
  input: { shortName: string; summary: string; position: Position },
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!(await draftOrNull(db, versionId))) return { ok: false, error: NOT_DRAFT };
  if (!POSITIONS.includes(input.position)) return { ok: false, error: "Posição inválida." };
  if (input.shortName.trim().length > 80) return { ok: false, error: "O nome curto passa de 80 caracteres." };
  await db
    .update(noteVersions)
    .set({ shortName: input.shortName.trim(), summary: input.summary.trim(), position: input.position, updatedBy: user.id, updatedAt: sql`now()` })
    .where(eq(noteVersions.id, versionId));
  return { ok: true };
}

export async function addArgument(db: Db, user: User, versionId: string, input: ArgumentInput): Promise<ArgResult> {
  if (!(await draftOrNull(db, versionId))) return { ok: false, errors: { _: NOT_DRAFT } };
  const valid = validateArgument(input);
  if (!valid.ok) return valid;
  const [{ last }] = await db.select({ last: max(noteArguments.ord) }).from(noteArguments).where(eq(noteArguments.versionId, versionId));
  await db.insert(noteArguments).values({ versionId, ord: (last ?? 0) + 1, icon: input.icon, title: input.title.trim(), body: input.body.trim() });
  await touch(db, versionId, user);
  return { ok: true };
}

async function argInDraft(db: Db, argId: string) {
  const [a] = await db.select().from(noteArguments).where(eq(noteArguments.id, argId));
  if (!a) return null;
  return (await draftOrNull(db, a.versionId)) ? a : null;
}

export async function updateArgument(db: Db, user: User, argId: string, input: ArgumentInput): Promise<ArgResult> {
  const a = await argInDraft(db, argId);
  if (!a) return { ok: false, errors: { _: NOT_DRAFT } };
  const valid = validateArgument(input);
  if (!valid.ok) return valid;
  await db.update(noteArguments).set({ icon: input.icon, title: input.title.trim(), body: input.body.trim() }).where(eq(noteArguments.id, argId));
  await touch(db, a.versionId, user);
  return { ok: true };
}

export async function removeArgument(db: Db, user: User, argId: string): Promise<ArgResult> {
  const a = await argInDraft(db, argId);
  if (!a) return { ok: false, errors: { _: NOT_DRAFT } };
  await db.delete(noteArguments).where(eq(noteArguments.id, argId));
  await touch(db, a.versionId, user);
  return { ok: true };
}

/** Troca o argumento de lugar com o vizinho. No limite da lista, não faz nada. */
export async function moveArgument(db: Db, user: User, argId: string, dir: "up" | "down"): Promise<ArgResult> {
  const a = await argInDraft(db, argId);
  if (!a) return { ok: false, errors: { _: NOT_DRAFT } };
  const list = await db.select().from(noteArguments).where(eq(noteArguments.versionId, a.versionId)).orderBy(asc(noteArguments.ord));
  const i = list.findIndex((x) => x.id === argId);
  const j = dir === "up" ? i - 1 : i + 1;
  if (j < 0 || j >= list.length) return { ok: true };
  [list[i], list[j]] = [list[j], list[i]];
  await db.transaction(async (tx) => {
    for (let k = 0; k < list.length; k++) await tx.update(noteArguments).set({ ord: k + 1 }).where(eq(noteArguments.id, list[k].id));
  });
  await touch(db, a.versionId, user);
  return { ok: true };
}

/** Argumentos de notas aprovadas que contêm o termo, para reaproveitar em outra nota. */
export async function searchArguments(db: Db, _user: User, q: string, excludeVersionId: string) {
  const term = q.trim();
  if (term.length < 2) return [];
  const like = `%${term.replace(/[%_\\]/g, "\\$&")}%`;
  const rows = await db
    .select({ id: noteArguments.id, icon: noteArguments.icon, title: noteArguments.title, body: noteArguments.body, bill: bills })
    .from(noteArguments)
    .innerJoin(noteVersions, eq(noteVersions.id, noteArguments.versionId))
    .innerJoin(bills, eq(bills.id, noteVersions.billId))
    .where(and(eq(noteVersions.status, "approved"), ne(noteVersions.id, excludeVersionId), or(ilike(noteArguments.title, like), ilike(noteArguments.body, like))))
    .orderBy(desc(noteVersions.approvedAt), asc(noteArguments.ord))
    .limit(20);
  return rows.map(({ bill, ...r }) => ({ ...r, billLabel: billLabel(bill) }));
}

export async function copyArgument(db: Db, user: User, versionId: string, sourceArgId: string): Promise<ArgResult> {
  const [src] = await db.select().from(noteArguments).where(eq(noteArguments.id, sourceArgId));
  if (!src) return { ok: false, errors: { _: "Argumento não encontrado." } };
  return addArgument(db, user, versionId, { icon: src.icon, title: src.title, body: src.body });
}

/**
 * Aprova o rascunho. Exige a marcação de aprovador (lida do banco, não da sessão) e que o aprovador
 * não seja quem escreveu ou editou por último. A aprovada anterior vira "substituída" e a posição
 * da nota passa a ser a do projeto.
 */
export async function approveDraft(db: Db, user: User, versionId: string): Promise<{ ok: true } | { ok: false; errors: string[] }> {
  const [perm] = await db.select({ canApprove: allowedEmails.canApprove }).from(allowedEmails).where(eq(allowedEmails.email, user.email));
  if (!perm?.canApprove) return { ok: false, errors: ["Você não tem permissão para aprovar notas."] };
  const v = await loadVersion(db, versionId);
  if (!v || v.status !== "draft") return { ok: false, errors: ["Rascunho não encontrado."] };
  if (v.createdBy === user.id || v.updatedBy === user.id) return { ok: false, errors: ["Quem escreveu ou editou a nota não pode aprová-la."] };
  const ready = validateForApproval({ shortName: v.shortName, summary: v.summary, position: v.position, argumentCount: v.arguments.length });
  if (!ready.ok) return ready;
  await db.transaction(async (tx) => {
    await tx
      .update(noteVersions)
      .set({ status: "superseded" })
      .where(and(eq(noteVersions.billId, v.billId), eq(noteVersions.status, "approved")));
    await tx.update(noteVersions).set({ status: "approved", approvedBy: user.id, approvedAt: sql`now()` }).where(eq(noteVersions.id, versionId));
    await tx.update(bills).set({ position: v.position, positionUpdatedAt: new Date(), positionUpdatedBy: user.id }).where(eq(bills.id, v.billId));
  });
  return { ok: true };
}

export async function discardDraft(db: Db, _user: User, versionId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!(await draftOrNull(db, versionId))) return { ok: false, error: "Só o rascunho pode ser descartado." };
  await db.delete(noteVersions).where(eq(noteVersions.id, versionId));
  return { ok: true };
}

/** Uma versão com os dados do projeto, para a página de impressão. */
export async function getVersion(db: Db, _user: User, versionId: string) {
  const v = await loadVersion(db, versionId);
  if (!v) return null;
  const [bill] = await db.select().from(bills).where(eq(bills.id, v.billId));
  return { ...v, bill };
}

