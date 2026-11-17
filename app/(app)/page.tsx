import Link from "next/link";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth/guard";
import { todayInSaoPaulo } from "@/lib/dates";
import { listOpenContacts } from "@/lib/data/contacts";
import { listUpcomingAgenda } from "@/lib/data/agenda";
import { AgendaList } from "@/components/agenda-list";
import { sortPending } from "@/lib/contacts/pending";
import { billLabel, formatDate } from "@/lib/labels";
import { completeContactAction } from "./registros/actions";

export default async function HomePage({ searchParams }: { searchParams: Promise<{ erro?: string; senha?: string }> }) {
  const user = await requireUser();
  const { erro, senha } = await searchParams;
  const db = getDb();
  const today = todayInSaoPaulo();
  const open = await listOpenContacts(db, user);
  const pending = sortPending(open, today);
  const myAgenda = await listUpcomingAgenda(db, user, today, { ownerId: user.id });
  const byId = new Map(open.map((c) => [c.id, c]));

  return (
    <div className="flex flex-col gap-6">
      {senha === "trocada" && (
        <p role="status" className="rounded-lg bg-green-100 p-3 text-sm text-green-900">
          Senha trocada.
        </p>
      )}
      {erro === "acesso" && (
        <p role="alert" className="rounded-lg bg-amber-100 p-3 text-sm text-amber-900">
          Essa área é só para administradores.
        </p>
      )}

      <Link
        href="/registros/novo"
        className="flex h-14 items-center justify-center rounded-lg bg-brand text-base font-semibold text-white"
      >
        Registrar contato
      </Link>

      <section className="flex flex-col gap-2">
        <h1 className="text-lg font-bold">Minhas pendências</h1>
        {pending.length === 0 ? (
          <p className="rounded-lg bg-white p-4 text-sm text-slate-600">Nenhuma pendência aberta.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {pending.map((p) => {
              const c = byId.get(p.id)!;
              return (
                <li key={p.id} className="flex items-center gap-3 rounded-lg bg-white p-4 shadow-sm">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{p.nextAction}</p>
                    <p className={`text-xs ${p.overdue ? "font-semibold text-red-700" : "text-slate-500"}`}>
                      {p.dueDate ? `${p.overdue ? "Venceu em" : "Até"} ${formatDate(p.dueDate)}` : "Sem prazo"}
                    </p>
                    <p className="mt-1 text-xs text-slate-600">
                      {c.bills.map((b, i) => (
                        <span key={b.id}>
                          {i > 0 && ", "}
                          <Link href={`/projetos/${b.id}`} className="underline">
                            {billLabel(b)}
                          </Link>
                        </span>
                      ))}
                      {c.parties.length > 0 && ` · ${c.parties.map((x) => x.name).join("; ")}`}
                    </p>
                  </div>
                  <form action={completeContactAction}>
                    <input type="hidden" name="contactId" value={p.id} />
                    <button type="submit" className="h-11 rounded-lg border border-slate-300 px-3 text-sm font-medium">
                      Concluir
                    </button>
                  </form>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between">
          <h2 className="text-lg font-bold">Meus projetos em pauta</h2>
          <Link href="/pauta" className="text-sm text-brand underline">
            Ver todos
          </Link>
        </div>
        <AgendaList items={myAgenda} empty="Nenhum projeto seu em pauta nos próximos 14 dias." />
      </section>
    </div>
  );
}
