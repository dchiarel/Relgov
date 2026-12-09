import type { FIELDS } from "@/lib/mobilization/render";

export type FieldName = (typeof FIELDS)[number];

/** Nome de cada campo na tela, na ordem da lista de inserir. Também usado no navegador (sem dependências do servidor). */
export const FIELD_LABEL: Record<FieldName, string> = {
  empresa: "Nome da empresa",
  pessoa: "Nome da pessoa",
  projeto: "Projeto",
  numero: "Número",
  situacao: "Situação",
  pauta_data: "Data da pauta",
  pauta_comissao: "Comissão",
  link: "Link do projeto",
  parlamentares: "Parlamentares",
  link_whatsapp: "Link do WhatsApp",
};

export const CHANNEL_OPTIONS = [
  { value: "email", label: "E-mail" },
  { value: "whatsapp", label: "WhatsApp" },
  { value: "push", label: "Notificação" },
] as const;

export const WA_STATUS = {
  aprovado: { label: "Aprovado pela Meta", tone: "ok" },
  em_analise: { label: "Em análise na Meta", tone: "warn" },
  recusado: { label: "Recusado pela Meta", tone: "danger" },
} as const;
