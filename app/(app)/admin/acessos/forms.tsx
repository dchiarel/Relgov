"use client";

import { useActionState } from "react";
import { grantAccessAction, revokeAccessAction } from "./actions";

const field = "h-12 rounded-lg border border-slate-300 bg-white px-3 text-base";

export function GrantForm() {
  const [state, action, pending] = useActionState(grantAccessAction, null);
  return (
    <form action={action} className="flex flex-col gap-3 rounded-lg bg-white p-4 shadow-sm">
      <label className="flex flex-col gap-1 text-sm font-medium">
        E-mail
        <input name="email" type="email" required inputMode="email" autoComplete="off" className={field} />
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium">
        Perfil
        <select name="role" defaultValue="team" className={field}>
          <option value="team">Equipe</option>
          <option value="admin">Administrador</option>
        </select>
      </label>
      {state?.error && (
        <p role="alert" className="rounded-lg bg-red-100 p-3 text-sm text-red-900">
          {state.error}
        </p>
      )}
      {state?.saved && (
        <p role="status" className="rounded-lg bg-green-100 p-3 text-sm text-green-900">
          {state.saved}
        </p>
      )}
      <button type="submit" disabled={pending} className="h-12 rounded-lg bg-brand text-base font-semibold text-white disabled:opacity-60">
        {pending ? "Salvando…" : "Autorizar"}
      </button>
    </form>
  );
}

export function RevokeButton({ email }: { email: string }) {
  const [state, action, pending] = useActionState(revokeAccessAction, null);
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!window.confirm(`Remover o acesso de ${email}?`)) e.preventDefault();
      }}
      className="flex flex-col items-end"
    >
      <input type="hidden" name="email" value={email} />
      <button type="submit" disabled={pending} className="min-h-11 px-2 text-sm text-red-700 underline disabled:opacity-60">
        Remover
      </button>
      {state?.error && (
        <span role="alert" className="text-xs text-red-700">
          {state.error}
        </span>
      )}
    </form>
  );
}
