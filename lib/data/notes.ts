import { and, asc, desc, eq, ilike, max, ne, or, sql } from "drizzle-orm";
import type { Db } from "@/lib/db";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { allowedEmails, bills, noteArguments, noteFigures, noteVersions } from "@/db/schema";
import type { User } from "@/lib/auth/types";
import { billLabel } from "@/lib/labels";
import { isUuid } from "@/lib/ids";
import { validateArgument, validateForApproval, type ArgumentInput } from "@/lib/notes/validate";
import { sniffImageType, type FigurePosition, type FigureType } from "@/lib/notes/figure";
import { POSITIONS, type Position } from "@/lib/votes/position";

export type NoteFigureRef = { id: string; caption: string; position: FigurePosition };
export type NoteArgument = { id: string; ord: number; icon: string; title: string; body: string; figure: NoteFigureRef | null };

type ArgRow = typeof noteArguments.$inferSelect;
const figureOf = (a: Pick<ArgRow, "figureId" | "figureCaption" | "figurePosition">): NoteFigureRef | null =>
  a.figureId ? { id: a.figureId, caption: a.figureCaption ?? "", position: (a.figurePosition as FigurePosition) ?? "depois" } : null;
/** Colunas da figura copiadas tal como estão (nova versão, reaproveitar). */
const figureCols = (a: Pick<ArgRow, "figureId" | "figureCaption" | "figurePosition">) => ({ figureId: a.figureId, figureCaption: a.figureCaption, figurePosition: a.figurePosition });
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
  source: string;
  arguments: NoteArgument[];
};

const MAX_SUMMARY = 4000;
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
    arguments: args.map((a) => ({ id: a.id, ord: a.ord, icon: a.icon, title: a.title, body: a.body, figure: figureOf(a) })),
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
        await tx.insert(noteArguments).values(
          base.arguments.map((a) => ({
            versionId: row.id,
            ord: a.ord,
            icon: a.icon,
            title: a.title,
            body: a.body,
            figureId: a.figure?.id ?? null,
            figureCaption: a.figure?.caption ?? null,
            figurePosition: a.figure?.position ?? null,
          })),
        );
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

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Version = typeof noteVersions.$inferSelect;

/**
 * Toda alteração passa por aqui: numa só transação, trava a versão, confere que ainda é rascunho,
 * aplica a mudança e marca quem editou por último. Assim uma aprovação ou um descarte que chegue
 * ao mesmo tempo espera, e nunca se aprova algo editado no meio do caminho.
 */
async function inDraft<T>(db: Db, versionId: string, user: User, fn: (tx: Tx, v: Version) => Promise<T>): Promise<T | null> {
  if (!isUuid(versionId)) return null;
  return db.transaction(async (tx) => {
    const [v] = await tx
      .select()
      .from(noteVersions)
      .where(and(eq(noteVersions.id, versionId), eq(noteVersions.status, "draft")))
      .for("update");
    if (!v) return null;
    const out = await fn(tx, v);
    await tx.update(noteVersions).set({ updatedBy: user.id, updatedAt: sql`now()` }).where(eq(noteVersions.id, versionId));
    return out;
  });
}

async function versionOfArg(db: Db, argId: string): Promise<string | null> {
  if (!isUuid(argId)) return null;
  const [a] = await db.select({ versionId: noteArguments.versionId }).from(noteArguments).where(eq(noteArguments.id, argId));
  return a?.versionId ?? null;
}

export async function updateDraftHeader(
  db: Db,
  user: User,
  versionId: string,
  input: { shortName: string; summary: string; position: Position },
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!POSITIONS.includes(input.position)) return { ok: false, error: "Posição inválida." };
  if (input.shortName.trim().length > 80) return { ok: false, error: "O nome curto passa de 80 caracteres." };
  if (input.summary.trim().length > MAX_SUMMARY) return { ok: false, error: "O resumo passa de 4.000 caracteres." };
  const done = await inDraft(db, versionId, user, (tx) =>
    tx.update(noteVersions).set({ shortName: input.shortName.trim(), summary: input.summary.trim(), position: input.position }).where(eq(noteVersions.id, versionId)),
  );
  return done ? { ok: true } : { ok: false, error: NOT_DRAFT };
}

/** Grava a imagem enviada e devolve as colunas da figura; sem imagem nova, undefined. */
async function storeUpload(tx: Tx, input: ArgumentInput, user: User) {
  const f = input.figure;
  const upload = f?.upload?.length ? f.upload : undefined;
  if (!f || !upload) return undefined;
  const [row] = await tx
    .insert(noteFigures)
    .values({ contentType: sniffImageType(upload)!, data: Buffer.from(upload), size: upload.length, createdBy: user.id })
    .returning({ id: noteFigures.id });
  return { figureId: row.id, figureCaption: f.caption.trim(), figurePosition: f.position };
}

async function insertArgument(db: Db, user: User, versionId: string, input: ArgumentInput, copied?: ReturnType<typeof figureCols>): Promise<ArgResult> {
  const valid = validateArgument(input);
  const done = await inDraft(db, versionId, user, async (tx) => {
    if (!valid.ok) return valid;
    // A trava da versão também serializa inclusões simultâneas: a ordem não se repete.
    const [{ last }] = await tx.select({ last: max(noteArguments.ord) }).from(noteArguments).where(eq(noteArguments.versionId, versionId));
    // Legenda sem imagem (e sem figura copiada) é ignorada: o argumento fica sem figura.
    const figure = copied ?? (await storeUpload(tx, input, user)) ?? {};
    await tx.insert(noteArguments).values({ versionId, ord: (last ?? 0) + 1, icon: input.icon, title: input.title.trim(), body: input.body.trim(), ...figure });
    return { ok: true } as const;
  });
  return done ?? { ok: false, errors: { _: NOT_DRAFT } };
}

export async function addArgument(db: Db, user: User, versionId: string, input: ArgumentInput): Promise<ArgResult> {
  return insertArgument(db, user, versionId, input);
}

export async function updateArgument(db: Db, user: User, argId: string, input: ArgumentInput): Promise<ArgResult> {
  const versionId = await versionOfArg(db, argId);
  const done = versionId
    ? await inDraft(db, versionId, user, async (tx) => {
        const [current] = await tx.select({ figureId: noteArguments.figureId }).from(noteArguments).where(eq(noteArguments.id, argId));
        const valid = validateArgument(input, !!current?.figureId);
        if (!valid.ok) return valid;
        const f = input.figure;
        // Sem arquivo novo, a figura salva fica; muda só a legenda e a posição.
        const figure = f?.remove
          ? { figureId: null, figureCaption: null, figurePosition: null }
          : ((await storeUpload(tx, input, user)) ?? (f && current?.figureId ? { figureCaption: f.caption.trim(), figurePosition: f.position } : {}));
        await tx
          .update(noteArguments)
          .set({ icon: input.icon, title: input.title.trim(), body: input.body.trim(), ...figure })
          .where(eq(noteArguments.id, argId));
        return { ok: true } as const;
      })
    : null;
  return done ?? { ok: false, errors: { _: NOT_DRAFT } };
}

export async function removeArgument(db: Db, user: User, argId: string): Promise<ArgResult> {
  const versionId = await versionOfArg(db, argId);
  const done = versionId ? await inDraft(db, versionId, user, (tx) => tx.delete(noteArguments).where(eq(noteArguments.id, argId))) : null;
  return done ? { ok: true } : { ok: false, errors: { _: NOT_DRAFT } };
}

/** Troca o argumento de lugar com o vizinho. No limite da lista, não faz nada. */
export async function moveArgument(db: Db, user: User, argId: string, dir: "up" | "down"): Promise<ArgResult> {
  const versionId = await versionOfArg(db, argId);
  const done = versionId
    ? await inDraft(db, versionId, user, async (tx) => {
        const list = await tx.select().from(noteArguments).where(eq(noteArguments.versionId, versionId)).orderBy(asc(noteArguments.ord), asc(noteArguments.id));
        const i = list.findIndex((x) => x.id === argId);
        const j = dir === "up" ? i - 1 : i + 1;
        if (i < 0 || j < 0 || j >= list.length) return true;
        [list[i], list[j]] = [list[j], list[i]];
        for (let k = 0; k < list.length; k++) await tx.update(noteArguments).set({ ord: k + 1 }).where(eq(noteArguments.id, list[k].id));
        return true;
      })
    : null;
  return done ? { ok: true } : { ok: false, errors: { _: NOT_DRAFT } };
}

/** Argumentos de notas aprovadas que contêm o termo, para reaproveitar em outra nota. */
export async function searchArguments(db: Db, _user: User, q: string) {
  const term = q.trim();
  if (term.length < 2) return [];
  const like = `%${term.replace(/[%_\\]/g, "\\$&")}%`;
  const rows = await db
    .select({ id: noteArguments.id, versionId: noteVersions.id, icon: noteArguments.icon, title: noteArguments.title, body: noteArguments.body, bill: bills })
    .from(noteArguments)
    .innerJoin(noteVersions, eq(noteVersions.id, noteArguments.versionId))
    .innerJoin(bills, eq(bills.id, noteVersions.billId))
    .where(and(eq(noteVersions.status, "approved"), or(ilike(noteArguments.title, like), ilike(noteArguments.body, like))))
    .orderBy(desc(noteVersions.approvedAt), asc(noteArguments.ord))
    .limit(20);
  return rows.map(({ bill, ...r }) => ({ ...r, billLabel: billLabel(bill) }));
}

/** Copia para o rascunho um argumento de nota aprovada (a mesma regra da busca). */
export async function copyArgument(db: Db, user: User, versionId: string, sourceArgId: string): Promise<ArgResult> {
  const refused = { ok: false as const, errors: { _: "Só dá para copiar argumentos de notas aprovadas." } };
  if (!isUuid(sourceArgId)) return refused;
  const [src] = await db
    .select({
      icon: noteArguments.icon,
      title: noteArguments.title,
      body: noteArguments.body,
      figureId: noteArguments.figureId,
      figureCaption: noteArguments.figureCaption,
      figurePosition: noteArguments.figurePosition,
    })
    .from(noteArguments)
    .innerJoin(noteVersions, eq(noteVersions.id, noteArguments.versionId))
    .where(and(eq(noteArguments.id, sourceArgId), eq(noteVersions.status, "approved"), ne(noteVersions.id, versionId)));
  if (!src) return refused;
  // A figura vem junto, apontando para a mesma imagem.
  return insertArgument(db, user, versionId, { icon: src.icon, title: src.title, body: src.body }, figureCols(src));
}

const CHANGED = "O rascunho mudou depois que você abriu a página. Revise antes de aprovar.";

/**
 * Aprova o rascunho. Exige a marcação de aprovador (lida do banco, não da sessão) e que o aprovador
 * não seja quem escreveu ou editou por último. `seenUpdatedAt` é o instante da última edição que o
 * aprovador viu na tela: se o rascunho mudou depois disso, a aprovação é recusada. Tudo acontece com
 * a versão travada, então nenhuma edição entra no meio. A aprovada anterior vira "substituída" e a
 * posição da nota passa a ser a do projeto.
 */
export async function approveDraft(
  db: Db,
  user: User,
  versionId: string,
  seenUpdatedAt?: number,
): Promise<{ ok: true } | { ok: false; errors: string[] }> {
  const [perm] = await db.select({ canApprove: allowedEmails.canApprove }).from(allowedEmails).where(eq(allowedEmails.email, user.email));
  if (!perm?.canApprove) return { ok: false, errors: ["Você não tem permissão para aprovar notas."] };
  if (!isUuid(versionId)) return { ok: false, errors: ["Rascunho não encontrado."] };
  return db.transaction(async (tx) => {
    const [v] = await tx.select().from(noteVersions).where(eq(noteVersions.id, versionId)).for("update");
    if (!v || v.status !== "draft") return { ok: false as const, errors: ["Rascunho não encontrado."] };
    if (v.createdBy === user.id || v.updatedBy === user.id) return { ok: false as const, errors: ["Quem escreveu ou editou a nota não pode aprová-la."] };
    if (seenUpdatedAt !== undefined && v.updatedAt.getTime() !== seenUpdatedAt) return { ok: false as const, errors: [CHANGED] };
    const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(noteArguments).where(eq(noteArguments.versionId, versionId));
    const ready = validateForApproval({ shortName: v.shortName, summary: v.summary, position: v.position as Position, argumentCount: n });
    if (!ready.ok) return ready;
    await tx
      .update(noteVersions)
      .set({ status: "superseded" })
      .where(and(eq(noteVersions.billId, v.billId), eq(noteVersions.status, "approved")));
    await tx.update(noteVersions).set({ status: "approved", approvedBy: user.id, approvedAt: sql`now()` }).where(eq(noteVersions.id, versionId));
    await tx.update(bills).set({ position: v.position, positionUpdatedAt: new Date(), positionUpdatedBy: user.id }).where(eq(bills.id, v.billId));
    return { ok: true as const };
  });
}

export async function discardDraft(db: Db, _user: User, versionId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const gone = isUuid(versionId)
    ? await db
        .delete(noteVersions)
        .where(and(eq(noteVersions.id, versionId), eq(noteVersions.status, "draft")))
        .returning({ id: noteVersions.id })
    : [];
  return gone.length ? { ok: true } : { ok: false, error: "Só o rascunho pode ser descartado." };
}

/** Uma versão com os dados do projeto, para a página de impressão. */
export async function getVersion(db: Db, _user: User, versionId: string) {
  const v = await loadVersion(db, versionId);
  if (!v) return null;
  const [bill] = await db.select().from(bills).where(eq(bills.id, v.billId));
  return { ...v, bill };
}


/** Imagem de uma figura, para a rota que a serve. */
export async function getNoteFigure(db: Db, _user: User, id: string): Promise<{ contentType: FigureType; data: Buffer } | null> {
  if (!isUuid(id)) return null;
  const [f] = await db.select({ contentType: noteFigures.contentType, data: noteFigures.data }).from(noteFigures).where(eq(noteFigures.id, id));
  return f ? { contentType: f.contentType as FigureType, data: f.data } : null;
}
