"use client";

import { keepFormOnSubmit } from "@/components/keep-form";
import { useActionState, useState } from "react";
import { IconChevronDown, IconPlus } from "@tabler/icons-react";
import type { PickerItem } from "@/components/search-picker";
import { BillChooser } from "@/components/bill-chooser";
import { Button } from "@/components/ui/button";
import { Field, inputClass } from "@/components/ui/field";
import { Notice } from "@/components/ui/feedback";
import { addAgendaItemAction } from "./actions";

export function ManualAgendaForm({ suggestions, today }: { suggestions: PickerItem[]; today: string }) {
  const [state, action, pending] = useActionState(addAgendaItemAction, null);
  const errors = state?.errors ?? {};
  // Em qual formulário (state.n) há projeto escolhido: depois de lançar, o formulário recomeça vazio.
  const [chosenIn, setChosenIn] = useState<number | null>(null);
  const formN = state?.n ?? 0;

  return (
    <details className="group overflow-hidden rounded-panel border border-line bg-surface shadow-panel" open={!!state?.errors}>
      <summary className="flex min-h-14 cursor-pointer items-center justify-between gap-3 px-4 sm:px-5">
        <span className="flex items-center gap-2.5 text-[15px] font-semibold text-ink">
          <IconPlus className="size-[18px] text-brand" stroke={2} />
          Lançar item de pauta
        </span>
        <IconChevronDown className="size-[18px] text-ink-faint transition-transform duration-200 group-open:rotate-180" stroke={1.75} />
      </summary>
      <form key={state?.n ?? 0} action={action} onSubmit={keepFormOnSubmit(action)} className="flex flex-col gap-4 border-t border-line p-4 sm:p-5">
        <p className="text-sm text-ink-soft">Para pautas que a rotina não lê, como as das comissões da ALRS. O responsável recebe o aviso na próxima rotina.</p>
        <BillChooser name="billId" suggestions={suggestions} error={errors.billId} onChange={(b) => setChosenIn(b ? formN : null)} />
        <Field label="Onde" hint="Comissão, plenário, audiência ou reunião." error={errors.body}>
          <input name="body" required placeholder="Comissão de Finanças" aria-invalid={!!errors.body} className={inputClass} />
        </Field>
        <div className="grid grid-cols-[1fr_7.5rem] gap-3">
          <Field label="Data">
            <input type="date" name="date" required min={today} className={inputClass} />
          </Field>
          <Field label="Hora">
            <input type="time" name="time" defaultValue="09:00" className={inputClass} />
          </Field>
        </div>
        {errors.startsAt && <p role="alert" className="-mt-2 text-[13px] font-medium text-danger">{errors.startsAt}</p>}
        <Field label="Relator" optional>
          <input name="rapporteur" className={inputClass} />
        </Field>
        {state?.saved && <Notice tone="ok">Item lançado. O responsável será avisado na próxima rotina.</Notice>}
        <Button type="submit" disabled={pending || chosenIn !== formN} className="sm:self-start">
          {pending ? "Salvando…" : "Lançar"}
        </Button>
      </form>
    </details>
  );
}
