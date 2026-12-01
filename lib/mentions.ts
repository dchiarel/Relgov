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

/** Quem foi escolhido na lista (`claimed`) e cujo "@Nome" continua no texto. Sem repetição. */
export function mentionedIds(text: string, candidates: { id: string; name: string }[], claimed: string[]): string[] {
  const byId = new Map(candidates.map((c) => [c.id, c.name]));
  const out: string[] = [];
  for (const id of claimed) {
    const name = byId.get(id);
    if (!name || out.includes(id)) continue;
    if (findMentions(text, name).length) out.push(id);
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
