/** Menções "@Nome Completo" num texto livre. Acento e maiúsculas não importam. */

const foldChar = (c: string) => c.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Texto sem acento, minúsculo, e para cada caractere dele a posição no original. */
function foldWithMap(text: string): { folded: string; map: number[] } {
  let folded = "";
  const map: number[] = [];
  let i = 0;
  for (const ch of text) {
    for (const f of foldChar(ch)) {
      folded += f;
      map.push(i);
    }
    i += ch.length;
  }
  map.push(text.length);
  return { folded, map };
}

const isWordChar = (c: string | undefined) => c !== undefined && /[\p{L}\p{N}]/u.test(c);

/** Posições [início, fim) no texto original de cada "@Nome" inteiro. */
function findMentions(text: string, name: string): [number, number][] {
  const { folded, map } = foldWithMap(text);
  const needle = "@" + [...name.trim()].map(foldChar).join("");
  const out: [number, number][] = [];
  let from = 0;
  for (;;) {
    const at = folded.indexOf(needle, from);
    if (at < 0) break;
    const end = at + needle.length;
    if (!isWordChar(folded[end])) out.push([map[at], map[end]]);
    from = at + 1;
  }
  return out;
}

/**
 * Cada "@Nome" de `names` no texto: posições no original e o índice do nome. Quando um nome
 * começa outro ("Ana Paula" e "Ana Paula Souza"), vale o mais longo. Em ordem de posição.
 */
export function mentionSpans(text: string, names: string[]): { start: number; end: number; index: number }[] {
  if (!text.includes("@")) return [];
  const order = names
    .map((name, index) => ({ name: name.trim(), index }))
    .filter((n) => n.name)
    .sort((a, b) => b.name.length - a.name.length);
  const taken: { start: number; end: number; index: number }[] = [];
  for (const { name, index } of order) {
    for (const [start, end] of findMentions(text, name)) {
      if (!taken.some((t) => start < t.end && end > t.start)) taken.push({ start, end, index });
    }
  }
  return taken.sort((a, b) => a.start - b.start);
}

/** Quem tem o "@Nome" no texto (escolhido na lista ou digitado), na ordem em que aparece. Sem repetição. */
export function mentionedIds(text: string, candidates: { id: string; name: string }[]): string[] {
  const out: string[] = [];
  for (const { index } of mentionSpans(text, candidates.map((c) => c.name))) {
    const id = candidates[index].id;
    if (!out.includes(id)) out.push(id);
  }
  return out;
}

/** Tira "@Nome" do texto e arruma os espaços e vírgulas que sobram. */
export function stripMention(text: string, name: string): string {
  let out = text;
  for (const [a, b] of findMentions(text, name).reverse()) out = out.slice(0, a) + out.slice(b);
  return out
    .replace(/\s+([,.;:])/g, "$1")
    .replace(/([,;:])\1+/g, "$1")
    .replace(/\s{2,}/g, " ")
    .replace(/^[\s,;:]+/, "")
    .trim();
}
