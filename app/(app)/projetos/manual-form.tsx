"use client";

import { startTransition, useActionState, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Field, inputClass, textareaClass } from "@/components/ui/field";
import { Notice } from "@/components/ui/feedback";
import { MANUAL_KINDS, MANUAL_KIND_LABEL, SPHERES, SPHERE_LABEL, type ManualKind } from "@/lib/manual";
import { createManualAction, updateManualAction } from "./actions";

const KIND_HINT: Record<ManualKind, string> = {
  infraestrutura: "Obras e projetos de infraestrutura pelo RS.",
  executivo: "Pleitos junto a prefeituras, governo do Estado ou governo federal.",
  camara_municipal: "Projetos pontuais de câmaras de vereadores.",
};

export type ManualInitial = { kind: string; sphere: string; title: string; description: string; place: string };

/** Inclusão (sem billId) ou edição de projeto manual. Se o servidor recusar, o texto digitado fica. */
export function ManualBillForm({
  team,
  userId,
  billId,
  initial,
}: {
  team?: { id: string; name: string }[];
  userId?: string;
  billId?: string;
  initial?: ManualInitial;
}) {
  const [state, action, pending] = useActionState(billId ? updateManualAction : createManualAction, null);
  const [kind, setKind] = useState(initial?.kind ?? "");
  const errors = state?.errors ?? {};
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(() => action(fd));
  };
  return (
    <form action={action} onSubmit={submit} className="flex flex-col gap-5">
      {billId && <input type="hidden" name="billId" value={billId} />}
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1.5 text-sm font-medium text-ink">Tipo</legend>
        {MANUAL_KINDS.map((k) => (
          <label
            key={k}
            className="flex min-h-11 cursor-pointer items-start gap-3 rounded-control border border-line-strong bg-surface px-3.5 py-3 hover:border-ink-faint has-checked:border-brand has-checked:bg-brand-soft"
          >
            <input type="radio" name="kind" value={k} required checked={kind === k} onChange={() => setKind(k)} className="mt-0.5 size-[18px] shrink-0 accent-brand" />
            <span className="min-w-0">
              <span className="block text-[15px] font-medium text-ink">{MANUAL_KIND_LABEL[k]}</span>
              <span className="block text-[13px] text-ink-soft">{KIND_HINT[k]}</span>
            </span>
          </label>
        ))}
        {errors.kind && <p className="text-[13px] font-medium text-danger">{errors.kind}</p>}
      </fieldset>

      {kind === "executivo" && (
        <Field label="Esfera" error={errors.sphere}>
          <select name="sphere" defaultValue={initial?.sphere ?? ""} required className={`${inputClass} sm:max-w-72`}>
            <option value="" disabled>
              Escolha
            </option>
            {SPHERES.map((s) => (
              <option key={s} value={s}>
                {SPHERE_LABEL[s][0].toUpperCase() + SPHERE_LABEL[s].slice(1)}
              </option>
            ))}
          </select>
        </Field>
      )}

      <Field label="Título" error={errors.title}>
        <input name="title" defaultValue={initial?.title} required maxLength={200} placeholder="Duplicação da BR-116 entre Guaíba e Pelotas" className={inputClass} />
      </Field>
      <Field label="Local ou órgão" optional error={errors.place} hint="Município, região, secretaria, ministério ou câmara.">
        <input name="place" defaultValue={initial?.place} maxLength={200} className={inputClass} />
      </Field>
      <Field label="Descrição" optional error={errors.description} hint="O que é e o que a Fecomércio defende.">
        <textarea name="description" defaultValue={initial?.description} rows={5} maxLength={4000} className={textareaClass} />
      </Field>
      {team && (
        <Field label="Responsável">
          <select name="ownerId" defaultValue={userId} className={inputClass}>
            <option value="">Sem responsável</option>
            {team.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
      )}
      {errors._ && <Notice tone="danger">{errors._}</Notice>}
      <Button type="submit" size="lg" disabled={pending} className="w-full sm:w-auto sm:self-start">
        {pending ? "Salvando…" : billId ? "Salvar dados" : "Incluir projeto manual"}
      </Button>
    </form>
  );
}
