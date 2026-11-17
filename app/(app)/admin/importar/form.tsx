"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field, inputClass, textareaClass } from "@/components/ui/field";
import { Notice } from "@/components/ui/feedback";
import { importAction } from "../../projetos/actions";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function ImportForm() {
  const [state, action, pending] = useActionState(importAction, null);

  if (state?.done) {
    return (
      <div className="flex flex-col gap-3">
        <Notice tone="ok" title={`${plural(state.done.imported, "projeto importado", "projetos importados")}.`}>
          As ementas são preenchidas pela rotina diária, 30 por dia.
        </Notice>
        {state.done.unknownOwners.length > 0 && (
          <Notice tone="warn" title="Responsáveis sem acesso cadastrado">
            Os projetos destes e-mails ficaram sem responsável: {state.done.unknownOwners.join(", ")}. Cadastre as pessoas em Acessos e defina o
            responsável em cada projeto.
          </Notice>
        )}
      </div>
    );
  }

  if (state?.preview) {
    return (
      <form action={action} className="flex flex-col gap-4">
        <input type="hidden" name="csv" value={state.csv ?? ""} />
        <input type="hidden" name="confirm" value="1" />
        <Notice tone="info">
          <strong>{plural(state.preview.count, "projeto pronto", "projetos prontos")}</strong> para importar.
        </Notice>
        {state.preview.errors.length > 0 && (
          <Notice tone="warn" title={`${plural(state.preview.errors.length, "linha com problema será ignorada", "linhas com problema serão ignoradas")}:`}>
            <ul className="mt-1 flex flex-col gap-0.5">
              {state.preview.errors.map((e) => (
                <li key={e.line}>
                  <span className="tabular font-medium">Linha {e.line}:</span> {e.message}
                </li>
              ))}
            </ul>
          </Notice>
        )}
        <Button type="submit" disabled={pending || state.preview.count === 0} className="sm:self-start">
          {pending ? "Importando…" : "Confirmar importação"}
        </Button>
      </form>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-4">
      <Field label="Arquivo CSV">
        <input
          type="file"
          name="file"
          accept=".csv,text/csv,text/plain"
          className={`${inputClass} h-auto py-2.5 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-brand-soft file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-brand`}
        />
      </Field>
      <Field label="ou cole o conteúdo">
        <textarea name="csv" rows={6} placeholder={"casa;projeto;responsavel\nALRS;PL 418/2026;ana@fecomercio-rs.org.br"} className={`${textareaClass} font-mono text-sm`} />
      </Field>
      {state?.error && <Notice tone="danger">{state.error}</Notice>}
      <Button type="submit" disabled={pending} className="sm:self-start">
        {pending ? "Lendo…" : "Ver prévia"}
      </Button>
    </form>
  );
}
