import Link from "next/link";
import { IconBuildingStore, IconCheck, IconChevronLeft, IconChevronRight, IconDownload, IconFileExport, IconSearch, IconX } from "@tabler/icons-react";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth/guard";
import {
  COMPANIES_PAGE_SIZE,
  ORIGINS,
  ORIGIN_LABEL,
  STATUSES,
  STATUS_LABEL,
  listCompanies,
  listCompanyCities,
  listTopics,
  type CompanyRow,
} from "@/lib/data/mobilization/companies";
import { formatCnpj } from "@/lib/mobilization/ids";
import { Button, buttonClass } from "@/components/ui/button";
import { inputClass } from "@/components/ui/field";
import { EmptyState, Notice } from "@/components/ui/feedback";
import { PageHeader, Panel } from "@/components/ui/layout";
import { CompanyStatus } from "../status";
import { ConfirmForm } from "../confirm-form";
import { reviewCompanyAction } from "./actions";
import { companyFilters, companySearch, withSearch } from "./filters";

export const metadata = { title: "Empresas" };

const DONE: Record<string, string> = {
  desatualizada: "A empresa já não estava em conferência; nada mudou. Confira a situação atual na lista.",
  aprovada: "Empresa aprovada. Ela passa a receber os avisos.",
  descadastrada: "Empresa descadastrada. Ninguém dela recebe mais avisos.",
};

const place = (r: { city: string | null; uf: string | null }) => [r.city, r.uf].filter(Boolean).join(" · ");

function CompanyLink({ r }: { r: CompanyRow }) {
  return (
    <Link href={`/mobilizacao/empresas/${r.id}`} className="flex min-h-16 items-center gap-3 px-4 py-3 transition-colors hover:bg-sunken sm:px-5">
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-[15px] font-medium text-ink">{r.legalName}</span>
        <span className="text-[13px] text-ink-faint">
          <span className="tabular whitespace-nowrap">{formatCnpj(r.cnpj)}</span>
          {place(r) && ` · ${place(r)}`}
        </span>
      </span>
      <CompanyStatus status={r.status} />
    </Link>
  );
}

export default async function EmpresasPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const search = companySearch(sp);
  const filters = companyFilters(sp);
  const feito = typeof sp.feito === "string" ? DONE[sp.feito] : undefined;
  const isAdmin = user.role === "admin";
  const db = getDb();
  const [list, review, topics, cities] = await Promise.all([
    listCompanies(db, filters),
    search.situacao === "em_conferencia" ? Promise.resolve(null) : listCompanies(db, { status: "em_conferencia" }),
    listTopics(db),
    listCompanyCities(db),
  ]);
  const page = filters.page ?? 1;
  const pages = Math.max(1, Math.ceil(list.total / COMPANIES_PAGE_SIZE));
  const filtered = !!(search.q || search.situacao || search.origem || search.tema || search.municipio);
  const here = withSearch("/mobilizacao/empresas", search);
  const exportHref = withSearch("/mobilizacao/empresas/exportar", { ...search, pagina: "" });

  return (
    <div className="flex flex-col gap-5">
      {feito && <Notice tone={sp.feito === "desatualizada" ? "warn" : "ok"}>{feito}</Notice>}

      <PageHeader
        title="Empresas"
        actions={
          <>
            {isAdmin && (
              <a href="/mobilizacao/empresas/representa" download className={buttonClass("secondary", "md", "h-auto min-h-11 max-w-full py-2 whitespace-normal")}>
                <IconFileExport stroke={1.75} />
                Empresas para criar no Representa+
              </a>
            )}
            <a href={exportHref} download className={buttonClass("secondary")}>
              <IconDownload stroke={1.75} />
              Exportar CSV
            </a>
          </>
        }
      >
        <p>Empresas que recebem os avisos de mobilização, vindas do Representa+ e do cadastro pelo WhatsApp.</p>
      </PageHeader>

      {review && review.total > 0 && (
        <Panel
          title="Em conferência"
          description={
            isAdmin
              ? "Cadastros que pedem uma olhada antes de receber avisos: telefone ou e-mail repetido em várias empresas, ou CNPJ sem dados da Receita."
              : "Cadastros que aguardam a conferência de um administrador."
          }
          flush
        >
          <ul className="divide-y divide-line">
            {review.rows.map((r) => (
              <li key={r.id} className="flex flex-col gap-2 py-1 sm:flex-row sm:items-center sm:gap-0">
                <div className="min-w-0 flex-1">
                  <CompanyLink r={r} />
                </div>
                {isAdmin && (
                  <div className="flex gap-2 px-4 pb-3 sm:pr-5 sm:pb-0 sm:pl-0">
                    <form action={reviewCompanyAction}>
                      <input type="hidden" name="id" value={r.id} />
                      <input type="hidden" name="decisao" value="aprovar" />
                      <input type="hidden" name="voltar" value={here} />
                      <Button type="submit" variant="secondary" size="sm" icon={<IconCheck stroke={2} />}>
                        Aprovar
                      </Button>
                    </form>
                    <ConfirmForm action={reviewCompanyAction} message={`Descadastrar ${r.legalName}? Ninguém da empresa receberá mais avisos.`}>
                      <input type="hidden" name="id" value={r.id} />
                      <input type="hidden" name="decisao" value="descadastrar" />
                      <input type="hidden" name="voltar" value={here} />
                      <Button type="submit" variant="danger" size="sm" icon={<IconX stroke={2} />}>
                        Descadastrar
                      </Button>
                    </ConfirmForm>
                  </div>
                )}
              </li>
            ))}
          </ul>
          {review.total > review.rows.length && (
            <p className="border-t border-line px-4 py-3 text-sm sm:px-5">
              <Link href="/mobilizacao/empresas?situacao=em_conferencia" className="font-medium text-brand hover:underline">
                Ver as {review.total} empresas em conferência
              </Link>
            </p>
          )}
        </Panel>
      )}

      <form method="get" className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-[13px] font-medium text-ink-soft sm:col-span-2">
          Buscar
          <span className="relative">
            <IconSearch className="pointer-events-none absolute top-1/2 left-3 size-[18px] -translate-y-1/2 text-ink-faint" stroke={1.75} aria-hidden />
            <input name="q" defaultValue={search.q} placeholder="Razão social, nome fantasia ou CNPJ" className={`${inputClass} pl-10`} />
          </span>
        </label>
        <label className="flex flex-col gap-1 text-[13px] font-medium text-ink-soft">
          Situação
          <select name="situacao" defaultValue={search.situacao} className={inputClass}>
            <option value="">Todas</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[13px] font-medium text-ink-soft">
          Origem
          <select name="origem" defaultValue={search.origem} className={inputClass}>
            <option value="">Todas</option>
            {ORIGINS.map((o) => (
              <option key={o} value={o}>
                {ORIGIN_LABEL[o]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[13px] font-medium text-ink-soft">
          Tema
          <select name="tema" defaultValue={search.tema} className={inputClass}>
            <option value="">Todos</option>
            {topics.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
                {!t.active && " (desativado)"}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[13px] font-medium text-ink-soft">
          Município
          <select name="municipio" defaultValue={search.municipio} className={inputClass}>
            <option value="">Todos</option>
            {search.municipio && !cities.some((c) => c.toLowerCase() === search.municipio.toLowerCase()) && (
              <option value={search.municipio}>{search.municipio}</option>
            )}
            {cities.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        <div className="flex gap-2 sm:col-span-2">
          <Button type="submit" variant="secondary">
            Filtrar
          </Button>
          {filtered && (
            <Link href="/mobilizacao/empresas" className={buttonClass("ghost")}>
              Limpar filtros
            </Link>
          )}
        </div>
      </form>

      <Panel flush>
        {list.rows.length ? (
          <>
            <p className="border-b border-line px-4 py-2.5 text-[13px] text-ink-faint sm:px-5">
              {list.total === 1 ? "1 empresa" : `${list.total.toLocaleString("pt-BR")} empresas`}
              {pages > 1 && ` · página ${page} de ${pages}`}
            </p>
            <ul className="divide-y divide-line">
              {list.rows.map((r) => (
                <li key={r.id}>
                  <CompanyLink r={r} />
                </li>
              ))}
            </ul>
          </>
        ) : list.total > 0 ? (
          <EmptyState
            icon={<IconBuildingStore stroke={1.75} />}
            title="Esta página não existe"
            action={
              <Link href={withSearch("/mobilizacao/empresas", { ...search, pagina: "" })} className={buttonClass("secondary")}>
                Voltar à primeira página
              </Link>
            }
          />
        ) : (
          <EmptyState icon={<IconBuildingStore stroke={1.75} />} title={filtered ? "Nenhuma empresa com esse filtro" : "Nenhuma empresa cadastrada"}>
            {filtered
              ? "Tente outra busca ou limpe os filtros."
              : "As empresas chegam pela importação do Representa+ e pelo cadastro no WhatsApp. Quando a primeira chegar, ela aparece aqui."}
          </EmptyState>
        )}
      </Panel>

      {pages > 1 && (
        <nav aria-label="Páginas" className="flex items-center justify-between gap-2">
          {page > 1 ? (
            <Link href={withSearch("/mobilizacao/empresas", { ...search, pagina: page - 1 > 1 ? String(page - 1) : "" })} className={buttonClass("secondary")}>
              <IconChevronLeft stroke={1.75} />
              Anterior
            </Link>
          ) : (
            <span />
          )}
          {page < pages && (
            <Link href={withSearch("/mobilizacao/empresas", { ...search, pagina: String(page + 1) })} className={buttonClass("secondary")}>
              Próxima
              <IconChevronRight stroke={1.75} />
            </Link>
          )}
        </nav>
      )}
    </div>
  );
}
