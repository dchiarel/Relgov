"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { requireAdmin, requireUser } from "@/lib/auth/guard";
import { addTrackedBill, importBills, setBillOwner, setBillPosition, untrackBill } from "@/lib/data/bills";
import type { Position } from "@/lib/votes/position";
import { parseBillsCsv } from "@/lib/import/bills";
import { HOUSES, sourceFor, type House } from "@/lib/sources";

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
