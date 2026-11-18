"use client";

import { keepFormOnSubmit } from "@/components/keep-form";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field, inputClass } from "@/components/ui/field";
import { Notice } from "@/components/ui/feedback";
import { addBillAction } from "../actions";

export function NewBillForm({ team, userId }: { team: { id: string; name: string }[]; userId: string }) {
  const [state, action, pending] = useActionState(addBillAction, null);
  return (
    <form action={action} onSubmit={keepFormOnSubmit(action)} className="flex flex-col gap-5">
      <Field label="Casa">
        <select name="house" required defaultValue="alrs" className={inputClass}>
          <option value="alrs">ALRS</option>
          <option value="camara">Câmara dos Deputados</option>
          <option value="senado">Senado Federal</option>
        </select>
      </Field>
      <Field label="Projeto" hint="Tipo, número e ano. Exemplos: PL 418/2026, PLP 12/26, PEC 8 de 2025.">
        <input name="ref" required placeholder="PL 418/2026" autoCapitalize="characters" autoComplete="off" className={`${inputClass} tabular`} />
      </Field>
      <Field label="Responsável" hint="Recebe os alertas de pauta. Sem responsável, a equipe toda recebe.">
        <select name="ownerId" defaultValue={userId} className={inputClass}>
          <option value="">Sem responsável</option>
          {team.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </Field>
      {state?.error && <Notice tone="danger">{state.error}</Notice>}
      <Button type="submit" size="lg" disabled={pending} className="w-full sm:w-auto sm:self-start">
        {pending ? "Consultando a fonte oficial…" : "Acompanhar projeto"}
      </Button>
    </form>
  );
}
