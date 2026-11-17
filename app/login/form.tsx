"use client";

import { useActionState } from "react";
import { requestLoginAction } from "./actions";

export function LoginForm() {
  const [state, action, pending] = useActionState(requestLoginAction, null);
  return (
    <form action={action} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1 text-sm font-medium">
        E-mail
        <input
          name="email"
          type="email"
          required
          autoComplete="email"
          inputMode="email"
          className="h-12 rounded-lg border border-slate-300 bg-white px-3 text-base"
        />
      </label>
      <button
        type="submit"
        disabled={pending}
        className="h-12 rounded-lg bg-brand text-base font-semibold text-white disabled:opacity-60"
      >
        {pending ? "Enviando…" : "Receber link de acesso"}
      </button>
      {state && (
        <p role="status" className="rounded-lg bg-slate-100 p-3 text-sm">
          {state.message}
        </p>
      )}
    </form>
  );
}
