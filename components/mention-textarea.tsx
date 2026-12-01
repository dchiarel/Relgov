"use client";

import { useId, useMemo, useRef, useState } from "react";
import { textareaClass } from "@/components/ui/field";
import { LegislatorAvatar } from "@/components/legislator-avatar";
import { fold } from "@/components/search-picker";

export type MentionCandidate = { id: string; label: string; sub?: string; avatar?: boolean; kind?: string };

type Trigger = { start: number; end: number; query: string };

/** "@termo" logo antes do cursor: começa no início ou depois de espaço; até 4 palavras, sem quebra de linha. */
function findTrigger(text: string, caret: number): Trigger | null {
  const before = text.slice(0, caret);
  const at = before.lastIndexOf("@");
  if (at < 0) return null;
  if (at > 0 && !/\s/.test(before[at - 1])) return null;
  const query = before.slice(at + 1);
  if (query.length > 40 || /[\n@]/.test(query) || /\s{2,}/.test(query) || query.split(" ").length > 4) return null;
  return { start: at, end: caret, query };
}

/**
 * Texto com menção: digitar "@" abre a lista de pessoas, filtrada pelo que vem depois (sem acento).
 * Setas, Enter ou Tab escolhem; Esc fecha. Escolher troca "@termo" por "@Nome " e avisa `onMention`.
 * A lista abre acima do campo, para não ficar sob o teclado do celular.
 */
export function MentionTextarea({
  name,
  label,
  candidates,
  onMention,
  defaultValue = "",
  maxLength,
  rows = 5,
  placeholder,
  hint,
  error,
  required,
  onValueChange,
}: {
  name: string;
  label: string;
  candidates: MentionCandidate[];
  onMention?: (id: string) => void;
  defaultValue?: string;
  maxLength: number;
  rows?: number;
  placeholder?: string;
  hint?: string;
  error?: string;
  required?: boolean;
  onValueChange?: (value: string) => void;
}) {
  const fieldId = useId();
  const listId = useId();
  const hintId = useId();
  const ref = useRef<HTMLTextAreaElement>(null);
  const [value, setValue] = useState(defaultValue);
  const [trigger, setTrigger] = useState<Trigger | null>(null);
  const [active, setActive] = useState(0);
  const indexed = useMemo(() => candidates.map((c) => ({ c, key: fold(`${c.label} ${c.sub ?? ""}`) })), [candidates]);

  const words = trigger ? fold(trigger.query.trim()).split(/\s+/).filter(Boolean) : [];
  const matches = trigger ? indexed.filter((x) => words.every((w) => x.key.includes(w))).slice(0, 6).map((x) => x.c) : [];
  const open = trigger !== null && matches.length > 0;

  const update = (text: string, caret: number) => {
    setValue(text);
    onValueChange?.(text);
    const t = findTrigger(text, caret);
    setTrigger(t);
    if (t?.query !== trigger?.query) setActive(0);
  };

  const choose = (c: MentionCandidate) => {
    if (!trigger) return;
    const insert = `@${c.label} `;
    const next = value.slice(0, trigger.start) + insert + value.slice(trigger.end);
    const caret = trigger.start + insert.length;
    setValue(next);
    onValueChange?.(next);
    setTrigger(null);
    onMention?.(c.id);
    requestAnimationFrame(() => {
      const el = ref.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(caret, caret);
    });
  };

  const optionId = (i: number) => `${listId}-${i}`;

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={fieldId} className="text-sm font-medium text-ink">
        {label}
      </label>
      <div className="relative">
        {open && (
          <ul
            id={listId}
            role="listbox"
            aria-label="Pessoas"
            className="absolute bottom-full left-0 z-20 mb-1.5 max-h-72 w-full overflow-y-auto rounded-control border border-line bg-surface shadow-raised sm:w-96"
          >
            {matches.map((c, i) => (
              <li
                key={c.id}
                id={optionId(i)}
                role="option"
                aria-selected={i === active}
                // mousedown para não tirar o foco do campo antes de escolher
                onMouseDown={(e) => {
                  e.preventDefault();
                  choose(c);
                }}
                onMouseEnter={() => setActive(i)}
                className={`flex min-h-12 cursor-pointer items-center gap-3 px-3 py-2 ${i === active ? "bg-brand-soft" : ""}`}
              >
                <LegislatorAvatar id={c.id} name={c.label} size={32} photo={c.kind !== "stakeholder" && c.kind !== "colleague" && !!c.avatar} />
                <span className="flex min-w-0 flex-col">
                  <span className="text-sm font-medium text-ink">{c.label}</span>
                  {c.sub && <span className="line-clamp-1 text-[13px] text-ink-faint">{c.sub}</span>}
                </span>
              </li>
            ))}
          </ul>
        )}
        <textarea
          ref={ref}
          id={fieldId}
          name={name}
          value={value}
          rows={rows}
          maxLength={maxLength}
          required={required}
          placeholder={placeholder}
          aria-invalid={error ? true : undefined}
          aria-describedby={hint ? hintId : undefined}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-activedescendant={open ? optionId(active) : undefined}
          onChange={(e) => update(e.target.value, e.target.selectionStart)}
          onSelect={(e) => {
            const el = e.currentTarget;
            setTrigger(findTrigger(el.value, el.selectionStart));
          }}
          onBlur={() => setTrigger(null)}
          onKeyDown={(e) => {
            if (!open) return;
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((a) => (a + 1) % matches.length);
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => (a - 1 + matches.length) % matches.length);
            } else if (e.key === "Enter" || e.key === "Tab") {
              e.preventDefault();
              choose(matches[Math.min(active, matches.length - 1)]);
            } else if (e.key === "Escape") {
              e.preventDefault();
              setTrigger(null);
            }
          }}
          className={textareaClass}
        />
      </div>
      {hint && (
        <p id={hintId} className="text-[13px] leading-snug text-ink-faint">
          {hint}
        </p>
      )}
      {error && (
        <p role="alert" className="text-[13px] font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
