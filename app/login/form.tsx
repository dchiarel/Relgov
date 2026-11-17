"use client";

import { useActionState } from "react";
import { loginAction } from "@/app/auth/actions";

const field = "h-12 rounded-lg border border-slate-300 bg-white px-3 text-base";

export function LoginForm() {
  const [state, action, pending] = useActionState(loginAction, null);
  return (
    <form action={action} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1 text-sm font-medium">
        E-mail
        <input name="email" type="email" required autoComplete="username" inputMode="email" defaultValue={state?.email} key={state?.email} className={field} />
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium">
        Senha
        <input name="password" type="password" required autoComplete="current-password" className={field} />
      </label>
      {state?.error && (
        <p role="alert" className="rounded-lg bg-red-100 p-3 text-sm text-red-900">
          {state.error}
        </p>
      )}
      <button type="submit" disabled={pending} className="h-12 rounded-lg bg-brand text-base font-semibold text-white disabled:opacity-60">
        {pending ? "Entrando…" : "Entrar"}
      </button>
      <p className="text-xs text-slate-500">Esqueceu a senha? Peça a um administrador para redefini-la.</p>
    </form>
  );
}
