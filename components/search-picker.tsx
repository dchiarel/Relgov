"use client";

import { useId, useMemo, useState } from "react";

export type PickerItem = { id: string; label: string; sub?: string };

export const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

/**
 * Campo de busca que acrescenta itens a uma seleção.
 * Vazio, mostra as sugestões (recentes); digitando, filtra sem diferenciar acento.
 */
export function SearchPicker({
  label,
  placeholder,
  items,
  suggestedIds,
  selectedIds,
  onAdd,
  error,
}: {
  label: string;
  placeholder: string;
  items: PickerItem[];
  suggestedIds: string[];
  selectedIds: string[];
  onAdd: (id: string) => void;
  error?: string;
}) {
  const inputId = useId();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const indexed = useMemo(() => items.map((it) => ({ it, key: fold(`${it.label} ${it.sub ?? ""}`) })), [items]);

  const selected = new Set(selectedIds);
  const q = fold(query.trim());
  const matches = q
    ? indexed
        .filter((x) => !selected.has(x.it.id) && q.split(/\s+/).every((word) => x.key.includes(word)))
        .slice(0, 8)
        .map((x) => x.it)
    : suggestedIds
        .filter((id) => !selected.has(id))
        .map((id) => items.find((it) => it.id === id))
        .filter((it): it is PickerItem => !!it)
        .slice(0, 6);

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={inputId} className="text-sm font-medium">
        {label}
      </label>
      <input
        id={inputId}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        placeholder={placeholder}
        autoComplete="off"
        aria-invalid={error ? true : undefined}
        className="h-12 rounded-lg border border-slate-300 bg-white px-3 text-base"
      />
      {open && matches.length > 0 && (
        <ul className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
          {!q && <li className="px-3 pt-2 text-xs text-slate-500">Recentes</li>}
          {matches.map((it) => (
            <li key={it.id}>
              <button
                type="button"
                onClick={() => {
                  onAdd(it.id);
                  setQuery("");
                  setOpen(false);
                }}
                className="flex min-h-12 w-full flex-col items-start justify-center px-3 py-2 text-left active:bg-slate-100"
              >
                <span className="text-sm font-medium">{it.label}</span>
                {it.sub && <span className="line-clamp-1 text-xs text-slate-500">{it.sub}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      {open && q && matches.length === 0 && <p className="px-1 text-xs text-slate-500">Nada encontrado.</p>}
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
