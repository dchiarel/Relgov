"use client";

import { useActionState } from "react";
import { loginAction } from "@/app/auth/actions";
import { Button } from "@/components/ui/button";
import { Field, inputClass } from "@/components/ui/field";
import { Notice } from "@/components/ui/feedback";

export function LoginForm() {
  const [state, action, pending] = useActionState(loginAction, null);
  return (
    <form action={action} className="flex flex-col gap-4">
      <Field label="E-mail">
        <input name="email" type="email" required autoComplete="username" inputMode="email" defaultValue={state?.email} key={state?.email} className={inputClass} />
      </Field>
      <Field label="Senha">
        <input name="password" type="password" required autoComplete="current-password" className={inputClass} />
      </Field>
      {state?.error && <Notice tone="danger">{state.error}</Notice>}
      <Button type="submit" size="lg" disabled={pending} className="mt-1 w-full">
        {pending ? "Entrando…" : "Entrar"}
      </Button>
      <p className="text-[13px] text-ink-faint">Esqueceu a senha? Peça a um administrador para redefini-la.</p>
    </form>
  );
}
