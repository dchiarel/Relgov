"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { IconSearch } from "@tabler/icons-react";
import { inputClass } from "@/components/ui/field";
import { LegislatorAvatar } from "@/components/legislator-avatar";

/** `avatar`: parlamentar, mostra a foto oficial ao lado do nome. */
export type PickerItem = { id: string; label: string; sub?: string; avatar?: boolean };

export const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

/** Busca de projeto no servidor (os ~2.300 acompanhados não vão para o celular). */
export async function searchBills(q: string, signal?: AbortSignal): Promise<PickerItem[]> {
  const r = await fetch(`/api/projetos/opcoes?q=${encodeURIComponent(q)}`, { signal });
  if (!r.ok) throw new Error(`busca de projeto: ${r.status}`);
  return r.json();
}

/**
 * Campo de busca que acrescenta itens a uma seleção.
 * Vazio, mostra as sugestões (recentes); digitando, filtra sem diferenciar acento.
 * Com `search`, quem filtra é o servidor: `items` traz só as sugestões e o que já foi escolhido.
 */
export function SearchPicker({
  label,
  placeholder,
  items,
  suggestedIds,
  selectedIds,
  onAdd,
  error,
  search,
}: {
  label: string;
  placeholder: string;
  items: PickerItem[];
  suggestedIds: string[];
  selectedIds: string[];
  onAdd: (id: string, item: PickerItem) => void;
  error?: string;
  search?: (q: string, signal?: AbortSignal) => Promise<PickerItem[]>;
}) {
  const inputId = useId();
  const listId = useId();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const indexed = useMemo(() => items.map((it) => ({ it, key: fold(`${it.label} ${it.sub ?? ""}`) })), [items]);

  const selected = new Set(selectedIds);
  const q = fold(query.trim());
  const remote = useRemote(search, query.trim());
  const matches = q
    ? search
      ? (remote.items ?? []).filter((it) => !selected.has(it.id)).slice(0, 8)
      : indexed
        .filter((x) => !selected.has(x.it.id) && q.split(/\s+/).every((word) => x.key.includes(word)))
        .slice(0, 8)
        .map((x) => x.it)
    : suggestedIds
        .filter((id) => !selected.has(id))
        .map((id) => items.find((it) => it.id === id))
        .filter((it): it is PickerItem => !!it)
        .slice(0, 6);

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={inputId} className="text-sm font-medium text-ink">
        {label}
      </label>
      <div className="relative">
        <IconSearch className="pointer-events-none absolute top-1/2 left-3 size-[18px] -translate-y-1/2 text-ink-faint" stroke={1.75} />
        <input
          id={inputId}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "Escape") setOpen(false);
          }}
          placeholder={placeholder}
          autoComplete="off"
          aria-invalid={error ? true : undefined}
          aria-controls={open ? listId : undefined}
          className={`${inputClass} pl-10`}
        />
      </div>
      {open && matches.length > 0 && (
        <ul id={listId} className="overflow-hidden rounded-control border border-line bg-surface shadow-raised">
          {!q && <li className="px-3 pt-2.5 pb-1 text-xs font-medium text-ink-faint">Recentes</li>}
          {matches.map((it) => (
            <li key={it.id}>
              <button
                type="button"
                onClick={() => {
                  onAdd(it.id, it);
                  setQuery("");
                  setOpen(false);
                }}
                className="flex min-h-12 w-full items-center gap-3 px-3 py-2 text-left transition-colors hover:bg-brand-soft active:bg-brand-tint"
              >
                {it.avatar && <LegislatorAvatar id={it.id} name={it.label} size={36} />}
                <span className="flex min-w-0 flex-col">
                  <span className="text-sm font-medium text-ink">{it.label}</span>
                  {it.sub && <span className="line-clamp-1 text-[13px] text-ink-faint">{it.sub}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {open && q && search && remote.loading && matches.length === 0 && <p className="px-1 text-[13px] text-ink-faint">Buscando…</p>}
      {open && q && search && remote.failed && <p className="px-1 text-[13px] text-danger">Não foi possível buscar agora. Confira a conexão e tente de novo.</p>}
      {open && q && matches.length === 0 && (!search || (!remote.loading && !remote.failed && remote.items)) && (
        <p className="px-1 text-[13px] text-ink-faint">Nada encontrado com “{query.trim()}”.</p>
      )}
      {error && (
        <p role="alert" className="text-[13px] font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

/** Pergunta ao servidor 250 ms depois da última tecla; resposta de uma busca antiga é descartada. */
function useRemote(search: ((q: string, signal?: AbortSignal) => Promise<PickerItem[]>) | undefined, q: string) {
  const [state, setState] = useState<{ q: string; items: PickerItem[] | null; failed: boolean }>({ q: "", items: null, failed: false });
  useEffect(() => {
    if (!search || !q) return;
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      search(q, ctrl.signal)
        .then((items) => setState({ q, items, failed: false }))
        .catch((e: unknown) => {
          if (!ctrl.signal.aborted) setState({ q, items: null, failed: true });
          void e;
        });
    }, 250);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [search, q]);
  const current = state.q === q;
  return { items: current ? state.items : null, failed: current && state.failed, loading: !!search && !!q && !current };
}
