import Link from "next/link";
import { IconChevronLeft, IconChevronRight, IconPlus, IconSend } from "@tabler/icons-react";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth/guard";
import { isUuid } from "@/lib/ids";
import { billLabel } from "@/lib/labels";
import { dispatchBills, listDispatches, type DispatchRow } from "@/lib/data/mobilization/dispatches";
import { Button, ButtonLink, buttonClass } from "@/components/ui/button";
import { inputClass } from "@/components/ui/field";
import { EmptyState } from "@/components/ui/feedback";
import { PageHeader, Panel } from "@/components/ui/layout";
import { DispatchStatus, channelList, countsText, projectName, when } from "./labels";

export const metadata = { title: "Disparos" };

const one = (v: unknown) => (typeof v === "string" ? v : "");

function DispatchLink({ r }: { r: DispatchRow }) {
  const project = projectName(r);
  const who = r.sentByName ?? r.createdByName;
  const numbers = countsText(r.counts);
  const href = r.status === "rascunho" ? `/mobilizacao/disparos/novo?rascunho=${r.id}` : `/mobilizacao/disparos/${r.id}`;
  return (
    <Link href={href} className="flex min-h-16 items-start gap-3 px-4 py-3 transition-colors hover:bg-sunken sm:px-5">
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-[15px] font-medium text-ink">{r.subject || (project ? `Disparo sobre ${project}` : "Disparo sem assunto")}</span>
        <span className="text-[13px] text-ink-faint">
          <time className="tabular">{when(r.sentAt ?? r.createdAt)}</time>
          {who && ` · ${who}`}
          {project && ` · ${project}`}
        </span>
        <span className="text-[13px] text-ink-soft">
          {channelList(r.channels)}
          {numbers && ` · ${numbers}`}
        </span>
      </span>
      <DispatchStatus status={r.status} />
    </Link>
  );
}

export default async function DisparosPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireUser();
  const sp = await searchParams;
  const projeto = isUuid(one(sp.projeto)) ? one(sp.projeto) : "";
  const pageRaw = Number.parseInt(one(sp.pagina), 10);
  const page = Number.isFinite(pageRaw) && pageRaw > 1 ? Math.min(pageRaw, 100000) : 1;
  const db = getDb();
  const [list, billsWithDispatch] = await Promise.all([listDispatches(db, { page, billId: projeto || undefined }), dispatchBills(db)]);
  const pages = Math.max(1, Math.ceil(list.total / list.pageSize));
  const pageHref = (p: number) => {
    const q = new URLSearchParams();
    if (projeto) q.set("projeto", projeto);
    if (p > 1) q.set("pagina", String(p));
    const s = q.toString();
    return s ? `/mobilizacao/disparos?${s}` : "/mobilizacao/disparos";
  };

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Disparos"
        actions={
          <ButtonLink href={projeto ? `/mobilizacao/disparos/novo?projeto=${projeto}` : "/mobilizacao/disparos/novo"} icon={<IconPlus stroke={2} />}>
            Novo disparo
          </ButtonLink>
        }
      >
        <p>Mensagens enviadas às empresas: quando, por quem, sobre qual projeto e quantas saíram.</p>
      </PageHeader>

      {billsWithDispatch.length > 0 && (
        <form method="get" className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <label className="flex flex-1 flex-col gap-1.5">
            <span className="text-sm font-medium text-ink">Projeto</span>
            <select name="projeto" defaultValue={projeto} className={inputClass}>
              <option value="">Todos os projetos</option>
              {billsWithDispatch.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.nickname ? `${b.nickname} (${billLabel(b)})` : billLabel(b)}
                </option>
              ))}
            </select>
          </label>
          <Button type="submit" variant="secondary">
            Filtrar
          </Button>
        </form>
      )}

      <Panel flush>
        {list.rows.length ? (
          <ul className="divide-y divide-line">
            {list.rows.map((r) => (
              <li key={r.id}>
                <DispatchLink r={r} />
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            icon={<IconSend stroke={1.75} />}
            title={projeto ? "Nenhum disparo sobre este projeto" : "Nenhum disparo ainda"}
            action={
              <ButtonLink href="/mobilizacao/disparos/novo" variant="secondary" size="sm" icon={<IconPlus stroke={2} />}>
                Novo disparo
              </ButtonLink>
            }
          >
            Um disparo leva uma mensagem por e-mail, WhatsApp ou notificação às empresas cadastradas.
          </EmptyState>
        )}
      </Panel>

      {pages > 1 && (
        <nav aria-label="Páginas" className="flex items-center justify-between gap-3 text-sm text-ink-soft">
          {page > 1 ? (
            <Link href={pageHref(page - 1)} className={buttonClass("secondary", "sm")}>
              <IconChevronLeft stroke={1.75} />
              Anterior
            </Link>
          ) : (
            <span />
          )}
          <span className="tabular">
            Página {page} de {pages}
          </span>
          {page < pages ? (
            <Link href={pageHref(page + 1)} className={buttonClass("secondary", "sm")}>
              Próxima
              <IconChevronRight stroke={1.75} />
            </Link>
          ) : (
            <span />
          )}
        </nav>
      )}
    </div>
  );
}
