"use client";

import { useActionState } from "react";
import { IconDeviceFloppy } from "@tabler/icons-react";
import { BirthFields } from "@/components/birth-fields";
import { Button } from "@/components/ui/button";
import { saveLegislatorBirthAction } from "./actions";

/** A ALRS não publica a data de nascimento: a equipe lança à mão. */
export function LegislatorBirthForm({ id, initial }: { id: string; initial: { birthDay: string; birthMonth: string; birthYear: string } }) {
  const [state, action, pending] = useActionState(saveLegislatorBirthAction, null);
  const value = state?.values ?? initial;
  return (
    <details className="group" open={!!state?.error || !!state?.ok}>
      <summary className="flex min-h-9 w-fit cursor-pointer items-center text-sm font-medium text-brand hover:underline">
        {initial.birthDay ? "Alterar data de nascimento" : "Lançar data de nascimento"}
      </summary>
      <form action={action} key={JSON.stringify(state?.values ?? initial)} className="mt-2 flex flex-col gap-3">
        <input type="hidden" name="id" value={id} />
        <p className="text-[13px] text-ink-faint">A Assembleia não publica a data de nascimento dos deputados. Deixe tudo vazio para apagar.</p>
        <BirthFields value={value} error={state?.error} legend={false} />
        <Button type="submit" size="sm" disabled={pending} icon={<IconDeviceFloppy stroke={1.75} />} className="self-start">
          {pending ? "Salvando…" : "Salvar data"}
        </Button>
        {state?.ok && <p className="text-[13px] font-medium text-ok">Data salva.</p>}
      </form>
    </details>
  );
}
