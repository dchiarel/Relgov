import type { Position } from "@/lib/votes/position";
import { isNoteIcon } from "./icons";

export type ArgumentInput = { icon: string; title: string; body: string };

const MAX_TITLE = 120;
const MAX_BODY = 4000;

export function validateArgument(a: ArgumentInput): { ok: true } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  if (!isNoteIcon(a.icon)) errors.icon = "Escolha um símbolo da galeria.";
  if (!a.title.trim()) errors.title = "Dê um título ao argumento.";
  else if (a.title.trim().length > MAX_TITLE) errors.title = "O título passa de 120 caracteres.";
  if (!a.body.trim()) errors.body = "Escreva o argumento.";
  else if (a.body.trim().length > MAX_BODY) errors.body = "O texto passa de 4.000 caracteres.";
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true };
}

/** O que falta para um rascunho poder ser aprovado. A lista vem na ordem em que aparece na tela. */
export function validateForApproval(d: { shortName: string; summary: string; position: Position; argumentCount: number }): { ok: true } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  if (!d.shortName.trim()) errors.push("Dê um nome curto à nota.");
  if (!d.summary.trim()) errors.push("Escreva o resumo do projeto.");
  if (d.position === "none") errors.push("Defina a posição da Fecomércio na nota.");
  if (d.argumentCount < 1) errors.push("Inclua ao menos um argumento.");
  return errors.length ? { ok: false, errors } : { ok: true };
}
