"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth/guard";
import { todayInSaoPaulo } from "@/lib/dates";
import { saveContact, setContactStatus, setRequestResult, updateContact } from "@/lib/data/contacts";
import { isRequestKind, isRequestResult } from "@/lib/requests/kinds";
import type { ContactInput, ContactParty, ContactStatus } from "@/lib/contacts/validate";

export type ContactFormState = { errors: Record<string, string> } | null;

function parseJsonArray<T>(text: FormDataEntryValue | null): T[] {
  try {
    const v = JSON.parse(String(text ?? "[]"));
    return Array.isArray(v) ? (v as T[]) : [];
  } catch {
    return [];
  }
}

export async function saveContactAction(_prev: ContactFormState, formData: FormData): Promise<ContactFormState> {
  const user = await requireUser();
  const input: ContactInput = {
    billIds: parseJsonArray<string>(formData.get("billIds")).filter((x) => typeof x === "string"),
    parties: parseJsonArray<ContactParty>(formData.get("parties")).filter((p) => p && typeof p === "object"),
    date: String(formData.get("date") ?? ""),
    content: String(formData.get("content") ?? ""),
    status: (String(formData.get("status") ?? "") || "done") as ContactStatus,
    result: String(formData.get("result") ?? ""),
    nextAction: String(formData.get("nextAction") ?? ""),
    dueDate: String(formData.get("dueDate") ?? ""),
    requestKind: isRequestKind(formData.get("requestKind")) ? (formData.get("requestKind") as ContactInput["requestKind"]) : "",
  };
  const contactId = String(formData.get("contactId") ?? "");
  const db = getDb();
  const today = todayInSaoPaulo();
  const result = contactId ? await updateContact(db, user, contactId, input, today) : await saveContact(db, user, input, today);
  if (!result.ok) return { errors: result.errors };
  revalidatePath("/", "layout");
  redirect(`/projetos/${input.billIds[0]}?salvo=1#historico`);
}

/** Resultado do pedido para uma pessoa do registro, em um toque (histórico, página Pedidos, projeto). */
export async function setRequestResultAction(formData: FormData) {
  const user = await requireUser();
  const result = formData.get("result");
  if (!isRequestResult(result)) return;
  await setRequestResult(getDb(), user, String(formData.get("partyId") ?? ""), result);
  revalidatePath("/", "layout");
}

export async function completeContactAction(formData: FormData) {
  const user = await requireUser();
  await setContactStatus(getDb(), user, String(formData.get("contactId") ?? ""), "done");
  revalidatePath("/");
}
