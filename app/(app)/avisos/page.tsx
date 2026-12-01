import { IconAt, IconBell, IconBellRinging, IconChecklist, IconChecks } from "@tabler/icons-react";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth/guard";
import { listNotifications, type NotificationKind } from "@/lib/data/notifications";
import { formatDateTime } from "@/lib/labels";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/feedback";
import { PageHeader, Panel } from "@/components/ui/layout";
import { markAllReadAction, openNotificationAction } from "./actions";

export const metadata = { title: "Avisos" };

const ICON: Record<NotificationKind, typeof IconAt> = { mention: IconAt, task_assigned: IconChecklist, reminder: IconBellRinging };

export default async function AvisosPage() {
  const user = await requireUser();
  const items = await listNotifications(getDb(), user);
  const unread = items.filter((n) => !n.read).length;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Avisos" actions={
        unread > 0 && (
          <form action={markAllReadAction}>
            <Button type="submit" variant="ghost" size="sm" icon={<IconChecks stroke={1.75} />}>
              Marcar todos como lidos
            </Button>
          </form>
        )
      }>
        <p>Menções na conversa, tarefas que passaram para você e seus lembretes. Ficam aqui por 60 dias.</p>
      </PageHeader>

      <Panel flush>
        {items.length ? (
          <ul className="divide-y divide-line">
            {items.map((n) => {
              const Icon = ICON[n.kind];
              return (
                <li key={n.id}>
                  <form action={openNotificationAction}>
                    <input type="hidden" name="id" value={n.id} />
                    <input type="hidden" name="href" value={n.href} />
                    <button type="submit" className={`flex min-h-16 w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-sunken sm:px-5 ${n.read ? "" : "bg-brand-soft/50"}`}>
                      <span className={`mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-control ${n.kind === "reminder" ? "bg-gold-soft text-gold-ink" : "bg-brand-soft text-brand"}`}>
                        <Icon className="size-[18px]" stroke={1.75} aria-hidden />
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className={`text-[15px] ${n.read ? "text-ink-soft" : "font-semibold text-ink"}`}>{n.text}</span>
                        <span className="text-[13px] text-ink-faint">{formatDateTime(n.createdAt)}</span>
                      </span>
                      {!n.read && <span className="mt-2 size-2.5 shrink-0 rounded-full bg-brand" aria-label="Não lido" />}
                    </button>
                  </form>
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState icon={<IconBell stroke={1.75} />} title="Nenhum aviso">
            Quando alguém mencionar você com @, passar uma tarefa ou um lembrete seu vencer, o aviso aparece aqui e no sino.
          </EmptyState>
        )}
      </Panel>
    </div>
  );
}
