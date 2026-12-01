import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth/guard";
import { todayInSaoPaulo } from "@/lib/dates";
import { isUuid } from "@/lib/ids";
import { activeColleagues } from "@/lib/data/comments";
import { pickerData } from "@/lib/data/pickers";
import { PageHeader, Panel } from "@/components/ui/layout";
import { TaskForm } from "../task-form";

export const metadata = { title: "Nova tarefa" };

export default async function NovaTarefaPage({ searchParams }: { searchParams: Promise<{ projeto?: string }> }) {
  const user = await requireUser();
  const { projeto } = await searchParams;
  const db = getDb();
  const billId = projeto && isUuid(projeto) ? projeto : "";
  const [colleagues, picker] = await Promise.all([activeColleagues(db), pickerData(db, user, billId ? [billId] : [])]);
  const back = billId ? `/projetos/${billId}#tarefas` : "/tarefas?quem=todas";
  return (
    <div className="flex flex-col gap-6">
      <PageHeader back={billId ? { href: `/projetos/${billId}`, label: "Projeto" } : { href: "/tarefas", label: "Tarefas" }} title="Nova tarefa">
        Quem recebe a tarefa é avisado no sino.
      </PageHeader>
      <Panel>
        <TaskForm
          task={{ id: "", title: "", details: "", assigneeId: user.id, billId, dueDate: "" }}
          people={colleagues.map((c) => ({ id: c.id, label: c.id === user.id ? `${c.name} (você)` : c.name }))}
          bills={picker.bills.map((b) => ({ id: b.id, label: b.label }))}
          today={todayInSaoPaulo()}
          back={back}
          isNew
        />
      </Panel>
    </div>
  );
}
