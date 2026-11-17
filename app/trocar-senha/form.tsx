"use client";

import { useActionState } from "react";
import { changePasswordAction } from "@/app/auth/actions";
import { Button } from "@/components/ui/button";
import { Field, inputClass } from "@/components/ui/field";
import { Notice } from "@/components/ui/feedback";

export function ChangePasswordForm({ email }: { email: string }) {
  const [state, action, pending] = useActionState(changePasswordAction, null);
  return (
    <form action={action} className="flex flex-col gap-4">
      {/* Ajuda o gerenciador de senhas do celular a guardar a senha nova para o e-mail certo. */}
      <input type="email" name="username" value={email} autoComplete="username" readOnly hidden />
      <Field label="Senha atual">
        <input name="current" type="password" required autoComplete="current-password" className={inputClass} />
      </Field>
      <Field label="Senha nova" hintId="dica-senha" hint="Pelo menos 10 caracteres. Uma frase curta é fácil de lembrar e segura.">
        <input name="next" type="password" required minLength={10} autoComplete="new-password" aria-describedby="dica-senha" className={inputClass} />
      </Field>
      <Field label="Repita a senha nova">
        <input name="confirm" type="password" required minLength={10} autoComplete="new-password" className={inputClass} />
      </Field>
      {state?.error && <Notice tone="danger">{state.error}</Notice>}
      <Button type="submit" size="lg" disabled={pending} className="mt-1 w-full">
        {pending ? "Salvando…" : "Salvar senha nova"}
      </Button>
    </form>
  );
}
