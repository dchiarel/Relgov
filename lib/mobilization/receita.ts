// Consulta pública de CNPJ na BrasilAPI (dados da Receita). Nunca lança.

export type CnpjInfo = {
  legalName: string;
  tradeName?: string;
  city?: string;
  uf?: string;
  cnae?: string;
};

const str = (v: unknown): string | undefined =>
  typeof v === "string" && v.trim() ? v.trim() : undefined;

export type CnpjLookup = { kind: "ok"; info: CnpjInfo } | { kind: "not_found" } | { kind: "unavailable" };

/** Como `lookupCnpj`, mas separa "a Receita não conhece o CNPJ" (404) de "não deu para consultar". */
export async function lookupCnpjDetailed(
  cnpj: string,
  fetchFn: typeof fetch = fetch,
): Promise<CnpjLookup> {
  try {
    const res = await fetchFn(`https://brasilapi.com.br/api/cnpj/v1/${cnpj}`, {
      signal: AbortSignal.timeout(8000),
    });
    if (res.status === 404) return { kind: "not_found" };
    if (!res.ok) return { kind: "unavailable" };
    const j = (await res.json()) as Record<string, unknown>;
    const legalName = str(j.razao_social);
    if (!legalName) return { kind: "unavailable" };
    const info: CnpjInfo = { legalName };
    for (const [key, field] of [["tradeName", "nome_fantasia"], ["city", "municipio"], ["uf", "uf"], ["cnae", "cnae_fiscal_descricao"]] as const) {
      const v = str(j[field]);
      if (v) info[key] = v;
    }
    return { kind: "ok", info };
  } catch {
    return { kind: "unavailable" }; // rede, timeout ou JSON inválido
  }
}

export async function lookupCnpj(
  cnpj: string,
  fetchFn: typeof fetch = fetch,
): Promise<CnpjInfo | null> {
  const r = await lookupCnpjDetailed(cnpj, fetchFn);
  return r.kind === "ok" ? r.info : null;
}
