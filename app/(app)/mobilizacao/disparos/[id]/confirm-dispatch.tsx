"use client";

import { useActionState } from "react";
import { IconArrowLeft, IconSend } from "@tabler/icons-react";
import { Button, ButtonLink } from "@/components/ui/button";
import { Notice } from "@/components/ui/feedback";
import { confirmDispatchAction } from "../actions";

/** "Confirmar envio" (primário) e "Voltar"; os erros da última conferência aparecem aqui. */
export function ConfirmDispatch({ id, fingerprint, blocked }: { id: string; fingerprint: string; blocked: boolean }) {
  const [state, action, pending] = useActionState(confirmDispatchAction, null);
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="id" value={id} />
      {/* O que foi revisto nesta tela: se o rascunho mudar antes do clique, nada sai. */}
      <input type="hidden" name="revisado" value={fingerprint} />
      {state?.errors.length ? (
        <Notice tone="danger" title="O disparo não foi enviado">
          <ul className="list-disc pl-4">
            {state.errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </Notice>
      ) : null}
      <div className="flex flex-col gap-2 sm:flex-row-reverse sm:justify-start">
        <Button type="submit" size="lg" disabled={pending || blocked} icon={<IconSend stroke={1.75} />}>
          {pending ? "Enviando…" : "Confirmar envio"}
        </Button>
        <ButtonLink href={`/mobilizacao/disparos/novo?rascunho=${id}`} variant="secondary" size="lg" icon={<IconArrowLeft stroke={1.75} />}>
          Voltar
        </ButtonLink>
      </div>
    </form>
  );
}
