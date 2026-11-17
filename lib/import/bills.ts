import { formatBillRef, parseBillRef } from "@/lib/billref";
import { MANUAL_TYPE, MAN_RESERVED } from "@/lib/manual";
import type { House } from "@/lib/sources";

export type ImportRow = { house: House; type: string; number: number; year: number; ownerEmail?: string };
export type ImportResult = { rows: ImportRow[]; errors: { line: number; message: string }[] };

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();

function parseHouse(text: string): House | null {
  const t = fold(text);
  if (t === "alrs" || t === "al" || t === "assembleia" || t === "assembleia legislativa") return "alrs";
  if (t === "camara" || t === "camara dos deputados" || t === "cd") return "camara";
  if (t === "senado" || t === "senado federal" || t === "sf") return "senado";
  return null;
}

/**
 * Planilha de carga inicial: colunas `casa;projeto;responsavel`.
 * Aceita `;` ou `,` como separador, com ou sem linha de cabeçalho.
 */
export function parseBillsCsv(csv: string): ImportResult {
  const rows: ImportRow[] = [];
  const errors: ImportResult["errors"] = [];
  const seen = new Set<string>();
  const lines = csv.replace(/^﻿/, "").split(/\r?\n/);

  lines.forEach((raw, i) => {
    const line = i + 1;
    if (!raw.trim()) return;
    const cols = raw.split(raw.includes(";") ? ";" : ",").map((c) => c.trim());
    const [houseText = "", refText = "", ownerText = ""] = cols;
    if (line === 1 && fold(houseText) === "casa") return;

    const house = parseHouse(houseText);
    if (!house) return void errors.push({ line, message: `Casa não reconhecida: "${houseText}"` });
    const ref = parseBillRef(refText);
    if (!ref) return void errors.push({ line, message: `Projeto não reconhecido: "${refText}"` });
    if (ref.type === MANUAL_TYPE) return void errors.push({ line, message: MAN_RESERVED });
    const ownerEmail = ownerText.toLowerCase();
    if (ownerEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail)) {
      return void errors.push({ line, message: `E-mail do responsável inválido: "${ownerText}"` });
    }
    const key = `${house}:${ref.type}:${ref.number}:${ref.year}`;
    if (seen.has(key)) return void errors.push({ line, message: `Projeto repetido na planilha: ${formatBillRef(ref)}` });
    seen.add(key);
    rows.push(ownerEmail ? { house, ...ref, ownerEmail } : { house, ...ref });
  });
  return { rows, errors };
}
