"use client";

import { useActionState, useState } from "react";
import type { Role } from "@/lib/auth/types";
import { createAccessAction, resetPasswordAction, revokeAccessAction, setRoleAction, type AccessState } from "./actions";

const field = "h-12 rounded-lg border border-slate-300 bg-white px-3 text-base";

function Feedback({ state }: { state: AccessState }) {
  if (state?.error)
    return (
      <p role="alert" className="rounded-lg bg-red-100 p-3 text-sm text-red-900">
        {state.error}
      </p>
    );
  if (state?.saved)
    return (
      <p role="status" className="rounded-lg bg-green-100 p-3 text-sm text-green-900">
        {state.saved}
      </p>
    );
  return null;
}

/** Sugere uma senha provisória fácil de ditar: três palavras e dois dígitos. */
function suggestPassword(): string {
  const words = ["pauta", "plenario", "relator", "emenda", "comissao", "sessao", "parecer", "votacao", "tribuna", "projeto", "mandato", "bancada"];
  const pick = () => words[crypto.getRandomValues(new Uint32Array(1))[0] % words.length];
  const n = 10 + (crypto.getRandomValues(new Uint32Array(1))[0] % 90);
  return `${pick()}-${pick()}-${pick()}-${n}`;
}

export function CreateAccessForm() {
  const [state, action, pending] = useActionState(createAccessAction, null);
  const [temp, setTemp] = useState("");
  return (
    <form action={action} key={JSON.stringify(state?.values ?? {})} className="flex flex-col gap-3 rounded-lg bg-white p-4 shadow-sm">
      <h2 className="text-base font-semibold">Cadastrar pessoa</h2>
      <label className="flex flex-col gap-1 text-sm font-medium">
        Nome
        <input name="name" required autoComplete="off" defaultValue={state?.values?.name} className={field} />
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium">
        E-mail
        <input name="email" type="email" required inputMode="email" autoComplete="off" defaultValue={state?.values?.email} className={field} />
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium">
        Perfil
        <select name="role" defaultValue={state?.values?.role ?? "team"} className={field}>
          <option value="team">Equipe</option>
          <option value="admin">Administrador</option>
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium">
        Senha provisória
        <div className="flex gap-2">
          <input
            name="tempPassword"
            required
            minLength={10}
            value={temp}
            onChange={(e) => setTemp(e.target.value)}
            autoComplete="off"
            className={`${field} min-w-0 flex-1 font-mono`}
          />
          <button type="button" onClick={() => setTemp(suggestPassword())} className="h-12 shrink-0 rounded-lg border border-slate-300 px-3 text-sm">
            Sugerir
          </button>
        </div>
        <span className="text-xs font-normal text-slate-500">Passe à pessoa pessoalmente ou por telefone. Ela troca no primeiro acesso.</span>
      </label>
      <Feedback state={state} />
      <button type="submit" disabled={pending} className="h-12 rounded-lg bg-brand text-base font-semibold text-white disabled:opacity-60">
        {pending ? "Salvando…" : "Cadastrar"}
      </button>
    </form>
  );
}

export function PersonActions({ email, role }: { email: string; role: Role }) {
  const [roleState, roleAction] = useActionState(setRoleAction, null);
  const [resetState, resetAction, resetting] = useActionState(resetPasswordAction, null);
  const [revokeState, revokeAction] = useActionState(revokeAccessAction, null);
  const [temp, setTemp] = useState("");
  return (
    <details className="mt-2">
      <summary className="flex min-h-11 cursor-pointer items-center text-sm text-brand">Gerenciar</summary>
      <div className="flex flex-col gap-4 pt-2">
        <form action={roleAction} className="flex items-end gap-2">
          <input type="hidden" name="email" value={email} />
          <label className="flex flex-1 flex-col gap-1 text-sm font-medium">
            Perfil
            <select name="role" defaultValue={role} className={field}>
              <option value="team">Equipe</option>
              <option value="admin">Administrador</option>
            </select>
          </label>
          <button type="submit" className="h-12 rounded-lg border border-slate-300 px-4 text-sm">
            Salvar
          </button>
        </form>
        <Feedback state={roleState} />

        <form action={resetAction} className="flex flex-col gap-2">
          <input type="hidden" name="email" value={email} />
          <label className="flex flex-col gap-1 text-sm font-medium">
            Nova senha provisória
            <div className="flex gap-2">
              <input
                name="tempPassword"
                required
                minLength={10}
                value={temp}
                onChange={(e) => setTemp(e.target.value)}
                autoComplete="off"
                className={`${field} min-w-0 flex-1 font-mono`}
              />
              <button type="button" onClick={() => setTemp(suggestPassword())} className="h-12 shrink-0 rounded-lg border border-slate-300 px-3 text-sm">
                Sugerir
              </button>
            </div>
          </label>
          <button type="submit" disabled={resetting} className="h-12 rounded-lg border border-slate-300 text-sm font-medium disabled:opacity-60">
            Redefinir senha
          </button>
        </form>
        <Feedback state={resetState} />

        <form
          action={revokeAction}
          onSubmit={(e) => {
            if (!window.confirm(`Remover o acesso de ${email}?`)) e.preventDefault();
          }}
        >
          <input type="hidden" name="email" value={email} />
          <button type="submit" className="min-h-11 text-sm text-red-700 underline">
            Remover acesso
          </button>
        </form>
        <Feedback state={revokeState} />
      </div>
    </details>
  );
}
