"use client";

import { useActionState, useState } from "react";
import { IconChevronDown, IconSparkles } from "@tabler/icons-react";
import type { Role } from "@/lib/auth/types";
import { Button } from "@/components/ui/button";
import { Field, inputClass } from "@/components/ui/field";
import { Notice } from "@/components/ui/feedback";
import { createAccessAction, resetPasswordAction, revokeAccessAction, setRoleAction, type AccessState } from "./actions";

function Feedback({ state }: { state: AccessState }) {
  if (state?.error) return <Notice tone="danger">{state.error}</Notice>;
  if (state?.saved) return <Notice tone="ok">{state.saved}</Notice>;
  return null;
}

/** Sugere uma senha provisória fácil de ditar: três palavras e dois dígitos. */
function suggestPassword(): string {
  const words = ["pauta", "plenario", "relator", "emenda", "comissao", "sessao", "parecer", "votacao", "tribuna", "projeto", "mandato", "bancada"];
  const pick = () => words[crypto.getRandomValues(new Uint32Array(1))[0] % words.length];
  const n = 10 + (crypto.getRandomValues(new Uint32Array(1))[0] % 90);
  return `${pick()}-${pick()}-${pick()}-${n}`;
}

function TempPasswordInput({ label }: { label: string }) {
  const [temp, setTemp] = useState("");
  return (
    <Field label={label} hint="Passe à pessoa pessoalmente ou por telefone. Ela troca no primeiro acesso.">
      <div className="flex gap-2">
        <input
          name="tempPassword"
          required
          minLength={10}
          value={temp}
          onChange={(e) => setTemp(e.target.value)}
          autoComplete="off"
          spellCheck={false}
          className={`${inputClass} min-w-0 flex-1 font-mono text-sm`}
        />
        <Button type="button" variant="secondary" onClick={() => setTemp(suggestPassword())} icon={<IconSparkles stroke={1.75} />}>
          Sugerir
        </Button>
      </div>
    </Field>
  );
}

export function CreateAccessForm() {
  const [state, action, pending] = useActionState(createAccessAction, null);
  return (
    <form action={action} key={JSON.stringify(state?.values ?? {})} className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nome">
          <input name="name" required autoComplete="off" defaultValue={state?.values?.name} className={inputClass} />
        </Field>
        <Field label="E-mail">
          <input name="email" type="email" required inputMode="email" autoComplete="off" defaultValue={state?.values?.email} className={inputClass} />
        </Field>
      </div>
      <Field label="Perfil">
        <select name="role" defaultValue={state?.values?.role ?? "team"} className={`${inputClass} sm:max-w-64`}>
          <option value="team">Equipe</option>
          <option value="admin">Administrador</option>
        </select>
      </Field>
      <TempPasswordInput label="Senha provisória" />
      <Feedback state={state} />
      <Button type="submit" disabled={pending} className="sm:self-start">
        {pending ? "Salvando…" : "Cadastrar"}
      </Button>
    </form>
  );
}

export function PersonActions({ email, role }: { email: string; role: Role }) {
  const [roleState, roleAction] = useActionState(setRoleAction, null);
  const [resetState, resetAction, resetting] = useActionState(resetPasswordAction, null);
  const [revokeState, revokeAction] = useActionState(revokeAccessAction, null);
  return (
    <details className="group mt-2">
      <summary className="flex min-h-10 w-fit cursor-pointer items-center gap-1 rounded-control text-sm font-medium text-brand">
        Gerenciar
        <IconChevronDown className="size-4 transition-transform duration-200 group-open:rotate-180" stroke={2} />
      </summary>
      <div className="mt-2 flex flex-col gap-5 rounded-control border border-line bg-canvas p-4">
        <form action={roleAction} className="flex flex-col gap-2">
          <input type="hidden" name="email" value={email} />
          <Field label="Perfil">
            <div className="flex gap-2">
              <select name="role" defaultValue={role} className={`${inputClass} flex-1`}>
                <option value="team">Equipe</option>
                <option value="admin">Administrador</option>
              </select>
              <Button type="submit" variant="secondary">
                Salvar
              </Button>
            </div>
          </Field>
          <Feedback state={roleState} />
        </form>

        <form action={resetAction} className="flex flex-col gap-2 border-t border-line pt-4">
          <input type="hidden" name="email" value={email} />
          <TempPasswordInput label="Nova senha provisória" />
          <Button type="submit" variant="secondary" disabled={resetting} className="sm:self-start">
            Redefinir senha
          </Button>
          <Feedback state={resetState} />
        </form>

        <form
          action={revokeAction}
          onSubmit={(e) => {
            if (!window.confirm(`Remover o acesso de ${email}?`)) e.preventDefault();
          }}
          className="flex flex-col gap-2 border-t border-line pt-4"
        >
          <input type="hidden" name="email" value={email} />
          <Button type="submit" variant="danger" size="sm" className="self-start">
            Remover acesso
          </Button>
          <Feedback state={revokeState} />
        </form>
      </div>
    </details>
  );
}
