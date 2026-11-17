import Link from "next/link";
import type { ContactView } from "@/lib/data/contacts";
import { STATUS_LABEL } from "@/lib/contacts/validate";
import { billLabel, formatDate, formatDateTime } from "@/lib/labels";

export function ContactList({ contacts, userId, empty }: { contacts: ContactView[]; userId: string; empty: string }) {
  if (contacts.length === 0) return <p className="rounded-lg bg-white p-4 text-sm text-slate-600">{empty}</p>;
  return (
    <ul className="flex flex-col gap-2">
      {contacts.map((c) => (
        <li key={c.id} className="flex flex-col gap-2 rounded-lg bg-white p-4 shadow-sm">
          <div className="flex items-baseline justify-between gap-2 text-xs text-slate-500">
            <span>
              {formatDate(c.contactDate)} · {c.authorName}
            </span>
            {c.status !== "done" && <span className="rounded bg-slate-200 px-2 py-0.5">{STATUS_LABEL[c.status]}</span>}
          </div>
          <p className="text-sm font-medium">
            {c.parties.map((p, i) => (
              <span key={i}>
                {i > 0 && "; "}
                {p.legislatorId ? (
                  <Link href={`/parlamentares/${p.legislatorId}`} className="underline">
                    {p.name}
                  </Link>
                ) : (
                  p.name
                )}
                {p.role && ` (${p.role})`}
                {p.viaAide && <span className="font-normal text-slate-600"> — via assessor{p.aideName ? `: ${p.aideName}` : ""}</span>}
              </span>
            ))}
          </p>
          <p className="text-xs text-slate-600">
            {c.bills.map((b, i) => (
              <span key={b.id}>
                {i > 0 && ", "}
                <Link href={`/projetos/${b.id}`} className="underline">
                  {billLabel(b)}
                </Link>
              </span>
            ))}
          </p>
          <p className="whitespace-pre-wrap text-sm text-slate-800">{c.content}</p>
          {c.result && <p className="text-sm text-slate-700">Resultado: {c.result}</p>}
          {c.nextAction && (
            <p className="text-sm text-slate-700">
              Próxima ação: {c.nextAction}
              {c.dueDate && ` (até ${formatDate(c.dueDate)})`}
            </p>
          )}
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>{c.edited ? `Editado por ${c.updatedByName ?? "—"} em ${formatDateTime(c.updatedAt)}` : ""}</span>
            {c.authorId === userId && (
              <Link href={`/registros/${c.id}/editar`} className="flex min-h-11 items-center text-brand underline">
                Editar
              </Link>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
