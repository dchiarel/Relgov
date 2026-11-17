"use client";

import { useId, useState } from "react";
import { NOTE_ICON_GROUPS, NOTE_ICON_LABEL, DEFAULT_NOTE_ICON } from "@/lib/notes/icons";
import { NOTE_ICON_COMPONENTS } from "@/lib/notes/icon-components";

/** Símbolo de um argumento. Chave desconhecida cai no símbolo padrão. */
export function NoteIcon({ name, className = "size-5", stroke = 1.6 }: { name: string; className?: string; stroke?: number }) {
  const Ico = NOTE_ICON_COMPONENTS[name] ?? NOTE_ICON_COMPONENTS[DEFAULT_NOTE_ICON];
  return <Ico className={className} stroke={stroke} aria-hidden />;
}

/** Galeria de símbolos: grade de botões de escolha única, agrupada por tema. */
export function IconPicker({ name = "icon", defaultValue = DEFAULT_NOTE_ICON }: { name?: string; defaultValue?: string }) {
  const [value, setValue] = useState(defaultValue);
  const id = useId();
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-1.5 text-sm font-medium text-ink">Símbolo</legend>
      <input type="hidden" name={name} value={value} />
      {NOTE_ICON_GROUPS.map((g) => (
        <div key={g.label} className="flex flex-col gap-1.5">
          <span id={`${id}-${g.label}`} className="text-xs font-medium text-ink-faint">
            {g.label}
          </span>
          <div role="group" aria-labelledby={`${id}-${g.label}`} className="flex flex-wrap gap-1.5">
            {g.icons.map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={value === key}
                aria-label={NOTE_ICON_LABEL[key] ?? key}
                title={NOTE_ICON_LABEL[key] ?? key}
                onClick={() => setValue(key)}
                className="flex size-11 items-center justify-center rounded-control border border-line bg-surface text-ink-soft transition-colors hover:border-line-strong hover:text-ink aria-pressed:border-brand aria-pressed:bg-brand-soft aria-pressed:text-brand"
              >
                <NoteIcon name={key} className="size-[22px]" />
              </button>
            ))}
          </div>
        </div>
      ))}
    </fieldset>
  );
}
