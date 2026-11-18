"use client";

import { keepFormOnSubmit } from "@/components/keep-form";
import { useActionState, useState } from "react";
import { IconChevronDown, IconPlus, IconX } from "@tabler/icons-react";
import { SearchPicker, type PickerItem } from "@/components/search-picker";
import { Button } from "@/components/ui/button";
import { Field, inputClass } from "@/components/ui/field";
import { Notice } from "@/components/ui/feedback";
import { addAgendaItemAction } from "./actions";

export function ManualAgendaForm({ bills, suggestedBillIds, today }: { bills: PickerItem[]; suggestedBillIds: string[]; today: string }) {
  const [state, action, pending] = useActionState(addAgendaItemAction, null);
  const [billId, setBillId] = useState("");
  const errors = state?.errors ?? {};
  const bill = bills.find((b) => b.id === billId);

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
        <input type="hidden" name="billId" value={billId} />
        {bill ? (
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium text-ink">Projeto</span>
            <div className="flex items-center justify-between gap-2 rounded-control border border-brand-tint bg-brand-soft px-3 py-2">
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-brand-deep">{bill.label}</span>
                <span className="line-clamp-1 text-[13px] text-ink-soft">{bill.sub}</span>
              </span>
              <button type="button" aria-label="Trocar projeto" onClick={() => setBillId("")} className="flex size-9 shrink-0 items-center justify-center rounded-control text-ink-soft hover:bg-surface">
                <IconX className="size-[18px]" stroke={1.75} />
              </button>
            </div>
          </div>
        ) : (
          <SearchPicker label="Projeto" placeholder="Número ou palavra da ementa" items={bills} suggestedIds={suggestedBillIds} selectedIds={[]} onAdd={setBillId} error={errors.billId} />
        )}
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
        <Button type="submit" disabled={pending || !billId} className="sm:self-start">
          {pending ? "Salvando…" : "Lançar"}
        </Button>
      </form>
    </details>
  );
}
