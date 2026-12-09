"use client";

import { useActionState, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Field, inputClass, textareaClass } from "@/components/ui/field";
import { Notice } from "@/components/ui/feedback";
import { saveTemplateAction } from "../actions";
import { CHANNEL_OPTIONS, FIELD_LABEL, type FieldName } from "../fields";

type Initial = { id: string; name: string; subject: string; body: string; channels: string[] };

/** Editor de modelo livre. A lista de campos insere {{campo}} onde está o cursor (no assunto ou no texto). */
export function TemplateEditor({ initial }: { initial: Initial }) {
  const [state, action, pending] = useActionState(saveTemplateAction, null);
  const subjectRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const lastRef = useRef<"subject" | "body">("body");
  const v = state?.values ?? initial;
  const e = state?.errors ?? {};

  function insert(field: FieldName) {
    const el = lastRef.current === "subject" ? subjectRef.current : bodyRef.current;
    if (!el) return;
    const token = `{{${field}}}`;
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? start;
    el.focus();
    el.setRangeText(token, start, end, "end");
  }

  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="id" value={initial.id} />
      {e.form && <Notice tone="danger">{e.form}</Notice>}

      <Field label="Nome" error={e.name}>
        <input name="name" defaultValue={v.name} required maxLength={120} className={inputClass} aria-invalid={!!e.name} />
      </Field>

      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-sm font-medium text-ink">Canais</legend>
        <div className="flex flex-wrap gap-x-5 gap-y-1">
          {CHANNEL_OPTIONS.map((c) => (
            <label key={c.value} className="flex h-11 items-center gap-2 text-[15px] text-ink">
              <input type="checkbox" name="channels" value={c.value} defaultChecked={v.channels.includes(c.value)} className="size-[18px] accent-brand" />
              {c.label}
            </label>
          ))}
        </div>
        {e.channels && (
          <p role="alert" className="text-[13px] font-medium text-danger">
            {e.channels}
          </p>
        )}
      </fieldset>

      <Field label="Assunto do e-mail" hint="Só no e-mail. Pode levar campos." hintId="assunto-dica" error={e.subject}>
        <input
          ref={subjectRef}
          name="subject"
          defaultValue={v.subject}
          maxLength={200}
          onFocus={() => (lastRef.current = "subject")}
          className={inputClass}
          aria-describedby="assunto-dica"
          aria-invalid={!!e.subject}
        />
      </Field>

      <Field label="Texto" error={e.body}>
        <textarea
          ref={bodyRef}
          name="body"
          defaultValue={v.body}
          rows={12}
          maxLength={4000}
          onFocus={() => (lastRef.current = "body")}
          className={`${textareaClass} min-h-64`}
          aria-invalid={!!e.body}
        />
      </Field>

      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium text-ink">Inserir campo</p>
        <p className="text-[13px] text-ink-faint">Toque num campo para colocá-lo onde está o cursor. Na hora do envio, ele vira o dado de cada empresa e do projeto.</p>
        <ul className="flex flex-wrap gap-2">
          {(Object.keys(FIELD_LABEL) as FieldName[]).map((f) => (
            <li key={f}>
              <button
                type="button"
                // Sem roubar o foco: o cursor continua no campo em que estava.
                onMouseDown={(ev) => ev.preventDefault()}
                onClick={() => insert(f)}
                className="flex h-11 items-center rounded-control border border-line-strong bg-surface px-3 text-sm text-ink transition-colors hover:border-brand hover:text-brand"
              >
                {FIELD_LABEL[f]}
              </button>
            </li>
          ))}
        </ul>
      </div>

      <Button type="submit" disabled={pending} className="sm:self-start">
        {pending ? "Salvando…" : "Salvar modelo"}
      </Button>
    </form>
  );
}
