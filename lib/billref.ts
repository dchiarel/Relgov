export type BillRefParts = { type: string; number: number; year: number };

// Tipo (letras), número (com ponto de milhar opcional), separador, ano (2 ou 4 dígitos)
// e, opcionalmente, um sufixo de colegiado como " - CMCVM".
const RX =
  /^([a-z]{2,6})\s*(?:n\s*\.?\s*[ºo°]\s*\.?)?\s*(\d{1,3}(?:\.\d{3})+|\d{1,6})\s*(?:\/|-|\s+de\s+|\s+)\s*(\d{4}|\d{2})(?:\s*-\s*[a-zà-ú]+)?$/i;

/** Entende "PL 418/2026", "pl 418-2026", "PLP 12/26", "PEC nº 8 de 2025". Devolve null se não reconhecer. */
export function parseBillRef(text: string): BillRefParts | null {
  const m = RX.exec(text.trim());
  if (!m) return null;
  const number = Number(m[2].replaceAll(".", ""));
  if (!Number.isInteger(number) || number <= 0) return null;
  let year = Number(m[3]);
  if (m[3].length === 2) year += year > 50 ? 1900 : 2000;
  return { type: m[1].toUpperCase(), number, year };
}

export function formatBillRef(ref: BillRefParts): string {
  return `${ref.type} ${ref.number}/${ref.year}`;
}
