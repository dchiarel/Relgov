"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition } from "react";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { IconCalendarDue, IconGripVertical } from "@tabler/icons-react";
import type { TaskStatus, TaskView } from "@/lib/data/tasks";
import { TASK_STATUSES, TASK_STATUS_LABEL } from "@/lib/tasks/validate";
import { moveTaskAction } from "./actions";

type Board = Record<TaskStatus, TaskView[]>;

const dm = (iso: string) => iso.split("-").reverse().slice(0, 2).join("/");
const EMPTY_TEXT: Record<TaskStatus, string> = {
  todo: "Nada a fazer por aqui.",
  doing: "Nada em andamento.",
  done: "Nada concluído nos últimos 30 dias.",
};

function CardBody({ t }: { t: TaskView }) {
  return (
    <>
      <Link href={`/tarefas/${t.id}`} className="text-[15px] leading-snug font-medium text-ink after:absolute after:inset-0 hover:text-brand">
        {t.title}
      </Link>
      <span className="flex flex-wrap gap-x-3 gap-y-0.5 text-[13px] text-ink-faint">
        {t.bill && <span className="tabular">{t.bill.label}</span>}
        <span>{t.assignee ? t.assignee.name : "Sem responsável"}</span>
        {t.dueDate && (
          <span className={`inline-flex items-center gap-1 tabular ${t.overdue ? "font-medium text-danger" : ""}`}>
            <IconCalendarDue className="size-3.5" stroke={1.75} aria-hidden />
            {t.overdue ? `Atrasada · ${dm(t.dueDate)}` : dm(t.dueDate)}
          </span>
        )}
      </span>
    </>
  );
}

/** Celular: cartão com "Mover para…". */
function MobileCard({ t, onMove }: { t: TaskView; onMove: (id: string, s: TaskStatus) => void }) {
  return (
    <li className="relative flex flex-col gap-2 rounded-control border border-line bg-surface px-3.5 py-3 shadow-panel">
      <CardBody t={t} />
      <label className="relative z-10 flex items-center gap-2 self-start text-[13px] text-ink-soft">
        <span className="sr-only">Mover “{t.title}” para</span>
        <select
          value=""
          onChange={(e) => e.target.value && onMove(t.id, e.target.value as TaskStatus)}
          className="h-9 rounded-control border border-line-strong bg-surface px-2 text-[13px] text-ink"
        >
          <option value="">Mover para…</option>
          {TASK_STATUSES.filter((s) => s !== t.status).map((s) => (
            <option key={s} value={s}>
              {TASK_STATUS_LABEL[s]}
            </option>
          ))}
        </select>
      </label>
    </li>
  );
}

/** Computador: cartão arrastável (mouse ou teclado: Espaço pega, setas movem, Espaço solta). */
function SortableCard({ t }: { t: TaskView }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: t.id });
  const style = { transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined, transition };
  return (
    <li ref={setNodeRef} style={style} className={`relative flex gap-2 rounded-control border border-line bg-surface py-3 pr-3 pl-1.5 shadow-panel ${isDragging ? "opacity-40" : ""}`}>
      <button
        type="button"
        {...attributes}
        {...listeners}
        aria-label={`Arrastar “${t.title}”`}
        className="relative z-10 flex w-6 shrink-0 cursor-grab touch-none items-start justify-center rounded text-ink-faint hover:text-ink active:cursor-grabbing"
      >
        <IconGripVertical className="mt-0.5 size-4" stroke={1.75} />
      </button>
      <div className="flex min-w-0 flex-col gap-1.5">
        <CardBody t={t} />
      </div>
    </li>
  );
}

function Column({ status, items }: { status: TaskStatus; items: TaskView[] }) {
  const { setNodeRef, isOver } = useDroppable({ id: status });
  return (
    <section aria-label={TASK_STATUS_LABEL[status]} className={`flex min-w-0 flex-col gap-3 rounded-panel border border-line p-3 transition-colors ${isOver ? "bg-brand-soft/60" : "bg-sunken/60"}`}>
      <h2 className="flex items-center justify-between px-1 text-sm font-semibold text-brand-deep">
        {TASK_STATUS_LABEL[status]}
        <span className="rounded-md bg-surface px-2 py-0.5 text-xs font-medium text-ink-soft tabular">{items.length}</span>
      </h2>
      <SortableContext items={items.map((t) => t.id)} strategy={verticalListSortingStrategy}>
        <ul ref={setNodeRef} className="flex min-h-24 flex-col gap-2">
          {items.map((t) => (
            <SortableCard key={t.id} t={t} />
          ))}
          {items.length === 0 && <li className="px-1 py-2 text-[13px] text-ink-faint">{EMPTY_TEXT[status]}</li>}
        </ul>
      </SortableContext>
    </section>
  );
}

const findStatus = (b: Board, id: string): TaskStatus | null => {
  if ((TASK_STATUSES as string[]).includes(id)) return id as TaskStatus;
  return TASK_STATUSES.find((s) => b[s].some((t) => t.id === id)) ?? null;
};

export function TaskBoard({ initial }: { initial: Board }) {
  const router = useRouter();
  const [board, setBoard] = useState(initial);
  const [tab, setTab] = useState<TaskStatus>("todo");
  const [dragId, setDragId] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const [, startTransition] = useTransition();
  // Id estável entre servidor e navegador (sem ele, o dnd-kit gera ids diferentes e a hidratação reclama).
  const dndId = useId();
  // Dados novos do servidor (depois de mover ou filtrar) substituem o estado local.
  const [seen, setSeen] = useState(initial);
  if (seen !== initial) {
    setSeen(initial);
    setBoard(initial);
  }

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));

  const persist = (id: string, status: TaskStatus, beforeId: string | null) =>
    startTransition(async () => {
      const ok = await moveTaskAction(id, status, beforeId);
      setError(!ok);
      router.refresh();
    });

  const moveTo = (id: string, status: TaskStatus) => {
    setBoard((b) => {
      const from = findStatus(b, id);
      if (!from) return b;
      const card = b[from].find((t) => t.id === id)!;
      return { ...b, [from]: b[from].filter((t) => t.id !== id), [status]: [...b[status].filter((t) => t.id !== id), { ...card, status }] };
    });
    persist(id, status, null);
  };

  // Quadro antes de arrastar: volta a ele se o arraste for cancelado (Esc) ou solto fora das colunas.
  const beforeDrag = useRef<Board | null>(null);
  const restore = () => {
    if (beforeDrag.current) setBoard(beforeDrag.current);
    beforeDrag.current = null;
  };
  const onDragStart = (e: DragStartEvent) => {
    beforeDrag.current = board;
    setDragId(String(e.active.id));
  };
  const onDragCancel = () => {
    setDragId(null);
    restore();
  };
  const onDragOver = ({ active, over }: DragOverEvent) => {
    if (!over) return;
    const id = String(active.id);
    setBoard((b) => {
      const from = findStatus(b, id);
      const to = findStatus(b, String(over.id));
      if (!from || !to || from === to) return b;
      const card = b[from].find((t) => t.id === id)!;
      const overIdx = b[to].findIndex((t) => t.id === over.id);
      const dest = [...b[to]];
      dest.splice(overIdx < 0 ? dest.length : overIdx, 0, { ...card, status: to });
      return { ...b, [from]: b[from].filter((t) => t.id !== id), [to]: dest };
    });
  };
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    setDragId(null);
    const to = over ? findStatus(board, String(over.id)) : null;
    if (!over || !to) return restore();
    beforeDrag.current = null;
    const id = String(active.id);
    const col = [...board[to]];
    const from = col.findIndex((t) => t.id === id);
    const overIdx = col.findIndex((t) => t.id === over.id);
    if (from >= 0 && overIdx >= 0 && from !== overIdx) {
      const [card] = col.splice(from, 1);
      col.splice(overIdx, 0, card);
    }
    setBoard((b) => ({ ...b, [to]: col }));
    const at = col.findIndex((t) => t.id === id);
    persist(id, to, col[at + 1]?.id ?? null);
  };

  const dragging = dragId ? TASK_STATUSES.flatMap((s) => board[s]).find((t) => t.id === dragId) : null;

  return (
    <div className="flex flex-col gap-4">
      {error && (
        <p role="alert" className="text-sm font-medium text-danger">
          Não deu para mover a tarefa. A página foi atualizada; tente de novo.
        </p>
      )}

      {/* Celular: abas */}
      <div className="lg:hidden">
        <div role="tablist" aria-label="Colunas" className="grid grid-cols-3 gap-1 rounded-control bg-sunken p-1">
          {TASK_STATUSES.map((s) => (
            <button
              key={s}
              role="tab"
              type="button"
              aria-selected={tab === s}
              onClick={() => setTab(s)}
              className={`flex h-10 items-center justify-center gap-1.5 rounded-[calc(var(--radius-control)-2px)] text-sm font-medium transition-colors ${tab === s ? "bg-surface text-brand-deep shadow-panel" : "text-ink-soft"}`}
            >
              {TASK_STATUS_LABEL[s]}
              <span className="text-xs text-ink-faint tabular">{board[s].length}</span>
            </button>
          ))}
        </div>
        <ul role="tabpanel" aria-label={TASK_STATUS_LABEL[tab]} className="mt-3 flex flex-col gap-2">
          {board[tab].map((t) => (
            <MobileCard key={t.id} t={t} onMove={moveTo} />
          ))}
          {board[tab].length === 0 && <li className="py-4 text-sm text-ink-faint">{EMPTY_TEXT[tab]}</li>}
        </ul>
      </div>

      {/* Computador: três colunas, arrastar e soltar */}
      <DndContext id={dndId} sensors={sensors} collisionDetection={closestCorners} onDragStart={onDragStart} onDragOver={onDragOver} onDragEnd={onDragEnd} onDragCancel={onDragCancel}>
        <div className="hidden gap-3 lg:grid lg:grid-cols-3">
          {TASK_STATUSES.map((s) => (
            <Column key={s} status={s} items={board[s]} />
          ))}
        </div>
        <DragOverlay>
          {dragging && (
            <div className="relative flex flex-col gap-1.5 rounded-control border border-brand/40 bg-surface px-3 py-3 shadow-raised">
              <CardBody t={dragging} />
            </div>
          )}
        </DragOverlay>
      </DndContext>
    </div>
  );
}
