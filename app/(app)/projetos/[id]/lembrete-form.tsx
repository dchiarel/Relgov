"use client";

import { useActionState, useState } from "react";
import { IconBell, IconBellOff, IconCalendarPlus, IconTrash } from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Field, inputClass } from "@/components/ui/field";
import { Badge, Notice } from "@/components/ui/feedback";
import { ADVANCES, ADVANCE_LABEL } from "@/lib/reminders";
import { createReminderAction, deleteReminderAction, dismissReminderAction } from "./actions";

type Reminder = { id: string; text: string; eventDate: string; eventTime: string | null; due: boolean; agendaItemId: string | null };

const dm = (iso: string) => iso.split("-").reverse().join("/");

/** "Lembrar-me": lembrete pessoal neste projeto, com opção de pôr o evento na pauta da equipe. */
export function Lembretes({ billId, today, reminders }: { billId: string; today: string; reminders: Reminder[] }) {
  const [state, action, pending] = useActionState(createReminderAction, null);
  const [open, setOpen] = useState(false);
  const [toAgenda, setToAgenda] = useState(state?.values?.toAgenda === "on");
  const v = state?.values;
  // Lembrete salvo: fecha o formulário.
  const [seenOk, setSeenOk] = useState(state?.ok);
  if (state?.ok !== seenOk) {
    setSeenOk(state?.ok);
    if (state?.ok) {
      setOpen(false);
      setToAgenda(false);
    }
  }
  const e = state?.errors ?? {};

  return (
    <div className="flex flex-col gap-4">
      {state?.ok && (
        <Notice tone="ok">
          Lembrete criado{state.ok.agenda ? " e incluído na pauta" : ""}.{state.ok.immediate ? " A antecedência escolhida já passou: o aviso já está no sino." : " Você recebe o aviso no sino."}
        </Notice>
      )}

      {reminders.length > 0 && (
        <ul className="flex flex-col divide-y divide-line rounded-control border border-line">
          {reminders.map((r) => (
            <li key={r.id} className="flex items-center gap-3 px-3 py-2.5">
              <IconBell className="size-[18px] shrink-0 text-gold-ink" stroke={1.75} aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-ink">{r.text}</p>
                <p className="text-[13px] text-ink-faint tabular">
                  {dm(r.eventDate)}
                  {r.eventTime ? ` às ${r.eventTime.replace(":", "h")}` : ""}
                  {r.agendaItemId ? " · na pauta" : ""}
                </p>
              </div>
              {r.due && <Badge tone="gold">Avisado</Badge>}
              <form action={dismissReminderAction}>
                <input type="hidden" name="id" value={r.id} />
                <input type="hidden" name="billId" value={billId} />
                <button type="submit" aria-label={`Dispensar lembrete: ${r.text}`} title="Dispensar" className="flex size-9 items-center justify-center rounded-control text-ink-faint hover:bg-sunken hover:text-ink">
                  <IconBellOff className="size-4" stroke={1.75} />
                </button>
              </form>
              <form action={deleteReminderAction}>
                <input type="hidden" name="id" value={r.id} />
                <input type="hidden" name="billId" value={billId} />
                <button type="submit" aria-label={`Apagar lembrete: ${r.text}`} title="Apagar" className="flex size-9 items-center justify-center rounded-control text-ink-faint hover:bg-danger-soft hover:text-danger">
                  <IconTrash className="size-4" stroke={1.75} />
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}

      {!open ? (
        <Button type="button" variant="secondary" icon={<IconBell stroke={1.75} />} onClick={() => setOpen(true)} className="self-start">
          Lembrar-me
        </Button>
      ) : (
        <form action={action} key={state?.ok?.at ?? "form"} className="flex flex-col gap-4">
          <input type="hidden" name="billId" value={billId} />
          <Field label="Lembrar de quê" error={e.text}>
            <input name="text" required maxLength={300} defaultValue={v?.text} placeholder="Ex.: audiência pública na CDEICS" className={inputClass} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Data do evento" error={e.eventDate}>
              <input type="date" name="eventDate" required min={today} defaultValue={v?.eventDate} className={inputClass} />
            </Field>
            <Field label="Hora" optional={!toAgenda} error={e.eventTime}>
              <input type="time" name="eventTime" required={toAgenda} defaultValue={v?.eventTime} className={inputClass} />
            </Field>
            <Field label="Avisar" error={e.advance}>
              <select name="advance" defaultValue={v?.advance || "1d"} className={inputClass}>
                {ADVANCES.map((a) => (
                  <option key={a} value={a}>
                    {ADVANCE_LABEL[a]}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <label className="flex min-h-11 items-start gap-2.5 text-sm text-ink">
            <input type="checkbox" name="toAgenda" checked={toAgenda} onChange={(ev) => setToAgenda(ev.target.checked)} className="mt-0.5 size-[18px] accent-brand" />
            <span>
              Incluir também na pauta da equipe
              <span className="block text-[13px] text-ink-faint">O lembrete é só seu; o item de pauta todos veem.</span>
            </span>
          </label>
          {toAgenda && (
            <Field label="Onde" hint="Comissão, plenário, audiência ou reunião." error={e.agendaBody}>
              <input name="agendaBody" maxLength={200} defaultValue={v?.agendaBody} placeholder="Ex.: Comissão de Economia — audiência pública" className={inputClass} />
            </Field>
          )}
          {e.billId && <Notice tone="warn">{e.billId}</Notice>}
          <div className="flex gap-2">
            <Button type="submit" disabled={pending} icon={<IconCalendarPlus stroke={1.75} />}>
              {pending ? "Salvando…" : "Criar lembrete"}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
