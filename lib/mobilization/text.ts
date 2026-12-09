/** Campos e preenchimento do texto das mensagens. Sem dependências do servidor: serve também à prévia no navegador. */
export const FIELDS = [
  "empresa",
  "pessoa",
  "projeto",
  "numero",
  "situacao",
  "pauta_data",
  "pauta_comissao",
  "link",
  "parlamentares",
  "link_whatsapp",
] as const;

export type RenderContext = Partial<Record<(typeof FIELDS)[number], string>>;

const FIELD_RX = /\{\{(\w+)\}\}/g;

/** Troca {{campo}} pelo valor. Campo conhecido sem valor vira ""; campo desconhecido fica como está. */
export function renderText(body: string, ctx: RenderContext): string {
  return body.replace(FIELD_RX, (whole, name: string) => {
    if (!(FIELDS as readonly string[]).includes(name)) return whole;
    return ctx[name as (typeof FIELDS)[number]] ?? "";
  });
}

/** Texto de um modelo do WhatsApp com cada {{n}} trocado pelo campo mapeado (sem campo, fica como está). */
export function renderWhatsappTemplate(body: string, params: string[], ctx: RenderContext): string {
  return body.replace(/\{\{(\d+)\}\}/g, (whole, n: string) => {
    const field = params[Number(n) - 1] as (typeof FIELDS)[number] | undefined;
    return field ? (ctx[field] ?? "") : whole;
  });
}
