"use client";

import { useActionState } from "react";
import { changePasswordAction } from "@/app/auth/actions";

const field = "h-12 rounded-lg border border-slate-300 bg-white px-3 text-base";

export function ChangePasswordForm({ email }: { email: string }) {
  const [state, action, pending] = useActionState(changePasswordAction, null);
  return (
    <form action={action} className="flex flex-col gap-4">
      {/* Ajuda o gerenciador de senhas do celular a guardar a senha nova para o e-mail certo. */}
      <input type="email" name="username" value={email} autoComplete="username" readOnly hidden />
      <label className="flex flex-col gap-1 text-sm font-medium">
        Senha atual
        <input name="current" type="password" required autoComplete="current-password" className={field} />
      </label>
      <div className="flex flex-col gap-1">
        <label className="flex flex-col gap-1 text-sm font-medium">
          Senha nova
          <input name="next" type="password" required minLength={10} autoComplete="new-password" aria-describedby="dica-senha" className={field} />
        </label>
        <p id="dica-senha" className="text-xs text-slate-500">
          Pelo menos 10 caracteres. Uma frase curta é fácil de lembrar e segura.
        </p>
      </div>
      <label className="flex flex-col gap-1 text-sm font-medium">
        Repita a senha nova
        <input name="confirm" type="password" required minLength={10} autoComplete="new-password" className={field} />
      </label>
      {state?.error && (
        <p role="alert" className="rounded-lg bg-red-100 p-3 text-sm text-red-900">
          {state.error}
        </p>
      )}
      <button type="submit" disabled={pending} className="h-12 rounded-lg bg-brand text-base font-semibold text-white disabled:opacity-60">
        {pending ? "Salvando…" : "Salvar senha nova"}
      </button>
    </form>
  );
}
