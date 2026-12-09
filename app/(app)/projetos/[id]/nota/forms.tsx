"use client";

import { startTransition, useActionState, useEffect, useState, type FormEvent } from "react";
import { MAX_CAPTION, MAX_FIGURE_BYTES, type FigurePosition } from "@/lib/notes/figure";
import type { NoteFigureRef } from "@/lib/data/notes";
import { IconPlus } from "@tabler/icons-react";
import { IconPicker } from "@/components/note-icon";
import { Button } from "@/components/ui/button";
import { Field, inputClass, textareaClass } from "@/components/ui/field";
import { Notice } from "@/components/ui/feedback";
import { POSITIONS, POSITION_LABEL, type Position } from "@/lib/votes/position";
import { addArgumentAction, approveAction, saveHeaderAction, updateArgumentAction } from "./actions";

type Ids = { billId: string; versionId: string };

/**
 * Envia sem deixar o React 19 limpar o formulário depois da ação: se o servidor recusar (texto longo
 * demais, rascunho já aprovado), o que a pessoa escreveu continua na tela.
 */
function keepOnSubmit(action: (fd: FormData) => void) {
  return (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(() => action(fd));
  };
}

export function HeaderForm({ ids, shortName, summary, position }: { ids: Ids; shortName: string; summary: string; position: Position }) {
  const [state, action, pending] = useActionState(saveHeaderAction, null);
  return (
    <form onSubmit={keepOnSubmit(action)} className="flex flex-col gap-4">
      <input type="hidden" name="billId" value={ids.billId} />
      <input type="hidden" name="versionId" value={ids.versionId} />
      <Field label="Nome curto" hint="Como o projeto é conhecido. Exemplo: Escala 6x1.">
        <input name="shortName" defaultValue={shortName} maxLength={80} className={inputClass} />
      </Field>
      <Field label="Posição da Fecomércio">
        <select key={position} name="position" defaultValue={position} className={`${inputClass} sm:max-w-72`}>
          {POSITIONS.map((p) => (
            <option key={p} value={p}>
              {POSITION_LABEL[p]}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Resumo" hint="Um parágrafo sobre o que o projeto faz.">
        <textarea name="summary" defaultValue={summary} rows={4} maxLength={4000} className={textareaClass} />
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
  initial?: { icon: string; title: string; body: string; figure?: NoteFigureRef | null };
  submitLabel: string;
}) {
  const [state, action, pending] = useActionState(argId ? updateArgumentAction : addArgumentAction, null);
  const errors = state?.errors ?? {};
  // Depois de incluir, o formulário de novo argumento volta vazio, símbolo inclusive (a chave muda a cada inclusão).
  const key = argId ?? `novo-${state?.n ?? 0}`;
  return (
    <form onSubmit={keepOnSubmit(action)} key={key} className="flex flex-col gap-4">
      <input type="hidden" name="billId" value={ids.billId} />
      <input type="hidden" name="versionId" value={ids.versionId} />
      {argId && <input type="hidden" name="argId" value={argId} />}
      <IconPicker defaultValue={initial?.icon} />
      {errors.icon && <p className="text-[13px] font-medium text-danger">{errors.icon}</p>}
      <Field label="Título do argumento" error={errors.title}>
        <input name="title" defaultValue={initial?.title} maxLength={120} required placeholder="Impacto sobre os preços" className={inputClass} />
      </Field>
      <Field label="Texto" error={errors.body}>
        <textarea name="body" defaultValue={initial?.body} rows={6} maxLength={4000} required className={textareaClass} />
      </Field>
      <FigureFields saved={initial?.figure ?? null} errors={errors} />
      {errors._ && <Notice tone="danger">{errors._}</Notice>}
      {!argId && state?.saved && !pending && <Notice tone="ok">Argumento incluído no fim da lista.</Notice>}
      <Button type="submit" disabled={pending} icon={argId ? undefined : <IconPlus stroke={2} />} className="sm:self-start">
        {pending ? "Salvando…" : submitLabel}
      </Button>
    </form>
  );
}

/** Figura opcional do argumento: arquivo com prévia, legenda, posição e, se já houver, remover. */
function FigureFields({ saved, errors }: { saved: NoteFigureRef | null; errors: Record<string, string> }) {
  const [preview, setPreview] = useState<string | null>(null);
  const [tooBig, setTooBig] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const [remove, setRemove] = useState(false);
  const [position, setPosition] = useState<FigurePosition>(saved?.position ?? "depois");
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);
  const shown = preview ?? (saved && !remove ? `/notas/figuras/${saved.id}` : null);
  return (
    <fieldset className="flex flex-col gap-3 rounded-control border border-line p-3.5">
      <legend className="px-1 text-sm font-medium text-ink">Figura</legend>
      <Field
        label="Figura (opcional)"
        error={tooBig ? "A figura passa de 5 MB." : errors.figure}
        hint="Gráfico, fluxograma ou outra imagem que ajude a entender o argumento. PNG, JPG ou WebP, até 5 MB."
      >
        <input
          type="file"
          name="figure"
          accept="image/png,image/jpeg,image/webp"
          onChange={(e) => {
            const file = e.currentTarget.files?.[0];
            const big = !!file && file.size > MAX_FIGURE_BYTES;
            setTooBig(big);
            if (big) e.currentTarget.value = "";
            setFileName(file && !big ? file.name : null);
            setPreview(file && !big ? URL.createObjectURL(file) : null);
            if (file && !big) setRemove(false);
          }}
          className="peer sr-only"
        />
        {/* Botão próprio: o do navegador muda de idioma conforme a máquina ("Choose File"). */}
        <span className="flex min-w-0 items-center gap-3 peer-focus-visible:[&>span:first-child]:ring-2 peer-focus-visible:[&>span:first-child]:ring-brand">
          <span className="flex min-h-10 shrink-0 cursor-pointer items-center rounded-control border border-line bg-surface px-3 text-sm font-medium text-ink hover:border-brand">
            Escolher imagem
          </span>
          <span className="truncate text-sm text-ink-soft">{fileName ?? (saved && !remove ? "Figura salva" : "Nenhuma imagem escolhida")}</span>
        </span>
      </Field>
      {shown && (
        // eslint-disable-next-line @next/next/no-img-element -- prévia local ou rota autenticada
        <img src={shown} alt="Prévia da figura" className="max-h-48 w-fit max-w-full rounded-control border border-line object-contain" />
      )}
      <Field label="Legenda" error={errors.figureCaption} hint="Aparece abaixo da figura, como “Figura 1 — legenda”.">
        <input name="figureCaption" defaultValue={saved?.caption} maxLength={MAX_CAPTION} className={inputClass} />
      </Field>
      <div role="radiogroup" aria-label="Posição da figura" className="grid grid-cols-2 gap-1.5 sm:max-w-sm">
        {(["antes", "depois"] as const).map((p) => (
          <label
            key={p}
            className={`flex min-h-10 cursor-pointer items-center justify-center rounded-control border px-2 text-[13px] font-medium has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand ${position === p ? "border-brand bg-brand-soft text-brand" : "border-line text-ink-soft hover:border-brand"}`}
          >
            <input type="radio" name="figurePosition" value={p} checked={position === p} onChange={() => setPosition(p)} className="sr-only" />
            {p === "antes" ? "Antes do texto" : "Depois do texto"}
          </label>
        ))}
      </div>
      {saved && (
        <label className="flex min-h-10 items-center gap-2 text-sm text-ink-soft">
          <input type="checkbox" name="figureRemove" value="1" checked={remove} onChange={(e) => setRemove(e.currentTarget.checked)} className="size-4" />
          Remover figura
        </label>
      )}
    </fieldset>
  );
}

export function ApproveForm({ ids, seen }: { ids: Ids; seen: number }) {
  const [state, action, pending] = useActionState(approveAction, null);
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="billId" value={ids.billId} />
      <input type="hidden" name="versionId" value={ids.versionId} />
      <input type="hidden" name="seen" value={seen} />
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
