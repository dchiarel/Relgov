import type { Position } from "@/lib/votes/position";
import { isNoteIcon } from "./icons";
import { MAX_CAPTION, MAX_FIGURE_BYTES, sniffImageType, type FigurePosition } from "./figure";

/**
 * `figure.upload`: bytes do arquivo novo (vazio = nenhum). Sem upload nem `remove`, a figura salva
 * fica, com a legenda e a posição enviadas.
 */
export type FigureInput = { upload?: Uint8Array; caption: string; position: FigurePosition; remove?: boolean };
export type ArgumentInput = { icon: string; title: string; body: string; figure?: FigureInput };

const MAX_TITLE = 120;
const MAX_BODY = 4000;

/** `hasExisting`: o argumento já tem figura salva (edição). */
export function validateArgument(a: ArgumentInput, hasExisting = false): { ok: true } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  if (!isNoteIcon(a.icon)) errors.icon = "Escolha um símbolo da galeria.";
  if (!a.title.trim()) errors.title = "Dê um título ao argumento.";
  else if (a.title.trim().length > MAX_TITLE) errors.title = "O título passa de 120 caracteres.";
  if (!a.body.trim()) errors.body = "Escreva o argumento.";
  else if (a.body.trim().length > MAX_BODY) errors.body = "O texto passa de 4.000 caracteres.";
  const f = a.figure;
  const upload = f?.upload?.length ? f.upload : undefined;
  if (f && upload) {
    if (!sniffImageType(upload)) errors.figure = "A figura precisa ser uma imagem PNG, JPG ou WebP.";
    else if (upload.length > MAX_FIGURE_BYTES) errors.figure = "A figura passa de 5 MB.";
  }
  if (f && !f.remove && (upload || hasExisting) && !errors.figure) {
    if (!f.caption.trim()) errors.figureCaption = "Escreva a legenda da figura.";
    else if (f.caption.trim().length > MAX_CAPTION) errors.figureCaption = "A legenda passa de 200 caracteres.";
  }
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
