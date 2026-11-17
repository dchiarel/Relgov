"use client";

import { useActionState } from "react";
import { addBillAction } from "../actions";

export function NewBillForm({ team, userId }: { team: { id: string; name: string }[]; userId: string }) {
  const [state, action, pending] = useActionState(addBillAction, null);
  return (
    <form action={action} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1 text-sm font-medium">
        Casa
        <select name="house" required defaultValue="alrs" className="h-12 rounded-lg border border-slate-300 bg-white px-3 text-base">
          <option value="alrs">ALRS</option>
          <option value="camara">Câmara dos Deputados</option>
          <option value="senado">Senado Federal</option>
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium">
        Projeto
        <input
          name="ref"
          required
          placeholder="PL 418/2026"
          autoCapitalize="characters"
          className="h-12 rounded-lg border border-slate-300 bg-white px-3 text-base"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium">
        Responsável
        <select name="ownerId" defaultValue={userId} className="h-12 rounded-lg border border-slate-300 bg-white px-3 text-base">
          <option value="">Sem responsável (alerta vai para toda a equipe)</option>
          {team.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      {state?.error && (
        <p role="alert" className="rounded-lg bg-red-100 p-3 text-sm text-red-900">
          {state.error}
        </p>
      )}
      <button type="submit" disabled={pending} className="h-12 rounded-lg bg-brand text-base font-semibold text-white disabled:opacity-60">
        {pending ? "Consultando a fonte oficial…" : "Acompanhar projeto"}
      </button>
    </form>
  );
}
