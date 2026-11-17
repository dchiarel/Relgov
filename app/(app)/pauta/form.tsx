"use client";

import { useActionState, useState } from "react";
import { SearchPicker, type PickerItem } from "@/components/search-picker";
import { addAgendaItemAction } from "./actions";

const field = "h-12 rounded-lg border border-slate-300 bg-white px-3 text-base";

export function ManualAgendaForm({ bills, suggestedBillIds, today }: { bills: PickerItem[]; suggestedBillIds: string[]; today: string }) {
  const [state, action, pending] = useActionState(addAgendaItemAction, null);
  const [billId, setBillId] = useState("");
  const errors = state?.errors ?? {};
  const bill = bills.find((b) => b.id === billId);

  return (
    <details className="rounded-lg bg-white shadow-sm" open={!!state?.errors}>
      <summary className="flex min-h-12 cursor-pointer items-center px-4 text-sm font-medium">Lançar item de pauta</summary>
      <form action={action} className="flex flex-col gap-4 p-4 pt-0">
        <input type="hidden" name="billId" value={billId} />
        {bill ? (
          <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2">
            <span className="min-w-0">
              <span className="block text-sm font-semibold">{bill.label}</span>
              <span className="line-clamp-1 block text-xs text-slate-500">{bill.sub}</span>
            </span>
            <button type="button" aria-label="Trocar projeto" onClick={() => setBillId("")} className="flex size-11 shrink-0 items-center justify-center text-xl text-slate-500">
              ×
            </button>
          </div>
        ) : (
          <SearchPicker
            label="Projeto"
            placeholder="Número ou palavra da ementa"
            items={bills}
            suggestedIds={suggestedBillIds}
            selectedIds={[]}
            onAdd={setBillId}
            error={errors.billId}
          />
        )}
        <label className="flex flex-col gap-1 text-sm font-medium">
          Comissão ou plenário
          <input name="body" required placeholder="Comissão de Finanças" className={field} />
          {errors.body && (
            <span role="alert" className="text-sm font-normal text-red-700">
              {errors.body}
            </span>
          )}
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1 text-sm font-medium">
            Data
            <input type="date" name="date" required min={today} className={field} />
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium">
            Hora
            <input type="time" name="time" defaultValue="09:00" className={field} />
          </label>
        </div>
        {errors.startsAt && (
          <p role="alert" className="text-sm text-red-700">
            {errors.startsAt}
          </p>
        )}
        <label className="flex flex-col gap-1 text-sm font-medium">
          Relator (opcional)
          <input name="rapporteur" className={field} />
        </label>
        {state?.saved && (
          <p role="status" className="rounded-lg bg-green-100 p-3 text-sm text-green-900">
            Item lançado. O responsável será avisado na próxima rotina.
          </p>
        )}
        <button type="submit" disabled={pending || !billId} className="h-12 rounded-lg bg-brand text-base font-semibold text-white disabled:opacity-60">
          {pending ? "Salvando…" : "Lançar"}
        </button>
      </form>
    </details>
  );
}
