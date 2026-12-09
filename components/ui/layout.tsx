import Link from "next/link";
import { IconChevronLeft } from "@tabler/icons-react";
import type { ReactNode } from "react";

/** Título da página, com volta opcional e ações à direita. */
export function PageHeader({
  title,
  kicker,
  back,
  actions,
  children,
}: {
  title: ReactNode;
  kicker?: ReactNode;
  back?: { href: string; label: string };
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-3">
      {back && (
        <Link href={back.href} className="-ml-1.5 flex min-h-9 w-fit items-center gap-0.5 rounded-control pr-2 text-sm text-ink-soft hover:text-brand">
          <IconChevronLeft className="size-[18px]" stroke={1.75} />
          {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div className="min-w-0 flex-1">
          {kicker && <div className="mb-1.5 flex flex-wrap items-center gap-2 text-sm text-ink-soft">{kicker}</div>}
          <h1 className="text-[1.375rem] leading-tight font-semibold tracking-[-0.01em] text-ink sm:text-2xl">{title}</h1>
          {children && <div className="mt-2 max-w-[68ch] text-[15px] leading-relaxed text-ink-soft">{children}</div>}
        </div>
        {actions && <div className="flex w-full min-w-0 flex-wrap gap-2 sm:w-auto sm:shrink-0">{actions}</div>}
      </div>
    </header>
  );
}

/** Painel: superfície branca sobre o fundo cinza. Um nível só; nunca um painel dentro de outro. */
export function Panel({
  title,
  description,
  actions,
  children,
  flush,
  id,
  icon,
}: {
  title?: ReactNode;
  /** Ícone ao lado do título, para achar a seção de relance. */
  icon?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  /** Sem espaçamento interno: para listas que vão de borda a borda. */
  flush?: boolean;
  id?: string;
}) {
  return (
    <section id={id} className="scroll-mt-20 overflow-hidden rounded-panel border border-line bg-surface shadow-panel">
      {(title || actions) && (
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-3">
            {icon && (
              <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-control bg-brand-soft text-brand [&>svg]:size-5">
                {icon}
              </span>
            )}
            <div className="min-w-0">
              {title && <h2 className="text-[17px] leading-tight font-semibold tracking-[-0.005em] text-brand-deep">{title}</h2>}
              {description && <p className="mt-0.5 text-[13px] text-ink-faint">{description}</p>}
            </div>
          </div>
          {actions && <div className="flex shrink-0 items-center gap-1">{actions}</div>}
        </div>
      )}
      <div className={flush ? "" : "p-4 sm:p-5"}>{children}</div>
    </section>
  );
}

/** Lista dentro de um painel: linhas separadas por filete, sem cartão por item. */
export function RowList({ children }: { children: ReactNode }) {
  return <ul className="divide-y divide-line">{children}</ul>;
}
