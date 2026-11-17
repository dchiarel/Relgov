"use client";

import { useActionState, useState } from "react";
import { SearchPicker, type PickerItem } from "@/components/search-picker";
import type { ContactInput, ContactParty, ContactStatus } from "@/lib/contacts/validate";
import { saveContactAction, type ContactFormState } from "./actions";

type PartyState =
  | { kind: "legislator"; legislatorId: string; viaAide: boolean; aideName: string }
  | { kind: "other"; key: string; otherName: string; otherRole: string };

export type ContactFormInitial = {
  contactId?: string;
  billIds: string[];
  parties: PartyState[];
  date: string;
  content: string;
  status: ContactStatus;
  result: string;
  nextAction: string;
  dueDate: string;
};

const field = "h-12 rounded-lg border border-slate-300 bg-white px-3 text-base";

export function ContactForm({
  bills,
  legislators,
  suggestedBillIds,
  suggestedLegislatorIds,
  initial,
  today,
}: {
  bills: PickerItem[];
  legislators: PickerItem[];
  suggestedBillIds: string[];
  suggestedLegislatorIds: string[];
  initial: ContactFormInitial;
  today: string;
}) {
  const [state, action, pending] = useActionState<ContactFormState, FormData>(saveContactAction, null);
  const [billIds, setBillIds] = useState(initial.billIds);
  const [parties, setParties] = useState<PartyState[]>(initial.parties);
  const errors = state?.errors ?? {};
  const hasDetails = initial.status !== "done" || !!initial.result || !!initial.nextAction || !!initial.dueDate;

  const billById = new Map(bills.map((b) => [b.id, b]));
  const legById = new Map(legislators.map((l) => [l.id, l]));
  const patchParty = (index: number, patch: Partial<PartyState>) =>
    setParties((prev) => prev.map((p, i) => (i === index ? ({ ...p, ...patch } as PartyState) : p)));

  const payloadParties: ContactParty[] = parties.map((p) =>
    p.kind === "legislator"
      ? { legislatorId: p.legislatorId, viaAide: p.viaAide, aideName: p.aideName }
      : { otherName: p.otherName, otherRole: p.otherRole },
  );

  return (
    <form action={action} className="flex flex-col gap-5">
      {initial.contactId && <input type="hidden" name="contactId" value={initial.contactId} />}
      <input type="hidden" name="billIds" value={JSON.stringify(billIds)} />
      <input type="hidden" name="parties" value={JSON.stringify(payloadParties satisfies ContactInput["parties"])} />

      {/* Projeto */}
      <div className="flex flex-col gap-2">
        <SearchPicker
          label="Projeto"
          placeholder="Número ou palavra da ementa"
          items={bills}
          suggestedIds={suggestedBillIds}
          selectedIds={billIds}
          onAdd={(id) => setBillIds((prev) => [...prev, id])}
          error={errors.billIds}
        />
        {billIds.length > 0 && (
          <ul className="flex flex-col gap-2">
            {billIds.map((id) => (
              <li key={id} className="flex items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 shadow-sm">
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">{billById.get(id)?.label ?? "Projeto"}</span>
                  <span className="line-clamp-1 block text-xs text-slate-500">{billById.get(id)?.sub}</span>
                </span>
                <button
                  type="button"
                  aria-label={`Remover ${billById.get(id)?.label ?? "projeto"}`}
                  onClick={() => setBillIds((prev) => prev.filter((x) => x !== id))}
                  className="flex size-11 shrink-0 items-center justify-center text-xl text-slate-500"
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Com quem */}
      <div className="flex flex-col gap-2">
        <SearchPicker
          label="Com quem"
          placeholder="Nome do parlamentar"
          items={legislators}
          suggestedIds={suggestedLegislatorIds}
          selectedIds={parties.flatMap((p) => (p.kind === "legislator" ? [p.legislatorId] : []))}
          onAdd={(id) => setParties((prev) => [...prev, { kind: "legislator", legislatorId: id, viaAide: false, aideName: "" }])}
          error={errors.parties}
        />
        {parties.length > 0 && (
          <ul className="flex flex-col gap-2">
            {parties.map((p, i) => (
              <li key={p.kind === "legislator" ? p.legislatorId : p.key} className="flex flex-col gap-2 rounded-lg bg-white px-3 py-2 shadow-sm">
                <div className="flex items-center justify-between gap-2">
                  {p.kind === "legislator" ? (
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold">{legById.get(p.legislatorId)?.label ?? "Parlamentar"}</span>
                      <span className="block text-xs text-slate-500">{legById.get(p.legislatorId)?.sub}</span>
                    </span>
                  ) : (
                    <span className="text-sm font-semibold">Outro interlocutor</span>
                  )}
                  <button
                    type="button"
                    aria-label="Remover interlocutor"
                    onClick={() => setParties((prev) => prev.filter((_, j) => j !== i))}
                    className="flex size-11 shrink-0 items-center justify-center text-xl text-slate-500"
                  >
                    ×
                  </button>
                </div>
                {p.kind === "legislator" ? (
                  <>
                    <label className="flex min-h-11 items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={p.viaAide}
                        onChange={(e) => patchParty(i, { viaAide: e.target.checked })}
                        className="size-5"
                      />
                      Falei com assessor
                    </label>
                    {p.viaAide && (
                      <input
                        value={p.aideName}
                        onChange={(e) => patchParty(i, { aideName: e.target.value })}
                        placeholder="Nome do assessor (opcional)"
                        aria-label="Nome do assessor"
                        className={field}
                      />
                    )}
                  </>
                ) : (
                  <>
                    <input
                      value={p.otherName}
                      onChange={(e) => patchParty(i, { otherName: e.target.value })}
                      placeholder="Nome"
                      aria-label="Nome do interlocutor"
                      className={field}
                    />
                    <input
                      value={p.otherRole}
                      onChange={(e) => patchParty(i, { otherRole: e.target.value })}
                      placeholder="Cargo (opcional)"
                      aria-label="Cargo do interlocutor"
                      className={field}
                    />
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
        <button
          type="button"
          onClick={() => setParties((prev) => [...prev, { kind: "other", key: `o${Date.now()}`, otherName: "", otherRole: "" }])}
          className="min-h-11 self-start text-sm text-brand underline"
        >
          Outro interlocutor (não é parlamentar)
        </button>
      </div>

      {/* Data */}
      <label className="flex flex-col gap-1 text-sm font-medium">
        Data
        <input type="date" name="date" defaultValue={initial.date} max={today} required className={field} />
        {errors.date && (
          <span role="alert" className="text-sm font-normal text-red-700">
            {errors.date}
          </span>
        )}
      </label>

      {/* Assunto */}
      <label className="flex flex-col gap-1 text-sm font-medium">
        Assunto / conteúdo
        <textarea
          name="content"
          defaultValue={initial.content}
          rows={5}
          required
          placeholder="O que foi conversado. Dá para ditar pelo microfone do teclado."
          className="rounded-lg border border-slate-300 bg-white p-3 text-base"
        />
        {errors.content && (
          <span role="alert" className="text-sm font-normal text-red-700">
            {errors.content}
          </span>
        )}
      </label>

      {/* Mais detalhes */}
      <details open={hasDetails || !!errors.nextAction || !!errors.dueDate || !!errors.status} className="rounded-lg bg-white shadow-sm">
        <summary className="flex min-h-12 cursor-pointer items-center px-3 text-sm font-medium">Mais detalhes</summary>
        <div className="flex flex-col gap-4 p-3 pt-0">
          <label className="flex flex-col gap-1 text-sm font-medium">
            Status
            <select name="status" defaultValue={initial.status} className={field}>
              <option value="done">Concluído</option>
              <option value="open">Aberto</option>
              <option value="cancelled">Cancelado</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium">
            Resultado
            <input name="result" defaultValue={initial.result} className={field} />
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium">
            Próxima ação
            <input name="nextAction" defaultValue={initial.nextAction} className={field} />
            {errors.nextAction && (
              <span role="alert" className="text-sm font-normal text-red-700">
                {errors.nextAction}
              </span>
            )}
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium">
            Prazo
            <input type="date" name="dueDate" defaultValue={initial.dueDate} className={field} />
            {errors.dueDate && (
              <span role="alert" className="text-sm font-normal text-red-700">
                {errors.dueDate}
              </span>
            )}
          </label>
          <p className="text-xs text-slate-500">Uma próxima ação com status Aberto entra na sua lista de pendências.</p>
        </div>
      </details>

      {errors._ && (
        <p role="alert" className="rounded-lg bg-red-100 p-3 text-sm text-red-900">
          {errors._}
        </p>
      )}

      <button type="submit" disabled={pending} className="h-12 rounded-lg bg-brand text-base font-semibold text-white disabled:opacity-60">
        {pending ? "Salvando…" : "Salvar"}
      </button>
    </form>
  );
}
