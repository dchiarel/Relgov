"use client";

import { useActionState } from "react";
import { importAction } from "../../projetos/actions";

export function ImportForm() {
  const [state, action, pending] = useActionState(importAction, null);

  if (state?.done) {
    return (
      <div role="status" className="flex flex-col gap-2 rounded-lg bg-green-100 p-4 text-sm text-green-900">
        <p>{state.done.imported} projeto(s) importado(s). As ementas serão preenchidas pela rotina diária.</p>
        {state.done.unknownOwners.length > 0 && (
          <p>
            Responsáveis não encontrados (os projetos ficaram sem responsável): {state.done.unknownOwners.join(", ")}. A pessoa precisa
            entrar no aplicativo ao menos uma vez.
          </p>
        )}
      </div>
    );
  }

  if (state?.preview) {
    return (
      <form action={action} className="flex flex-col gap-4">
        <input type="hidden" name="csv" value={state.csv ?? ""} />
        <input type="hidden" name="confirm" value="1" />
        <p className="rounded-lg bg-white p-4 text-sm shadow-sm">
          <strong>{state.preview.count}</strong> projeto(s) pronto(s) para importar.
        </p>
        {state.preview.errors.length > 0 && (
          <div role="alert" className="rounded-lg bg-amber-100 p-4 text-sm text-amber-900">
            <p className="font-semibold">{state.preview.errors.length} linha(s) com problema, que serão ignoradas:</p>
            <ul className="mt-2 list-disc pl-5">
              {state.preview.errors.map((e) => (
                <li key={e.line}>
                  Linha {e.line}: {e.message}
                </li>
              ))}
            </ul>
          </div>
        )}
        <button
          type="submit"
          disabled={pending || state.preview.count === 0}
          className="h-12 rounded-lg bg-brand text-base font-semibold text-white disabled:opacity-60"
        >
          {pending ? "Importando…" : "Confirmar importação"}
        </button>
      </form>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1 text-sm font-medium">
        Arquivo CSV
        <input type="file" name="file" accept=".csv,text/csv,text/plain" className="rounded-lg border border-slate-300 bg-white p-3 text-sm" />
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium">
        ou cole o conteúdo
        <textarea
          name="csv"
          rows={6}
          placeholder={"casa;projeto;responsavel\nALRS;PL 418/2026;ana@fecomercio-rs.org.br"}
          className="rounded-lg border border-slate-300 bg-white p-3 font-mono text-sm"
        />
      </label>
      {state?.error && (
        <p role="alert" className="rounded-lg bg-red-100 p-3 text-sm text-red-900">
          {state.error}
        </p>
      )}
      <button type="submit" disabled={pending} className="h-12 rounded-lg bg-brand text-base font-semibold text-white disabled:opacity-60">
        {pending ? "Lendo…" : "Ver prévia"}
      </button>
    </form>
  );
}
