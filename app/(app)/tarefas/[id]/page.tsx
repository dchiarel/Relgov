import { notFound } from "next/navigation";
import { IconTrash } from "@tabler/icons-react";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth/guard";
import { todayInSaoPaulo } from "@/lib/dates";
import { getTask } from "@/lib/data/tasks";
import { activeColleagues } from "@/lib/data/comments";
import { pickerData } from "@/lib/data/pickers";
import { formatDateTime } from "@/lib/labels";
import { TASK_STATUS_LABEL } from "@/lib/tasks/validate";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/feedback";
import { PageHeader, Panel } from "@/components/ui/layout";
import { TaskForm } from "../task-form";
import { deleteTaskAction } from "../actions";

export const metadata = { title: "Tarefa" };

export default async function TarefaPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const db = getDb();
  const today = todayInSaoPaulo();
  const task = await getTask(db, user, id, today);
  if (!task) notFound();
  const [colleagues, picker] = await Promise.all([activeColleagues(db), pickerData(db, user, task.bill ? [task.bill.id] : [])]);
  const people = colleagues.map((c) => ({ id: c.id, label: c.id === user.id ? `${c.name} (você)` : c.name }));
  // Quem saiu da equipe continua aparecendo enquanto for o responsável.
  if (task.assignee && !people.some((p) => p.id === task.assignee!.id)) people.push({ id: task.assignee.id, label: `${task.assignee.name} (fora da equipe)` });
  const canDelete = user.role === "admin" || task.createdById === user.id;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        back={{ href: "/tarefas?quem=todas", label: "Tarefas" }}
        kicker={
          <>
            <Badge tone={task.status === "done" ? "ok" : task.status === "doing" ? "brand" : "neutral"}>{TASK_STATUS_LABEL[task.status]}</Badge>
            {task.overdue && <Badge tone="danger">Atrasada</Badge>}
          </>
        }
        title={task.title}
      >
        {task.doneAt && <p className="text-[13px]">Concluída em {formatDateTime(task.doneAt)}.</p>}
      </PageHeader>
      <Panel>
        <TaskForm
          task={{ id: task.id, title: task.title, details: task.details, assigneeId: task.assignee?.id ?? "", billId: task.bill?.id ?? "", dueDate: task.dueDate ?? "" }}
          people={people}
          bills={picker.bills.map((b) => ({ id: b.id, label: b.label }))}
          today={today}
          back="/tarefas?quem=todas"
        />
      </Panel>
      {canDelete && (
        <form action={deleteTaskAction} className="border-t border-line pt-4">
          <input type="hidden" name="id" value={task.id} />
          <Button type="submit" variant="danger" size="sm" icon={<IconTrash stroke={1.75} />}>
            Apagar tarefa
          </Button>
        </form>
      )}
    </div>
  );
}
