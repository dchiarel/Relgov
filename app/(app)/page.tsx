import Link from "next/link";
import { IconBell, IconCalendarEvent, IconCheck, IconCheckbox, IconChecklist, IconListCheck, IconPencilPlus } from "@tabler/icons-react";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth/guard";
import { todayInSaoPaulo } from "@/lib/dates";
import { listOpenContacts } from "@/lib/data/contacts";
import { listUpcomingAgenda } from "@/lib/data/agenda";
import { sortPending } from "@/lib/contacts/pending";
import { billLabel, formatDate } from "@/lib/labels";
import { AgendaList } from "@/components/agenda-list";
import { UnrecordedVotes } from "@/components/unrecorded-votes";
import { listUnrecordedVotes } from "@/lib/data/votes";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState, Notice } from "@/components/ui/feedback";
import { Panel, RowList } from "@/components/ui/layout";
import { completeContactAction } from "./registros/actions";
import { listMyOpenTasks } from "@/lib/data/tasks";
import { listMyReminders } from "@/lib/data/reminders";
import { TaskRow } from "@/components/task-row";

const greeting = () => {
  const h = Number(new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "numeric", hour12: false }).format(new Date()));
  return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
};
const longDate = () =>
  new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "long", day: "numeric", month: "long" }).format(new Date());

export default async function HomePage({ searchParams }: { searchParams: Promise<{ erro?: string; senha?: string }> }) {
  const user = await requireUser();
  const { erro, senha } = await searchParams;
  const db = getDb();
  const today = todayInSaoPaulo();
  const open = await listOpenContacts(db, user);
  const pending = sortPending(open, today);
  const myAgenda = await listUpcomingAgenda(db, user, today, { ownerId: user.id });
  const unrecorded = await listUnrecordedVotes(db, user, today, { ownerId: user.id });
  const byId = new Map(open.map((c) => [c.id, c]));
  const [myTasks, myReminders] = await Promise.all([listMyOpenTasks(db, user, today, 8), listMyReminders(db, user, today, new Date())]);
  const firstName = user.name.split(" ")[0];

  return (
    <div className="flex flex-col gap-6">
      {senha === "trocada" && <Notice tone="ok">Senha trocada.</Notice>}
      {erro === "acesso" && <Notice tone="warn">Essa área é só para administradores.</Notice>}

      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm text-ink-faint first-letter:uppercase">{longDate()}</p>
          <h1 className="mt-1 text-[1.375rem] font-semibold tracking-[-0.01em] sm:text-2xl">
            {greeting()}, {firstName}
          </h1>
        </div>
        <ButtonLink href="/registros/novo" size="lg" icon={<IconPencilPlus stroke={2} />} className="w-full sm:w-auto lg:hidden">
          Registrar contato
        </ButtonLink>
      </div>

      <Panel
        title="Meus projetos em pauta"
        icon={<IconCalendarEvent stroke={1.75} />}
        description="Próximos 14 dias"
        flush
        actions={
          <Link href="/pauta" className="flex h-9 items-center rounded-control px-2 text-sm font-medium text-brand hover:bg-brand-soft">
            Ver todos
          </Link>
        }
      >
        <AgendaList
          items={myAgenda}
          empty={
            <EmptyState icon={<IconCalendarEvent stroke={1.75} />} title="Nenhum projeto seu em pauta">
              Quando um projeto de que você é responsável entrar em pauta, ele aparece aqui e você recebe um e-mail.
            </EmptyState>
          }
        />
      </Panel>

      <Panel
        title="Minhas tarefas"
        icon={<IconListCheck stroke={1.75} />}
        description={myTasks.length ? "Atrasadas primeiro, depois por prazo" : undefined}
        flush
        actions={
          <Link href="/tarefas" className="flex h-9 items-center rounded-control px-2 text-sm font-medium text-brand hover:bg-brand-soft">
            Ver quadro
          </Link>
        }
      >
        {myTasks.length ? (
          <ul className="divide-y divide-line">
            {myTasks.map((t) => (
              <TaskRow key={t.id} task={t} showAssignee={false} />
            ))}
          </ul>
        ) : (
          <EmptyState icon={<IconListCheck stroke={1.75} />} title="Nenhuma tarefa com você">
            Quando alguém da equipe passar uma tarefa para você, ela aparece aqui e no sino.
          </EmptyState>
        )}
      </Panel>

      {myReminders.length > 0 && (
        <Panel title="Meus lembretes" icon={<IconBell stroke={1.75} />} description="Próximos 7 dias" flush>
          <ul className="divide-y divide-line">
            {myReminders.map((r) => (
              <li key={r.id}>
                <Link href={`/projetos/${r.billId}#lembretes`} className="flex min-h-14 items-start gap-3 px-4 py-3 transition-colors hover:bg-sunken sm:px-5">
                  <IconBell className={`mt-0.5 size-5 shrink-0 ${r.due ? "text-gold-ink" : "text-ink-faint"}`} stroke={1.75} aria-hidden />
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span className="text-[15px] font-medium text-ink">{r.text}</span>
                    <span className="text-[13px] text-ink-faint tabular">
                      {r.billLabel} · {formatDate(r.eventDate)}
                      {r.eventTime ? ` às ${r.eventTime.replace(":", "h")}` : ""}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {unrecorded.length > 0 && (
        <Panel title="Votos não registrados" icon={<IconCheckbox stroke={1.75} />} description="Projetos que estiveram em pauta. Registre a votação ou diga que ela não houve." flush>
          <UnrecordedVotes items={unrecorded} />
        </Panel>
      )}

      <Panel title="Minhas pendências" icon={<IconChecklist stroke={1.75} />} description={pending.length ? `${pending.length} em aberto` : undefined} flush>
        {pending.length === 0 ? (
          <EmptyState icon={<IconChecklist stroke={1.75} />} title="Nenhuma pendência aberta">
            Ao registrar um contato, preencha “Próxima ação” em Mais detalhes para acompanhar o que falta fazer.
          </EmptyState>
        ) : (
          <RowList>
            {pending.map((p) => {
              const c = byId.get(p.id)!;
              return (
                <li key={p.id} className="flex items-start gap-3 px-4 py-3.5 sm:px-5">
                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] font-medium text-ink">{p.nextAction}</p>
                    <p className={`mt-0.5 text-[13px] ${p.overdue ? "font-semibold text-danger" : "text-ink-faint"}`}>
                      {p.dueDate ? (
                        <>
                          {p.overdue ? "Venceu em " : "Até "}
                          <time dateTime={p.dueDate}>{formatDate(p.dueDate)}</time>
                        </>
                      ) : (
                        "Sem prazo"
                      )}
                    </p>
                    <p className="mt-1.5 text-[13px] text-ink-soft">
                      {c.bills.map((b, i) => (
                        <span key={b.id}>
                          {i > 0 && ", "}
                          <Link href={`/projetos/${b.id}`} className="font-medium text-brand hover:underline">
                            {billLabel(b)}
                          </Link>
                        </span>
                      ))}
                      {c.parties.length > 0 && <span className="text-ink-faint">, com {c.parties.map((x) => x.name).join(" e ")}</span>}
                    </p>
                  </div>
                  <form action={completeContactAction}>
                    <input type="hidden" name="contactId" value={p.id} />
                    <button
                      type="submit"
                      className="flex h-9 items-center gap-1.5 rounded-control border border-line-strong bg-surface px-3 text-[13px] font-medium text-ink-soft transition-colors hover:border-ok/40 hover:bg-ok-soft hover:text-ok"
                    >
                      <IconCheck className="size-4" stroke={2} />
                      Concluir
                    </button>
                  </form>
                </li>
              );
            })}
          </RowList>
        )}
      </Panel>
    </div>
  );
}
