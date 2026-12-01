import Link from "next/link";
import { IconCalendarDue, IconCircleCheck, IconCircleDashed, IconProgress } from "@tabler/icons-react";
import type { TaskView } from "@/lib/data/tasks";
import { TASK_STATUS_LABEL } from "@/lib/tasks/validate";

const STATUS_ICON = { todo: IconCircleDashed, doing: IconProgress, done: IconCircleCheck } as const;
const STATUS_TONE = { todo: "text-ink-faint", doing: "text-brand", done: "text-ok" } as const;

export const dueLabel = (iso: string) => iso.split("-").reverse().slice(0, 2).join("/");

/** Uma tarefa numa lista (projeto, Início): situação, título, responsável e prazo. */
export function TaskRow({ task, showBill = true, showAssignee = true }: { task: TaskView; showBill?: boolean; showAssignee?: boolean }) {
  const Icon = STATUS_ICON[task.status];
  return (
    <li>
      <Link href={`/tarefas?tarefa=${task.id}`} className="flex min-h-14 items-start gap-3 px-4 py-3 transition-colors hover:bg-sunken sm:px-5">
        <Icon className={`mt-0.5 size-5 shrink-0 ${STATUS_TONE[task.status]}`} stroke={1.75} aria-label={TASK_STATUS_LABEL[task.status]} />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className={`text-[15px] font-medium ${task.status === "done" ? "text-ink-faint line-through" : "text-ink"}`}>{task.title}</span>
          <span className="flex flex-wrap gap-x-3 gap-y-0.5 text-[13px] text-ink-faint">
            {showBill && task.bill && <span className="tabular">{task.bill.label}</span>}
            {showAssignee && <span>{task.assignee ? task.assignee.name + (task.assignee.active ? "" : " (fora da equipe)") : "Sem responsável"}</span>}
            {task.dueDate && (
              <span className={`inline-flex items-center gap-1 tabular ${task.overdue ? "font-medium text-danger" : ""}`}>
                <IconCalendarDue className="size-3.5" stroke={1.75} aria-hidden />
                {task.overdue ? `Atrasada · ${dueLabel(task.dueDate)}` : dueLabel(task.dueDate)}
              </span>
            )}
          </span>
        </span>
      </Link>
    </li>
  );
}
