// Leitura do CSV de empresas do Representa+ (arquivo da TI). Só lê e valida; quem grava é importCompanies.
import { normalizeCnpj } from "@/lib/mobilization/ids";

export type CompanyCsvRow = {
  /** Linha do arquivo onde o registro começa (o cabeçalho é a linha 1). */
  line: number;
  cnpj: string;
  legalName: string;
  tradeName?: string;
  name?: string;
  role?: string;
  email?: string;
  phone?: string;
  city?: string;
  uf?: string;
  /** Códigos do projeto no CMS (cms_id), como vieram. */
  projects: string[];
  /** Data do aceite dos termos do Representa+ (meio-dia em Brasília), ou null. */
  acceptedAt: Date | null;
};
export type CsvIssue = { line: number; message: string };

// Cabeçalho comparado sem acento, sem pontuação e em minúsculas ("E-mail" = "email" = "EMAIL").
const key = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

const FIELDS = {
  cnpj: ["cnpj"],
  legalName: ["razaosocial"],
  tradeName: ["nomefantasia"],
  name: ["nome", "contato", "nomedocontato"],
  role: ["cargo"],
  email: ["email"],
  phone: ["telefone", "celular", "whatsapp"],
  city: ["municipio", "cidade"],
  uf: ["uf", "estado"],
  projects: ["projetosacompanhados", "projetos"],
  accepted: ["aceite", "datadoaceite"],
} as const;
type Field = keyof typeof FIELDS;

/** Registros com a linha em que cada um começa. Campos entre aspas podem ter separador, aspas dobradas e quebras de linha. */
function records(src: string, sep: string): { line: number; cells: string[] }[] {
  const out: { line: number; cells: string[] }[] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  let line = 1;
  let start = 1;
  const push = () => {
    row.push(field);
    if (!(row.length === 1 && row[0].trim() === "")) out.push({ line: start, cells: row });
    row = [];
    field = "";
  };
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (ch === "\n") line++;
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") {
        i++;
        line++;
      } else if (ch === "\r") line++;
      push();
      start = line;
    } else field += ch;
  }
  if (field || row.length) push();
  return out;
}

const tidy = (s: string | undefined) => s?.replace(/\s+/g, " ").trim() || undefined;

/** "15/03/2025", "15/03/2025 10:00", "2025-03-15" ou "2025-03-15T10:00" → meio-dia desse dia em Brasília. */
function parseDate(s: string): Date | null {
  const br = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s.*)?$/.exec(s);
  const iso = /^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/.exec(s);
  const parts = br ? [br[3], br[2], br[1]] : iso ? [iso[1], iso[2], iso[3]] : null;
  if (!parts) return null;
  const [y, m, d] = parts;
  const date = new Date(`${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}T12:00:00-03:00`);
  // 31/02 vira 03/03 no Date: confere se o dia continua o mesmo.
  if (Number.isNaN(date.getTime()) || date.getUTCDate() !== Number(d) || date.getUTCMonth() + 1 !== Number(m)) return null;
  return date;
}

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/**
 * CSV de empresas: separador `;` ou `,` (o do cabeçalho), cabeçalho por nome, em qualquer ordem.
 * Obrigatórias: CNPJ e Razão social. Opcionais: Nome fantasia, Nome, Cargo, E-mail, Telefone, Município, UF,
 * Projetos acompanhados (códigos do CMS separados por `|`) e Aceite (data).
 * Linha com erro fica fora e é reportada; as outras seguem.
 */
export function parseCompaniesCsv(text: string): { rows: CompanyCsvRow[]; errors: CsvIssue[]; warnings: CsvIssue[] } {
  const src = text.replace(/^﻿/, "");
  const firstLine = src.split(/\r?\n/, 1)[0] ?? "";
  const sep = firstLine.includes(";") ? ";" : ",";
  const [header, ...body] = records(src, sep);
  const errors: CsvIssue[] = [];
  const warnings: CsvIssue[] = [];
  if (!header) return { rows: [], errors: [{ line: 1, message: "Arquivo vazio." }], warnings };

  const col = {} as Record<Field, number>;
  header.cells.forEach((h, i) => {
    const k = key(h);
    for (const [f, names] of Object.entries(FIELDS) as [Field, readonly string[]][]) if (names.includes(k) && col[f] === undefined) col[f] = i;
  });
  if (col.cnpj === undefined || col.legalName === undefined) {
    return { rows: [], errors: [{ line: header.line, message: "O cabeçalho precisa ter as colunas CNPJ e Razão social." }], warnings };
  }

  const rows: CompanyCsvRow[] = [];
  for (const { line, cells } of body) {
    const get = (f: Field) => (col[f] === undefined ? undefined : tidy(cells[col[f]]));
    const rawCnpj = get("cnpj");
    const cnpj = rawCnpj ? normalizeCnpj(rawCnpj) : null;
    if (!cnpj) {
      errors.push({ line, message: rawCnpj ? `CNPJ inválido: ${rawCnpj}.` : "CNPJ em branco." });
      continue;
    }
    const legalName = get("legalName");
    if (!legalName) {
      errors.push({ line, message: "Razão social em branco." });
      continue;
    }
    const rawAccepted = get("accepted");
    const acceptedAt = rawAccepted ? parseDate(rawAccepted) : null;
    if (rawAccepted && !acceptedAt) {
      errors.push({ line, message: `Data do Aceite inválida: ${rawAccepted} (use DD/MM/AAAA).` });
      continue;
    }
    let email = get("email")?.toLowerCase();
    if (email && !EMAIL.test(email)) {
      warnings.push({ line, message: `E-mail inválido, ignorado: ${email}.` });
      email = undefined;
    }
    rows.push({
      line,
      cnpj,
      legalName,
      tradeName: get("tradeName"),
      name: get("name"),
      role: get("role"),
      email,
      phone: get("phone"),
      city: get("city"),
      uf: get("uf")?.toUpperCase(),
      projects: (get("projects") ?? "")
        .split("|")
        .map((p) => p.trim())
        .filter(Boolean),
      acceptedAt,
    });
  }
  return { rows, errors, warnings };
}
