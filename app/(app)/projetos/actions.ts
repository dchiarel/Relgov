"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { requireAdmin, requireUser } from "@/lib/auth/guard";
import { addTrackedBill, importBills, setBillOwner, setBillPosition, trackBill, untrackBill } from "@/lib/data/bills";
import type { Position } from "@/lib/votes/position";
import { parseBillsCsv } from "@/lib/import/bills";
import { HOUSES, sourceFor, type House } from "@/lib/sources";
import { createManualBill, updateManualBill } from "@/lib/data/manual";
import { refreshHistory } from "@/lib/data/timeline";
import { todayInSaoPaulo } from "@/lib/dates";
import { isUuid } from "@/lib/ids";

export type FormState = { error?: string } | null;

export async function addBillAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const house = String(formData.get("house") ?? "") as House;
  if (!HOUSES.includes(house)) return { error: "Escolha a Casa." };
  const result = await addTrackedBill(getDb(), user, (h) => sourceFor(h), {
    house,
    refText: String(formData.get("ref") ?? ""),
    ownerId: String(formData.get("ownerId") ?? "") || null,
  });
  if (!result.ok) return { error: result.error };
  revalidatePath("/projetos");
  redirect(`/projetos/${result.billId}`);
}

export async function setOwnerAction(formData: FormData) {
  const user = await requireUser();
  const billId = String(formData.get("billId") ?? "");
  await setBillOwner(getDb(), user, billId, String(formData.get("ownerId") ?? "") || null);
  revalidatePath(`/projetos/${billId}`);
}

export async function trackAction(formData: FormData) {
  const user = await requireUser();
  const billId = String(formData.get("billId") ?? "");
  if (!isUuid(billId)) return;
  await trackBill(getDb(), user, billId);
  revalidatePath("/projetos");
  revalidatePath(`/projetos/${billId}`);
}

export async function untrackAction(formData: FormData) {
  const user = await requireUser();
  await untrackBill(getDb(), user, String(formData.get("billId") ?? ""));
  revalidatePath("/projetos");
  redirect("/projetos");
}

export type ImportState = {
  preview?: { count: number; errors: { line: number; message: string }[] };
  done?: { imported: number; unknownOwners: string[] };
  csv?: string;
  error?: string;
} | null;

/** Primeiro envio mostra a prévia com os erros por linha; o segundo (confirm=1) grava. */
export async function importAction(_prev: ImportState, formData: FormData): Promise<ImportState> {
  const user = await requireAdmin();
  let csv = String(formData.get("csv") ?? "");
  const file = formData.get("file");
  if (!csv.trim() && file instanceof File && file.size > 0) {
    if (file.size > 1_000_000) return { error: "Arquivo grande demais (limite de 1 MB)." };
    csv = await file.text();
  }
  if (!csv.trim()) return { error: "Envie o arquivo ou cole o conteúdo da planilha." };
  const parsed = parseBillsCsv(csv);
  if (formData.get("confirm") !== "1") {
    return { preview: { count: parsed.rows.length, errors: parsed.errors }, csv };
  }
  const done = await importBills(getDb(), user, parsed.rows);
  revalidatePath("/projetos");
  return { done };
}

export async function setPositionAction(formData: FormData) {
  const user = await requireUser();
  const billId = String(formData.get("billId") ?? "");
  await setBillPosition(getDb(), user, billId, String(formData.get("position") ?? "") as Position);
  revalidatePath(`/projetos/${billId}`);
}

export type ManualState = { errors?: Record<string, string> } | null;

const manualInput = (f: FormData) => ({
  kind: String(f.get("kind") ?? ""),
  sphere: String(f.get("sphere") ?? ""),
  title: String(f.get("title") ?? ""),
  description: String(f.get("description") ?? ""),
  place: String(f.get("place") ?? ""),
  ownerId: String(f.get("ownerId") ?? "") || null,
});

export async function createManualAction(_prev: ManualState, formData: FormData): Promise<ManualState> {
  const user = await requireUser();
  const r = await createManualBill(getDb(), user, manualInput(formData), todayInSaoPaulo());
  if (!r.ok) return { errors: r.errors };
  revalidatePath("/projetos");
  redirect(`/projetos/${r.billId}?manual=1`);
}

export async function updateManualAction(_prev: ManualState, formData: FormData): Promise<ManualState> {
  const user = await requireUser();
  const billId = String(formData.get("billId") ?? "");
  if (!isUuid(billId)) return { errors: { _: "Projeto não encontrado." } };
  const r = await updateManualBill(getDb(), user, billId, manualInput(formData));
  if (!r.ok) return { errors: r.errors };
  revalidatePath(`/projetos/${billId}`, "layout");
  revalidatePath("/projetos");
  redirect(`/projetos/${billId}?salvo=dados`);
}

/** Botão "Atualizar tramitação" na página do projeto. */
export async function refreshHistoryAction(formData: FormData) {
  const user = await requireUser();
  const billId = String(formData.get("billId") ?? "");
  const r = await refreshHistory(getDb(), user, billId, (h) => sourceFor(h));
  revalidatePath(`/projetos/${billId}`);
  if (!isUuid(billId)) return;
  redirect(r.ok ? `/projetos/${billId}#linha-do-tempo` : `/projetos/${billId}?tramitacao=erro#linha-do-tempo`);
}
