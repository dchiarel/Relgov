"use client";

import { useActionState } from "react";
import { IconDeviceFloppy } from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Field, inputClass, textareaClass } from "@/components/ui/field";
import { SPHERES, SPHERE_LABEL } from "@/lib/stakeholders/validate";
import { MONTHS } from "@/lib/stakeholders/birthdays";
import { saveStakeholderAction } from "./actions";

type Values = {
  name: string;
  role: string;
  organization: string;
  sphere: string;
  city: string;
  email: string;
  phone: string;
  notes: string;
  birthDay: string;
  birthMonth: string;
  birthYear: string;
};

export function StakeholderForm({ id, initial }: { id?: string; initial?: Values }) {
  const [state, action, pending] = useActionState(saveStakeholderAction, null);
  const v = state?.values ?? initial;
  const e = state?.errors ?? {};
  return (
    <form action={action} key={JSON.stringify(state?.values ?? {})} className="flex flex-col gap-5">
      {id && <input type="hidden" name="id" value={id} />}
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Nome" error={e.name}>
          <input name="name" required maxLength={120} autoComplete="off" defaultValue={v?.name} className={inputClass} />
        </Field>
        <Field label="Cargo" error={e.role}>
          <input name="role" required maxLength={120} defaultValue={v?.role} placeholder="Ex.: Secretário da Fazenda" className={inputClass} />
        </Field>
      </div>
      <Field label="Órgão" optional error={e.organization}>
        <input name="organization" maxLength={160} defaultValue={v?.organization} placeholder="Ex.: Governo do Estado do RS" className={inputClass} />
      </Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Esfera" optional error={e.sphere}>
          <select name="sphere" defaultValue={v?.sphere ?? ""} className={inputClass}>
            <option value="">Não informada</option>
            {SPHERES.map((s) => (
              <option key={s} value={s}>
                {SPHERE_LABEL[s]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Cidade" optional error={e.city}>
          <input name="city" maxLength={80} defaultValue={v?.city} className={inputClass} />
        </Field>
        <Field label="E-mail" optional error={e.email}>
          <input name="email" type="email" inputMode="email" maxLength={160} defaultValue={v?.email} className={inputClass} />
        </Field>
        <Field label="Telefone" optional error={e.phone}>
          <input name="phone" type="tel" inputMode="tel" maxLength={40} defaultValue={v?.phone} className={inputClass} />
        </Field>
      </div>
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-sm font-medium text-ink">
          Data de nascimento<span className="font-normal text-ink-faint"> (opcional; o ano também é opcional)</span>
        </legend>
        <div className="grid grid-cols-[5rem_1fr_6rem] gap-2">
          <label className="flex flex-col gap-1 text-[13px] text-ink-soft">
            Dia
            <select name="birthDay" defaultValue={v?.birthDay ?? ""} aria-invalid={!!e.birth} className={inputClass}>
              <option value="">—</option>
              {Array.from({ length: 31 }, (_, i) => (
                <option key={i + 1} value={i + 1}>
                  {i + 1}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[13px] text-ink-soft">
            Mês
            <select name="birthMonth" defaultValue={v?.birthMonth ?? ""} aria-invalid={!!e.birth} className={inputClass}>
              <option value="">—</option>
              {MONTHS.map((m, i) => (
                <option key={m} value={i + 1}>
                  {m}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[13px] text-ink-soft">
            Ano
            <input name="birthYear" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} placeholder="AAAA" defaultValue={v?.birthYear} aria-invalid={!!e.birth} className={inputClass} />
          </label>
        </div>
        {e.birth && (
          <p role="alert" className="text-[13px] font-medium text-danger">
            {e.birth}
          </p>
        )}
      </fieldset>
      <Field label="Observações" optional error={e.notes}>
        <textarea name="notes" maxLength={2000} rows={4} defaultValue={v?.notes} className={textareaClass} />
      </Field>
      <Button type="submit" disabled={pending} icon={<IconDeviceFloppy stroke={1.75} />} className="sm:self-start">
        {pending ? "Salvando…" : id ? "Salvar" : "Cadastrar"}
      </Button>
    </form>
  );
}
