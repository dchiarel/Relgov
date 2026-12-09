/** Figuras dos argumentos da nota técnica: tipos aceitos, limites e numeração. Sem dependências do servidor. */

export const FIGURE_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export type FigureType = (typeof FIGURE_TYPES)[number];
export const MAX_FIGURE_BYTES = 5 * 1024 * 1024;
export const MAX_CAPTION = 200;
export type FigurePosition = "antes" | "depois";
export const isFigurePosition = (x: unknown): x is FigurePosition => x === "antes" || x === "depois";

const starts = (b: Uint8Array, sig: number[], at = 0) => b.length >= at + sig.length && sig.every((v, i) => b[at + i] === v);
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));

/** Tipo da imagem pelos primeiros bytes (o nome e o tipo informados pelo navegador não valem). */
export function sniffImageType(bytes: Uint8Array): FigureType | null {
  if (starts(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (starts(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (starts(bytes, ascii("RIFF")) && starts(bytes, ascii("WEBP"), 8)) return "image/webp";
  return null;
}

/** "Figura N": só os argumentos com figura, na ordem da nota. */
export function figureNumbers(args: { id: string; figure: unknown | null }[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const a of args) if (a.figure) out.set(a.id, out.size + 1);
  return out;
}
