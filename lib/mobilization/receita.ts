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

export async function lookupCnpj(
  cnpj: string,
  fetchFn: typeof fetch = fetch,
): Promise<CnpjInfo | null> {
  try {
    const res = await fetchFn(`https://brasilapi.com.br/api/cnpj/v1/${cnpj}`, {
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const j = (await res.json()) as Record<string, unknown>;
    const legalName = str(j.razao_social);
    if (!legalName) return null;
    return {
      legalName,
      tradeName: str(j.nome_fantasia),
      city: str(j.municipio),
      uf: str(j.uf),
      cnae: str(j.cnae_fiscal_descricao),
    };
  } catch {
    return null; // rede, timeout ou JSON inválido
  }
}
