"use client";

import { useActionState, useState } from "react";
import { IconPlus } from "@tabler/icons-react";
import { IconPicker } from "@/components/note-icon";
import { Button } from "@/components/ui/button";
import { Field, inputClass, textareaClass } from "@/components/ui/field";
import { Notice } from "@/components/ui/feedback";
import { POSITIONS, POSITION_LABEL, type Position } from "@/lib/votes/position";
import { addArgumentAction, approveAction, saveHeaderAction, updateArgumentAction } from "./actions";

type Ids = { billId: string; versionId: string };

export function HeaderForm({ ids, shortName, summary, position }: { ids: Ids; shortName: string; summary: string; position: Position }) {
  const [state, action, pending] = useActionState(saveHeaderAction, null);
  // O React 19 limpa o formulário depois da ação; o select volta à opção marcada como padrão. Remontar
  // o select a cada gravação (chave n) faz o padrão ser a posição escolhida.
  const [pos, setPos] = useState<Position>(position);
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="billId" value={ids.billId} />
      <input type="hidden" name="versionId" value={ids.versionId} />
      <Field label="Nome curto" hint="Como o projeto é conhecido. Exemplo: Escala 6x1.">
        <input name="shortName" defaultValue={shortName} maxLength={80} className={inputClass} />
      </Field>
      <Field label="Posição da Fecomércio">
        <select key={state?.n ?? 0} name="position" defaultValue={pos} onChange={(e) => setPos(e.target.value as Position)} className={`${inputClass} sm:max-w-72`}>
          {POSITIONS.map((p) => (
            <option key={p} value={p}>
              {POSITION_LABEL[p]}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Resumo" hint="Um parágrafo sobre o que o projeto faz.">
        <textarea name="summary" defaultValue={summary} rows={4} className={textareaClass} />
      </Field>
      {state?.errors?._ && <Notice tone="danger">{state.errors._}</Notice>}
      {state?.saved && !pending && <Notice tone="ok">Cabeçalho salvo.</Notice>}
      <Button type="submit" variant="secondary" disabled={pending} className="sm:self-start">
        {pending ? "Salvando…" : "Salvar cabeçalho"}
      </Button>
    </form>
  );
}

/** Formulário de argumento: novo (sem argId) ou edição de um existente. */
export function ArgumentForm({
  ids,
  argId,
  initial,
  submitLabel,
}: {
  ids: Ids;
  argId?: string;
  initial?: { icon: string; title: string; body: string };
  submitLabel: string;
}) {
  const [state, action, pending] = useActionState(argId ? updateArgumentAction : addArgumentAction, null);
  const errors = state?.errors ?? {};
  // Depois de incluir, o formulário de novo argumento volta vazio, símbolo inclusive (a chave muda a cada inclusão).
  const key = argId ?? `novo-${state?.n ?? 0}`;
  return (
    <form action={action} key={key} className="flex flex-col gap-4">
      <input type="hidden" name="billId" value={ids.billId} />
      <input type="hidden" name="versionId" value={ids.versionId} />
      {argId && <input type="hidden" name="argId" value={argId} />}
      <IconPicker defaultValue={initial?.icon} />
      {errors.icon && <p className="text-[13px] font-medium text-danger">{errors.icon}</p>}
      <Field label="Título do argumento" error={errors.title}>
        <input name="title" defaultValue={initial?.title} maxLength={120} placeholder="Impacto sobre os preços" className={inputClass} />
      </Field>
      <Field label="Texto" error={errors.body}>
        <textarea name="body" defaultValue={initial?.body} rows={6} className={textareaClass} />
      </Field>
      {errors._ && <Notice tone="danger">{errors._}</Notice>}
      {!argId && state?.saved && !pending && <Notice tone="ok">Argumento incluído no fim da lista.</Notice>}
      <Button type="submit" disabled={pending} icon={argId ? undefined : <IconPlus stroke={2} />} className="sm:self-start">
        {pending ? "Salvando…" : submitLabel}
      </Button>
    </form>
  );
}

export function ApproveForm({ ids }: { ids: Ids }) {
  const [state, action, pending] = useActionState(approveAction, null);
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="billId" value={ids.billId} />
      <input type="hidden" name="versionId" value={ids.versionId} />
      {state?.list && (
        <Notice tone="warn" title="Ainda não dá para aprovar:">
          <ul className="mt-1 list-disc pl-4">
            {state.list.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </Notice>
      )}
      <Button type="submit" disabled={pending} className="sm:self-start">
        {pending ? "Aprovando…" : "Aprovar nota"}
      </Button>
    </form>
  );
}
