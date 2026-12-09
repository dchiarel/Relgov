"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/db";
import { requireAdmin, requireUser } from "@/lib/auth/guard";
import { isUuid } from "@/lib/ids";
import { MAX_BODY, MAX_SUBJECT } from "@/lib/data/mobilization/dispatches";
import { archiveTemplate, getTemplate, saveTemplate, setWhatsappParams, syncWhatsappTemplates } from "@/lib/data/mobilization/templates";
import { CHANNEL_OPTIONS } from "./fields";

export type TemplateFormState = { errors: Record<string, string>; values: { name: string; subject: string; body: string; channels: string[] } } | null;

const MAX_NAME = 120;
const CHANNELS: string[] = CHANNEL_OPTIONS.map((c) => c.value);

/** Cria ou altera um modelo livre. Modelos do WhatsApp vêm da Meta e não passam por aqui. */
export async function saveTemplateAction(_prev: TemplateFormState, fd: FormData): Promise<TemplateFormState> {
  const user = await requireUser();
  const id = String(fd.get("id") ?? "");
  const values = {
    name: String(fd.get("name") ?? "").trim(),
    subject: String(fd.get("subject") ?? "").trim(),
    body: String(fd.get("body") ?? "").replace(/\r\n/g, "\n"),
    channels: CHANNELS.filter((c) => fd.getAll("channels").includes(c)),
  };
  const errors: Record<string, string> = {};
  if (!values.name) errors.name = "Dê um nome ao modelo.";
  else if (values.name.length > MAX_NAME) errors.name = `Use até ${MAX_NAME} caracteres.`;
  if (!values.channels.length) errors.channels = "Escolha ao menos um canal.";
  if (values.channels.includes("email") && !values.subject) errors.subject = "Informe o assunto do e-mail.";
  else if (values.subject.length > MAX_SUBJECT) errors.subject = `Use até ${MAX_SUBJECT} caracteres.`;
  if (!values.body.trim()) errors.body = "Escreva o texto da mensagem.";
  else if (values.body.length > MAX_BODY) errors.body = `O texto passa de ${MAX_BODY} caracteres.`;

  if (id) {
    const existing = await getTemplate(getDb(), id);
    if (!existing || existing.kind !== "livre" || existing.archived) errors.form = "Modelo não encontrado.";
  }
  if (Object.keys(errors).length) return { errors, values };

  const saved = await saveTemplate(getDb(), user, {
    id: id || undefined,
    name: values.name,
    kind: "livre",
    channels: values.channels,
    subject: values.subject || null,
    body: values.body,
  });
  revalidatePath("/mobilizacao/modelos");
  redirect(`/mobilizacao/modelos/${saved.id}?feito=salvo`);
}

export async function archiveTemplateAction(fd: FormData) {
  await requireUser();
  const id = String(fd.get("id") ?? "");
  const t = await getTemplate(getDb(), id);
  if (!t || t.kind !== "livre") redirect("/mobilizacao/modelos");
  await archiveTemplate(getDb(), t.id);
  revalidatePath("/mobilizacao/modelos");
  redirect("/mobilizacao/modelos?feito=arquivado");
}

/** Lê os modelos do WhatsApp na Meta. Só administradores. */
export async function syncWhatsappAction() {
  await requireAdmin();
  let target = "/mobilizacao/modelos?feito=atualizado";
  try {
    const { total } = await syncWhatsappTemplates(getDb());
    target += `&n=${total}`;
  } catch (e) {
    console.error("Falha ao atualizar os modelos do WhatsApp:", e);
    target = "/mobilizacao/modelos?erro=meta";
  }
  revalidatePath("/mobilizacao/modelos");
  redirect(target);
}

/** Qual campo preenche cada {{1}}, {{2}}... de um modelo do WhatsApp. Só administradores. */
export async function saveWhatsappParamsAction(fd: FormData) {
  await requireAdmin();
  const id = String(fd.get("id") ?? "");
  if (!isUuid(id)) redirect("/mobilizacao/modelos");
  const params = fd.getAll("param").map((v) => String(v));
  const r = await setWhatsappParams(getDb(), id, params);
  revalidatePath("/mobilizacao/modelos");
  redirect(`/mobilizacao/modelos/${id}?${r.ok ? "feito=mapeado" : "erro=mapeamento"}`);
}
