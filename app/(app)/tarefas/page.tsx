import { redirect } from "next/navigation";
import { IconFilter, IconPlus } from "@tabler/icons-react";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth/guard";
import { todayInSaoPaulo } from "@/lib/dates";
import { isUuid } from "@/lib/ids";
import { listBoard } from "@/lib/data/tasks";
import { activeColleagues } from "@/lib/data/comments";
import { pickerData } from "@/lib/data/pickers";
import { ButtonLink } from "@/components/ui/button";
import { inputClass } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/layout";
import { TaskBoard } from "./board";

export const metadata = { title: "Tarefas" };

export default async function TarefasPage({ searchParams }: { searchParams: Promise<{ tarefa?: string; quem?: string; projeto?: string }> }) {
  const user = await requireUser();
  const { tarefa, quem = "minhas", projeto } = await searchParams;
  if (tarefa && isUuid(tarefa)) redirect(`/tarefas/${tarefa}`);
  const db = getDb();
  const today = todayInSaoPaulo();
  const who = quem === "todas" ? "all" : quem === "minhas" ? "mine" : quem;
  const billId = projeto && isUuid(projeto) ? projeto : undefined;
  const [board, colleagues, picker] = await Promise.all([listBoard(db, user, { who, billId }, today), activeColleagues(db), pickerData(db, user, billId ? [billId] : [])]);

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Tarefas"
        actions={
          <ButtonLink href={`/tarefas/nova${billId ? `?projeto=${billId}` : ""}`} icon={<IconPlus stroke={2} />}>
            Nova tarefa
          </ButtonLink>
        }
      >
        <p>A fazer, fazendo e feito. Arraste os cartões no computador; no celular, use “Mover para…”.</p>
      </PageHeader>

      <form method="get" className="flex flex-wrap items-end gap-2">
        <label className="flex min-w-40 flex-1 flex-col gap-1 text-[13px] font-medium text-ink-soft sm:flex-none">
          De quem
          <select name="quem" defaultValue={quem} className={inputClass}>
            <option value="minhas">Minhas</option>
            <option value="todas">Todas</option>
            {colleagues
              .filter((c) => c.id !== user.id)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
          </select>
        </label>
        <label className="flex min-w-40 flex-1 flex-col gap-1 text-[13px] font-medium text-ink-soft sm:max-w-80">
          Projeto
          <select name="projeto" defaultValue={billId ?? ""} className={inputClass}>
            <option value="">Todos</option>
            {picker.bills.map((b) => (
              <option key={b.id} value={b.id}>
                {b.label}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className="flex h-11 items-center gap-1.5 rounded-control border border-line-strong bg-surface px-4 text-[15px] font-medium text-ink hover:bg-sunken">
          <IconFilter className="size-[18px]" stroke={1.75} aria-hidden />
          Filtrar
        </button>
      </form>

      <TaskBoard initial={board} />
    </div>
  );
}
