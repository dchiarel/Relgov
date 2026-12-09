"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth/guard";
import { isUuid } from "@/lib/ids";
import {
  addArgument,
  approveDraft,
  copyArgument,
  discardDraft,
  moveArgument,
  removeArgument,
  startDraft,
  updateArgument,
  updateDraftHeader,
} from "@/lib/data/notes";
import type { Position } from "@/lib/votes/position";
import type { ArgumentInput } from "@/lib/notes/validate";
import { isFigurePosition } from "@/lib/notes/figure";

const s = (f: FormData, k: string) => String(f.get(k) ?? "");
const notePath = (billId: string) => `/projetos/${billId}/nota`;

function ids(f: FormData) {
  const billId = s(f, "billId");
  if (!isUuid(billId)) throw new Error("Projeto inválido.");
  return { billId, versionId: s(f, "versionId"), argId: s(f, "argId") };
}

export type NoteFormState = { errors?: Record<string, string>; list?: string[]; saved?: boolean; n?: number } | null;

export async function startDraftAction(formData: FormData) {
  const user = await requireUser();
  const { billId } = ids(formData);
  await startDraft(getDb(), user, billId);
  revalidatePath(notePath(billId));
  redirect(notePath(billId));
}

export async function saveHeaderAction(_prev: NoteFormState, formData: FormData): Promise<NoteFormState> {
  const user = await requireUser();
  const { billId, versionId } = ids(formData);
  const r = await updateDraftHeader(getDb(), user, versionId, {
    shortName: s(formData, "shortName"),
    summary: s(formData, "summary"),
    position: s(formData, "position") as Position,
  });
  if (!r.ok) return { errors: { _: r.error } };
  revalidatePath(notePath(billId));
  return { saved: true, n: Date.now() };
}

/** Campos do argumento, com a figura: o arquivo só conta quando veio com conteúdo. */
async function argumentInput(f: FormData): Promise<ArgumentInput> {
  const file = f.get("figure");
  const upload = file instanceof File && file.size > 0 ? new Uint8Array(await file.arrayBuffer()) : undefined;
  const position = f.get("figurePosition");
  return {
    icon: s(f, "icon"),
    title: s(f, "title"),
    body: s(f, "body"),
    figure: { upload, caption: s(f, "figureCaption"), position: isFigurePosition(position) ? position : "depois", remove: f.get("figureRemove") === "1" },
  };
}

export async function addArgumentAction(_prev: NoteFormState, formData: FormData): Promise<NoteFormState> {
  const user = await requireUser();
  const { billId, versionId } = ids(formData);
  const r = await addArgument(getDb(), user, versionId, await argumentInput(formData));
  if (!r.ok) return { errors: r.errors };
  revalidatePath(notePath(billId));
  return { saved: true, n: Date.now() };
}

export async function updateArgumentAction(_prev: NoteFormState, formData: FormData): Promise<NoteFormState> {
  const user = await requireUser();
  const { billId, argId } = ids(formData);
  const r = await updateArgument(getDb(), user, argId, await argumentInput(formData));
  if (!r.ok) return { errors: r.errors };
  revalidatePath(notePath(billId));
  redirect(`${notePath(billId)}#arg-${argId}`);
}

export async function removeArgumentAction(formData: FormData) {
  const user = await requireUser();
  const { billId, argId } = ids(formData);
  const r = await removeArgument(getDb(), user, argId);
  revalidatePath(notePath(billId));
  if (!r.ok) redirect(`${notePath(billId)}?erro=rascunho`);
}

export async function moveArgumentAction(formData: FormData) {
  const user = await requireUser();
  const { billId, argId } = ids(formData);
  const r = await moveArgument(getDb(), user, argId, s(formData, "dir") === "up" ? "up" : "down");
  revalidatePath(notePath(billId));
  if (!r.ok) redirect(`${notePath(billId)}?erro=rascunho`);
}

export async function copyArgumentAction(formData: FormData) {
  const user = await requireUser();
  const { billId, versionId } = ids(formData);
  const r = await copyArgument(getDb(), user, versionId, s(formData, "sourceId"));
  revalidatePath(notePath(billId));
  if (!r.ok) redirect(`${notePath(billId)}?erro=${r.errors._ === "Só o rascunho pode ser alterado." ? "rascunho" : "copia"}`);
  redirect(`${notePath(billId)}#argumentos`);
}

export async function approveAction(_prev: NoteFormState, formData: FormData): Promise<NoteFormState> {
  const user = await requireUser();
  const { billId, versionId } = ids(formData);
  const seen = Number(s(formData, "seen"));
  const r = await approveDraft(getDb(), user, versionId, Number.isFinite(seen) && seen > 0 ? seen : 0);
  if (!r.ok) {
    // Se o rascunho mudou, a tela passa a mostrar a versão atual para ser revisada.
    revalidatePath(notePath(billId));
    return { list: r.errors };
  }
  revalidatePath(`/projetos/${billId}`, "layout");
  redirect(`${notePath(billId)}?aprovada=1`);
}

export async function discardAction(formData: FormData) {
  const user = await requireUser();
  const { billId, versionId } = ids(formData);
  const r = await discardDraft(getDb(), user, versionId);
  revalidatePath(notePath(billId));
  if (!r.ok) redirect(`${notePath(billId)}?erro=rascunho`);
  redirect(notePath(billId));
}
