"use client";

import { useActionState, useState } from "react";
import { IconDeviceFloppy } from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Field, inputClass, textareaClass } from "@/components/ui/field";
import { BillChooser } from "@/components/bill-chooser";
import type { PickerItem } from "@/components/search-picker";
import { saveTaskAction } from "./actions";

type Option = { id: string; label: string };

export function TaskForm({
  task,
  people,
  bills,
  today,
  back,
  isNew = false,
}: {
  task?: { id: string; title: string; details: string; assigneeId: string; billId: string; dueDate: string };
  people: Option[];
  /** Sugestões e o projeto atual da tarefa; os demais vêm da busca. */
  bills: PickerItem[];
  today: string;
  back: string;
  isNew?: boolean;
}) {
  const [state, action, pending] = useActionState(saveTaskAction, null);
  const v = state?.values ?? task;
  const e = state?.errors ?? {};
  // Projeto achado pela busca: guardado para continuar escolhido se o formulário voltar com erro.
  const [picked, setPicked] = useState<PickerItem | null>(null);
  const billId = v?.billId ?? "";
  const initialBill = billId ? (picked?.id === billId ? picked : (bills.find((b) => b.id === billId) ?? null)) : null;
  return (
    <form action={action} key={JSON.stringify(state?.values ?? {})} className="flex flex-col gap-5">
      {task?.id && <input type="hidden" name="id" value={task.id} />}
      <input type="hidden" name="back" value={back} />
      <Field label="O que fazer" error={e.title}>
        <input name="title" required maxLength={200} defaultValue={v?.title} placeholder="Ex.: ligar para o relator e pedir audiência" className={inputClass} />
      </Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Responsável" optional error={e.assigneeId}>
          <select name="assigneeId" defaultValue={v?.assigneeId ?? ""} className={inputClass}>
            <option value="">Sem responsável</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Prazo" optional error={e.dueDate}>
          <input type="date" name="dueDate" min={isNew ? today : undefined} defaultValue={v?.dueDate} className={inputClass} />
        </Field>
      </div>
      <BillChooser name="billId" label="Projeto (opcional)" initial={initialBill} suggestions={bills} error={e.billId} onChange={setPicked} />
      <Field label="Detalhes" optional error={e.details}>
        <textarea name="details" maxLength={5000} rows={4} defaultValue={v?.details} className={textareaClass} />
      </Field>
      <Button type="submit" disabled={pending} icon={<IconDeviceFloppy stroke={1.75} />} className="sm:self-start">
        {pending ? "Salvando…" : isNew ? "Criar tarefa" : "Salvar tarefa"}
      </Button>
    </form>
  );
}
