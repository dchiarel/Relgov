"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { bills, dispatches } from "@/db/schema";
import { requireUser } from "@/lib/auth/guard";
import { isUuid } from "@/lib/ids";
import { countAudience, type Channel } from "@/lib/data/mobilization/audience";
import {
  DispatchError,
  MAX_BODY,
  MAX_SUBJECT,
  cancelDispatch,
  confirmDispatch,
  dispatchFingerprint,
  saveDraft,
  sendTest,
  validateDispatch,
  validationContext,
} from "@/lib/data/mobilization/dispatches";
import { dispatchPreviewContext, listTemplates } from "@/lib/data/mobilization/templates";
import { channelStatus, channelsFromEnv } from "@/lib/mobilization/channels";
import type { RenderContext } from "@/lib/mobilization/text";
import { CHANNELS, CHANNEL_LABEL, parseAudience, parseChannels, type AudienceInput } from "./audience-input";

export type CountResult = { ok: true; companies: number; byChannel: Record<Channel, number> } | { ok: false; error: string };

/** Contagem ao vivo do público: empresas alcançadas pelos canais escolhidos e pessoas por canal (todos os canais). */
export async function countAudienceAction(input: { audience: AudienceInput; channels: string[] }): Promise<CountResult> {
  await requireUser();
  const parsed = parseAudience(input?.audience);
  if (!parsed.ok) return parsed;
  const chosen = parseChannels(input?.channels);
  const db = getDb();
  const all = await countAudience(db, parsed.filter, CHANNELS);
  const companies = chosen.length === CHANNELS.length ? all.companies : chosen.length ? (await countAudience(db, parsed.filter, chosen)).companies : 0;
  return { ok: true, companies, byChannel: all.byChannel };
}

/** Dados do projeto para a prévia (empresa e pessoa de exemplo). */
export async function previewContextAction(billId: string): Promise<RenderContext> {
  await requireUser();
  return dispatchPreviewContext(getDb(), typeof billId === "string" && isUuid(billId) ? billId : null);
}

export type DispatchInput = {
  id: string;
  audience: AudienceInput;
  channels: string[];
  templateId: string;
  subject: string;
  body: string;
};
const INTENTS = ["salvar", "teste", "revisar"] as const;
export type Intent = (typeof INTENTS)[number];

/** Só mensagens que nós escrevemos chegam à tela; o resto vira texto genérico e vai para o log. */
function shown(e: unknown, fallback: string): string[] {
  if (e instanceof DispatchError) return e.messages;
  console.error("Mobilização:", fallback, e);
  return [fallback];
}
export type DispatchFormResult = { id?: string; errors: string[]; notice?: string };

/** Confere e grava o rascunho; devolve o id ou os erros. */
async function save(input: DispatchInput): Promise<{ id: string } | { errors: string[] }> {
  const user = await requireUser();
  const db = getDb();
  const errors: string[] = [];
  const id = typeof input?.id === "string" ? input.id : "";
  if (id && !isUuid(id)) return { errors: ["Rascunho não encontrado."] };
  const parsed = parseAudience(input?.audience);
  if (!parsed.ok) errors.push(parsed.error);
  const channels = parseChannels(input?.channels);
  const subject = typeof input?.subject === "string" ? input.subject.replace(/\s+/g, " ").trim() : "";
  const body = typeof input?.body === "string" ? input.body.replace(/\r\n/g, "\n") : "";
  if (subject.length > MAX_SUBJECT) errors.push(`O assunto passa de ${MAX_SUBJECT} caracteres.`);
  if (body.length > MAX_BODY) errors.push(`O texto passa de ${MAX_BODY} caracteres.`);

  const templateId = typeof input?.templateId === "string" ? input.templateId : "";
  if (templateId) {
    const templates = await listTemplates(db);
    if (!isUuid(templateId) || !templates.some((t) => t.id === templateId)) errors.push("Modelo não encontrado.");
  }
  const billId = parsed.ok ? parsed.filter.billId : undefined;
  if (billId) {
    const [bill] = await db.select({ id: bills.id }).from(bills).where(eq(bills.id, billId));
    if (!bill) errors.push("Projeto não encontrado.");
  }
  if (errors.length || !parsed.ok) return { errors };

  try {
    const saved = await saveDraft(db, user, {
      id: id || undefined,
      billId: billId ?? null,
      templateId: templateId || null,
      channels,
      audience: parsed.filter,
      subject: subject || null,
      body,
    });
    return { id: saved };
  } catch (e) {
    return { errors: shown(e, "Não foi possível salvar o rascunho. Tente de novo.") };
  }
}

/** Os três botões do formulário: salvar rascunho, enviar teste para mim e revisar antes de enviar. */
export async function dispatchFormAction(input: DispatchInput, intent: Intent): Promise<DispatchFormResult> {
  const user = await requireUser();
  if (!(INTENTS as readonly string[]).includes(intent)) return { errors: ["Ação inválida."] };
  const saved = await save(input);
  if ("errors" in saved) return { errors: saved.errors };
  const { id } = saved;
  revalidatePath("/mobilizacao/disparos");

  if (intent === "salvar") return { id, errors: [], notice: "Rascunho salvo." };

  if (intent === "teste") {
    const channels = parseChannels(input.channels);
    if (!channels.length) return { id, errors: ["Escolha ao menos um canal para o teste."] };
    if (!String(input.body ?? "").trim()) return { id, errors: ["Escreva o texto da mensagem antes do teste."] };
    try {
      const r = await sendTest(getDb(), user, id, { channels: channelsFromEnv() });
      const lines: string[] = [];
      if (r.sent.length) lines.push(`Teste enviado (${r.sent.map((c) => CHANNEL_LABEL[c]).join(", ")}). O e-mail vai para ${user.email}.`);
      if (r.skipped.includes("whatsapp")) lines.push("O WhatsApp não foi testado: falta configurar o telefone de teste.");
      if (r.skipped.includes("push")) lines.push("As notificações não têm envio de teste.");
      if (r.skipped.includes("email")) lines.push("O e-mail não foi testado: o canal ainda não está configurado.");
      return { id, errors: [], notice: lines.join(" ") || "Nada foi enviado." };
    } catch (e) {
      // O detalhe do provedor fica no log do servidor.
      console.error("Mobilização: o envio de teste falhou.", e instanceof Error ? e.message : e);
      return { id, errors: ["O envio de teste falhou. Confira a configuração dos canais com um administrador."] };
    }
  }

  // Revisar: só segue para a confirmação se o disparo puder sair.
  const db = getDb();
  const [d] = await db.select().from(dispatches).where(eq(dispatches.id, id));
  const errors = validateDispatch(
    { channels: d.channels as Channel[], subject: d.subject, body: d.body, templateId: d.templateId, billId: d.billId },
    await listTemplates(db, { includeArchived: true }),
    channelStatus(),
    await validationContext(db, d.billId),
  );
  if (errors.length) return { id, errors };
  redirect(`/mobilizacao/disparos/${id}`);
}

export type ConfirmState = { errors: string[] } | null;

/** Confirmação final: valida de novo (canais, modelo, texto) logo antes de enfileirar. */
export async function confirmDispatchAction(_prev: ConfirmState, fd: FormData): Promise<ConfirmState> {
  const user = await requireUser();
  const id = String(fd.get("id") ?? "");
  const fingerprint = String(fd.get("revisado") ?? "");
  if (!isUuid(id)) return { errors: ["Disparo não encontrado."] };
  const db = getDb();
  const [d] = await db.select().from(dispatches).where(eq(dispatches.id, id));
  if (!d) return { errors: ["Disparo não encontrado."] };
  if (d.status !== "rascunho") redirect(`/mobilizacao/disparos/${id}`);
  const templates = await listTemplates(db, { includeArchived: true });
  const errors = validateDispatch(
    { channels: d.channels as Channel[], subject: d.subject, body: d.body, templateId: d.templateId, billId: d.billId },
    templates,
    channelStatus(),
    await validationContext(db, d.billId),
  );
  if (errors.length) return { errors };
  if (dispatchFingerprint(d) !== fingerprint) return { errors: ["O rascunho mudou depois da revisão; confira de novo."] };
  try {
    // A conferência se repete dentro da transação, sobre a linha travada.
    await confirmDispatch(db, user, id, new Date(), { fingerprint, status: channelStatus() });
  } catch (e) {
    // Outro clique já enviou: mostra o relatório em vez de um erro.
    if (e instanceof DispatchError && e.code === "nao_rascunho") redirect(`/mobilizacao/disparos/${id}`);
    return { errors: shown(e, "Não foi possível enviar agora. Tente de novo.") };
  }
  revalidatePath("/mobilizacao");
  revalidatePath("/mobilizacao/disparos");
  redirect(`/mobilizacao/disparos/${id}?feito=enviado`);
}

/** Cancela o que ainda está na fila. */
export async function cancelDispatchAction(fd: FormData) {
  await requireUser();
  const id = String(fd.get("id") ?? "");
  if (!isUuid(id)) redirect("/mobilizacao/disparos");
  let feito = "cancelado";
  try {
    await cancelDispatch(getDb(), id, new Date());
  } catch (e) {
    if (e instanceof DispatchError) feito = "nao-cancelado";
    else {
      console.error("Mobilização: falha ao cancelar o disparo.", e);
      feito = "erro";
    }
  }
  revalidatePath("/mobilizacao/disparos");
  redirect(`/mobilizacao/disparos/${id}?feito=${feito}`);
}
