import Link from "next/link";
import type { ReactNode } from "react";
import { IconArrowRight, IconPencil } from "@tabler/icons-react";
import type { ContactView } from "@/lib/data/contacts";
import { STATUS_LABEL } from "@/lib/contacts/validate";
import { billLabel, formatDate, formatDateTime } from "@/lib/labels";
import { Badge } from "@/components/ui/feedback";
import { MentionText } from "@/components/mention-text";
import { RequestResultBadge, RequestResultButtons } from "@/components/request-result";
import { REQUEST_KIND_LABEL } from "@/lib/requests/kinds";

/** Histórico de contatos: linhas dentro de um painel, data à esquerda do autor. */
export function ContactList({ contacts, userId, empty, showBills = true }: { contacts: ContactView[]; userId: string; empty: ReactNode; showBills?: boolean }) {
  if (contacts.length === 0) return <>{empty}</>;
  return (
    <ul className="divide-y divide-line">
      {contacts.map((c) => (
        <li key={c.id} className="px-4 py-4 sm:px-5">
          <div className="flex items-start justify-between gap-3">
            <p className="text-[13px] text-ink-faint">
              <time dateTime={c.contactDate} className="font-semibold text-ink-soft">
                {formatDate(c.contactDate)}
              </time>
              , registrado por {c.authorName}
            </p>
            <div className="flex shrink-0 items-center gap-1.5">
              {c.status !== "done" && <Badge tone={c.status === "open" ? "gold" : "neutral"}>{STATUS_LABEL[c.status]}</Badge>}
              {c.authorId === userId && (
                <Link href={`/registros/${c.id}/editar`} aria-label="Editar registro" title="Editar" className="-my-2.5 -mr-2 flex size-11 items-center justify-center rounded-control text-ink-faint hover:bg-sunken hover:text-brand">
                  <IconPencil className="size-[17px]" stroke={1.75} />
                </Link>
              )}
            </div>
          </div>

          <p className="mt-1.5 text-[15px] leading-snug text-ink">
            {c.parties.map((p, i) => (
              <span key={i}>
                {i > 0 && <span className="text-ink-faint"> e </span>}
                {p.legislatorId || p.stakeholderId ? (
                  <Link
                    href={p.legislatorId ? `/parlamentares/${p.legislatorId}` : `/stakeholders/${p.stakeholderId}`}
                    className="font-semibold text-ink hover:text-brand hover:underline"
                  >
                    {p.name}
                  </Link>
                ) : (
                  <span className="font-semibold">{p.name}</span>
                )}
                {p.role && <span className="text-ink-soft"> ({p.role})</span>}
                {p.viaAide && <span className="text-ink-soft">, via assessor{p.aideName ? `: ${p.aideName}` : ""}</span>}
              </span>
            ))}
          </p>

          {showBills && c.bills.length > 0 && (
            <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[13px]">
              {c.bills.map((b) => (
                <Link key={b.id} href={`/projetos/${b.id}`} className="font-medium text-brand hover:underline">
                  {billLabel(b)}
                </Link>
              ))}
            </p>
          )}

          <p className="mt-2 max-w-[68ch] text-[15px] leading-relaxed whitespace-pre-wrap text-ink-soft">
            <MentionText
              text={c.content}
              people={c.parties
                .filter((p) => p.legislatorId || p.stakeholderId)
                .map((p) => ({ name: p.name, href: p.legislatorId ? `/parlamentares/${p.legislatorId}` : `/stakeholders/${p.stakeholderId}` }))}
            />
          </p>

          {c.requestKind && (
            <div className="mt-3 rounded-control border border-line px-3 py-2.5 text-[13px]">
              <p className="font-semibold text-ink">Pedido: {REQUEST_KIND_LABEL[c.requestKind]}</p>
              <ul className="mt-1.5 flex flex-col gap-2">
                {c.parties.map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
                    <span className="text-ink-soft">{p.name}</span>
                    {p.result && <RequestResultBadge result={p.result} />}
                    {p.result && c.authorId === userId && <RequestResultButtons partyId={p.id} result={p.result} compact />}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {(c.result || c.nextAction) && (
            <dl className="mt-3 grid gap-1.5 rounded-control bg-sunken px-3 py-2.5 text-[13px]">
              {c.result && (
                <div className="flex gap-2">
                  <dt className="w-24 shrink-0 text-ink-faint">Resultado</dt>
                  <dd className="text-ink">{c.result}</dd>
                </div>
              )}
              {c.nextAction && (
                <div className="flex gap-2">
                  <dt className="w-24 shrink-0 text-ink-faint">Próxima ação</dt>
                  <dd className="flex flex-wrap items-center gap-x-1.5 text-ink">
                    <IconArrowRight className="size-3.5 text-gold-ink" stroke={2} />
                    {c.nextAction}
                    {c.dueDate && <span className="text-ink-faint">até {formatDate(c.dueDate)}</span>}
                  </dd>
                </div>
              )}
            </dl>
          )}

          {c.edited && <p className="mt-2 text-xs text-ink-faint">Editado por {c.updatedByName ?? "alguém da equipe"} em {formatDateTime(c.updatedAt)}</p>}
        </li>
      ))}
    </ul>
  );
}
