import { isIsoDate } from "@/lib/dates";
import { isRequestKind, isRequestResult, type RequestKind, type RequestResult } from "@/lib/requests/kinds";

export type ContactStatus = "open" | "done" | "cancelled";
export const CONTACT_STATUSES: ContactStatus[] = ["open", "done", "cancelled"];
export const STATUS_LABEL: Record<ContactStatus, string> = { open: "Aberto", done: "Concluído", cancelled: "Cancelado" };

/** `result`: resultado do pedido do registro para esta pessoa (só vale quando há pedido). */
export type LegislatorParty = { legislatorId: string; viaAide: boolean; aideName?: string; result?: RequestResult };
export type StakeholderParty = { stakeholderId: string; viaAide: boolean; aideName?: string; result?: RequestResult };
export type OtherParty = { otherName: string; otherRole: string; result?: RequestResult };
export type ContactParty = LegislatorParty | StakeholderParty | OtherParty;

export type ContactInput = {
  billIds: string[];
  parties: ContactParty[];
  date: string;
  content: string;
  status?: ContactStatus;
  result?: string;
  nextAction?: string;
  dueDate?: string;
  /** Pedido feito na conversa; "" ou ausente: sem pedido. */
  requestKind?: RequestKind | "";
};

export const isOtherParty = (p: ContactParty): p is OtherParty => "otherName" in p;
export const isStakeholderParty = (p: ContactParty): p is StakeholderParty => "stakeholderId" in p;
const MAX_CONTENT = 10_000;

export function validateContact(
  input: ContactInput,
  today: string,
): { ok: true } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};

  if (input.billIds.length === 0) errors.billIds = "Escolha ao menos um projeto.";

  if (input.parties.length === 0) errors.parties = "Informe com quem você falou.";
  else if (input.parties.some((p) => (isOtherParty(p) ? !p.otherName.trim() : isStakeholderParty(p) ? !p.stakeholderId : !p.legislatorId))) {
    errors.parties = "Informe o nome do interlocutor.";
  }

  if (!isIsoDate(input.date)) errors.date = "Data inválida.";
  else if (input.date > today) errors.date = "A data não pode ser futura.";

  if (!input.content.trim()) errors.content = "Escreva o assunto.";
  else if (input.content.length > MAX_CONTENT) errors.content = "O assunto passa de 10.000 caracteres.";

  if (input.status && !CONTACT_STATUSES.includes(input.status)) errors.status = "Status inválido.";

  if (input.requestKind && !isRequestKind(input.requestKind)) errors.requestKind = "Tipo de pedido inválido.";
  if (!errors.parties && input.parties.some((p) => p.result !== undefined && !isRequestResult(p.result))) errors.parties = "Resultado do pedido inválido.";

  if (input.dueDate) {
    if (!isIsoDate(input.dueDate)) errors.dueDate = "Prazo inválido.";
    else if (!input.nextAction?.trim()) errors.nextAction = "Descreva a próxima ação do prazo.";
  }

  return Object.keys(errors).length ? { ok: false, errors } : { ok: true };
}
