"use client";

import { keepFormOnSubmit } from "@/components/keep-form";
import { useActionState, useState } from "react";
import { IconChevronDown, IconFileText, IconUser, IconUserPlus, IconX } from "@tabler/icons-react";
import { SearchPicker, type PickerItem } from "@/components/search-picker";
import { Button } from "@/components/ui/button";
import { Field, inputClass, textareaClass } from "@/components/ui/field";
import { Notice } from "@/components/ui/feedback";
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

function Chip({ icon, title, sub, onRemove, removeLabel, children }: { icon: React.ReactNode; title: string; sub?: string; onRemove: () => void; removeLabel: string; children?: React.ReactNode }) {
  return (
    <li className="rounded-control border border-line bg-surface">
      <div className="flex items-center gap-3 py-2 pr-1 pl-3">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-brand-soft text-brand [&>svg]:size-[18px]">{icon}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-ink">{title}</span>
          {sub && <span className="line-clamp-1 text-[13px] text-ink-faint">{sub}</span>}
        </span>
        <button type="button" aria-label={removeLabel} onClick={onRemove} className="flex size-10 shrink-0 items-center justify-center rounded-control text-ink-faint hover:bg-sunken hover:text-ink">
          <IconX className="size-[18px]" stroke={1.75} />
        </button>
      </div>
      {children && <div className="border-t border-line px-3 py-2.5">{children}</div>}
    </li>
  );
}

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
  const patchParty = (index: number, patch: Partial<PartyState>) => setParties((prev) => prev.map((p, i) => (i === index ? ({ ...p, ...patch } as PartyState) : p)));

  const payloadParties: ContactParty[] = parties.map((p) =>
    p.kind === "legislator" ? { legislatorId: p.legislatorId, viaAide: p.viaAide, aideName: p.aideName } : { otherName: p.otherName, otherRole: p.otherRole },
  );

  return (
    <form action={action} onSubmit={keepFormOnSubmit(action)} className="flex flex-col gap-6">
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
              <Chip
                key={id}
                icon={<IconFileText stroke={1.75} />}
                title={billById.get(id)?.label ?? "Projeto"}
                sub={billById.get(id)?.sub}
                removeLabel={`Remover ${billById.get(id)?.label ?? "projeto"}`}
                onRemove={() => setBillIds((prev) => prev.filter((x) => x !== id))}
              />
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
            {parties.map((p, i) =>
              p.kind === "legislator" ? (
                <Chip
                  key={p.legislatorId}
                  icon={<IconUser stroke={1.75} />}
                  title={legById.get(p.legislatorId)?.label ?? "Parlamentar"}
                  sub={legById.get(p.legislatorId)?.sub}
                  removeLabel="Remover interlocutor"
                  onRemove={() => setParties((prev) => prev.filter((_, j) => j !== i))}
                >
                  <label className="flex min-h-9 cursor-pointer items-center gap-2.5 text-sm text-ink">
                    <input type="checkbox" checked={p.viaAide} onChange={(e) => patchParty(i, { viaAide: e.target.checked })} className="size-[18px] accent-brand" />
                    Falei com assessor
                  </label>
                  {p.viaAide && (
                    <input
                      value={p.aideName}
                      onChange={(e) => patchParty(i, { aideName: e.target.value })}
                      placeholder="Nome do assessor (opcional)"
                      aria-label="Nome do assessor"
                      className={`${inputClass} mt-2`}
                    />
                  )}
                </Chip>
              ) : (
                <Chip key={p.key} icon={<IconUserPlus stroke={1.75} />} title="Outro interlocutor" removeLabel="Remover interlocutor" onRemove={() => setParties((prev) => prev.filter((_, j) => j !== i))}>
                  <div className="flex flex-col gap-2">
                    <input value={p.otherName} onChange={(e) => patchParty(i, { otherName: e.target.value })} placeholder="Nome" aria-label="Nome do interlocutor" className={inputClass} />
                    <input value={p.otherRole} onChange={(e) => patchParty(i, { otherRole: e.target.value })} placeholder="Cargo (opcional)" aria-label="Cargo do interlocutor" className={inputClass} />
                  </div>
                </Chip>
              ),
            )}
          </ul>
        )}
        <button
          type="button"
          onClick={() => setParties((prev) => [...prev, { kind: "other", key: `o${Date.now()}`, otherName: "", otherRole: "" }])}
          className="flex min-h-10 w-fit items-center gap-1.5 rounded-control px-1 text-sm font-medium text-brand hover:underline"
        >
          <IconUserPlus className="size-[18px]" stroke={1.75} />
          Outro interlocutor (não é parlamentar)
        </button>
      </div>

      <Field label="Data" error={errors.date}>
        <input type="date" name="date" defaultValue={initial.date} max={today} required aria-invalid={!!errors.date} className={`${inputClass} sm:max-w-56`} />
      </Field>

      <Field label="Assunto / conteúdo" error={errors.content}>
        <textarea
          name="content"
          defaultValue={initial.content}
          rows={5}
          required
          placeholder="O que foi conversado. Dá para ditar pelo microfone do teclado."
          aria-invalid={!!errors.content}
          className={textareaClass}
        />
      </Field>

      {/* Mais detalhes */}
      <details open={hasDetails || !!errors.nextAction || !!errors.dueDate || !!errors.status} className="group rounded-control border border-line bg-surface">
        <summary className="flex min-h-12 cursor-pointer items-center justify-between px-3.5 text-sm font-medium text-ink">
          <span>
            Mais detalhes <span className="font-normal text-ink-faint">status, resultado, próxima ação</span>
          </span>
          <IconChevronDown className="size-[18px] text-ink-faint transition-transform duration-200 group-open:rotate-180" stroke={1.75} />
        </summary>
        <div className="flex flex-col gap-4 border-t border-line p-3.5">
          <Field label="Status">
            <select name="status" defaultValue={initial.status} className={inputClass}>
              <option value="done">Concluído</option>
              <option value="open">Aberto</option>
              <option value="cancelled">Cancelado</option>
            </select>
          </Field>
          <Field label="Resultado" optional>
            <input name="result" defaultValue={initial.result} className={inputClass} />
          </Field>
          <Field label="Próxima ação" optional error={errors.nextAction} hint="Com status Aberto, entra na sua lista de pendências.">
            <input name="nextAction" defaultValue={initial.nextAction} aria-invalid={!!errors.nextAction} className={inputClass} />
          </Field>
          <Field label="Prazo" optional error={errors.dueDate}>
            <input type="date" name="dueDate" defaultValue={initial.dueDate} aria-invalid={!!errors.dueDate} className={`${inputClass} sm:max-w-56`} />
          </Field>
        </div>
      </details>

      {errors._ && <Notice tone="danger">{errors._}</Notice>}

      <Button type="submit" size="lg" disabled={pending} className="w-full sm:w-auto sm:self-start sm:px-8">
        {pending ? "Salvando…" : "Salvar"}
      </Button>
    </form>
  );
}
