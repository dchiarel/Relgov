"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  IconBriefcase,
  IconBulb,
  IconFileText,
  IconLoader2,
  IconMessages,
  IconSearch,
  IconUser,
  IconX,
} from "@tabler/icons-react";
import type { SearchHit, SearchResult } from "@/lib/data/search";
import { LegislatorAvatar } from "@/components/legislator-avatar";

const GROUPS: {
  key: keyof SearchResult;
  title: string;
  icon: typeof IconFileText;
}[] = [
  { key: "bills", title: "Projetos", icon: IconFileText },
  { key: "legislators", title: "Parlamentares", icon: IconUser },
  { key: "stakeholders", title: "Stakeholders", icon: IconBriefcase },
  { key: "arguments", title: "Argumentos", icon: IconBulb },
  { key: "contacts", title: "Registros", icon: IconMessages },
];
const EMPTY: SearchResult = { bills: [], legislators: [], stakeholders: [], arguments: [], contacts: [] };

/**
 * Busca rápida: projetos, parlamentares, stakeholders, argumentos e registros numa janela só.
 * `variant="bar"` (barra lateral do computador, com atalho Ctrl+K) ou `variant="icon"` (topo do celular).
 */
export function QuickSearch({ variant }: { variant: "bar" | "icon" }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState("");
  const [result, setResult] = useState<SearchResult>(EMPTY);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(0);
  // O conteúdo da janela só existe aberto: as duas instâncias (celular e computador) não duplicam campos.
  const [isOpen, setIsOpen] = useState(false);
  const uid = useId();
  // Com menos de duas letras não há busca: mostra vazio sem apagar o último resultado guardado.
  const shown = q.trim().length >= 2 ? result : EMPTY;
  const flat = useMemo(() => GROUPS.flatMap((g) => shown[g.key]), [shown]);

  const open = () => {
    setIsOpen(true);
    dialog.current?.showModal();
  };
  useEffect(() => {
    if (isOpen) {
      input.current?.focus();
      input.current?.select();
    }
  }, [isOpen]);
  const close = () => dialog.current?.close();

  // Ctrl+K / Cmd+K abre de qualquer tela. As duas instâncias escutam, mas só abre a que está à
  // vista (a barra lateral some em telas estreitas): nunca uma janela invisível travando a página.
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k" && trigger.current?.offsetParent) {
        e.preventDefault();
        if (!dialog.current?.open) open();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) return;
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const r = await fetch(`/api/busca?q=${encodeURIComponent(term)}`, {
          signal: ctrl.signal,
        });
        if (r.ok) {
          setResult(await r.json());
          setActive(0);
        }
      } catch {
        /* busca cancelada pela próxima letra */
      } finally {
        if (!ctrl.signal.aborted) setLoading(false);
      }
    }, 180);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [q]);

  const go = (hit: SearchHit) => {
    close();
    router.push(hit.href);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, flat.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === "Enter" && flat[active]) {
      e.preventDefault();
      go(flat[active]);
    }
  };

  const term = q.trim();
  let index = -1;

  return (
    <>
      {variant === "bar" ? (
        <button
          ref={trigger}
          type="button"
          onClick={open}
          className="mx-1 flex h-10 items-center gap-2 rounded-control border border-line bg-canvas px-3 text-sm text-ink-faint transition-colors hover:border-line-strong hover:text-ink-soft"
        >
          <IconSearch className="size-4" stroke={1.75} aria-hidden />
          <span className="flex-1 text-left">Buscar</span>
          <kbd className="rounded border border-line bg-surface px-1.5 font-sans text-[11px] text-ink-faint">
            Ctrl K
          </kbd>
        </button>
      ) : (
        <button
          ref={trigger}
          type="button"
          onClick={open}
          aria-label="Buscar"
          title="Buscar"
          className="flex size-11 items-center justify-center rounded-control text-ink-soft hover:text-ink"
        >
          <IconSearch className="size-[21px]" stroke={1.75} />
        </button>
      )}

      <dialog
        ref={dialog}
        aria-label="Busca rápida"
        onClick={(e) => e.target === dialog.current && close()}
        onClose={() => setIsOpen(false)}
        className="quick-search m-0 mx-auto mt-[8vh] w-[min(40rem,calc(100vw-2rem))] max-w-none overflow-hidden rounded-panel border border-line bg-surface p-0 text-ink shadow-raised backdrop:bg-ink/30 backdrop:backdrop-blur-[2px]"
      >
        {isOpen && (
          <>
            <div className="flex items-center gap-2 border-b border-line px-4">
              {loading && term.length >= 2 ? (
                <IconLoader2
                  className="size-5 shrink-0 animate-spin text-ink-faint"
                  stroke={1.75}
                  aria-hidden
                />
              ) : (
                <IconSearch
                  className="size-5 shrink-0 text-ink-faint"
                  stroke={1.75}
                  aria-hidden
                />
              )}
              <input
                ref={input}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={onKeyDown}
                placeholder="Projeto, parlamentar ou assunto"
                aria-label="Buscar em todo o sistema"
                role="combobox"
                aria-expanded={flat.length > 0}
                aria-controls={`${uid}-res`}
                aria-activedescendant={
                  flat[active] ? `${uid}-${active}` : undefined
                }
                className="h-14 min-w-0 flex-1 bg-transparent text-base text-ink outline-none placeholder:text-ink-faint"
              />
              <button
                type="button"
                onClick={close}
                aria-label="Fechar busca"
                className="flex size-10 items-center justify-center rounded-control text-ink-faint hover:bg-sunken hover:text-ink"
              >
                <IconX className="size-5" stroke={1.75} />
              </button>
            </div>

            <div
              id={`${uid}-res`}
              role="listbox"
              className="max-h-[60vh] overflow-y-auto py-2"
            >
              {term.length < 2 && (
                <p className="px-4 py-6 text-center text-sm text-ink-faint">
                  Digite ao menos duas letras: número do projeto, nome ou
                  assunto.
                </p>
              )}
              {term.length >= 2 && !loading && flat.length === 0 && (
                <p className="px-4 py-6 text-center text-sm text-ink-soft">
                  Nada encontrado para “{term}”.
                </p>
              )}
              {GROUPS.map((g) =>
                shown[g.key].length ? (
                  <div key={g.key} role="group" aria-labelledby={`${uid}-g-${g.key}`} className="py-1">
                    <p id={`${uid}-g-${g.key}`} className="px-4 pt-2 pb-1 text-xs font-medium text-ink-faint">
                      {g.title}
                    </p>
                    {shown[g.key].map((hit) => {
                      index++;
                      const i = index;
                      const Icon = g.icon;
                      return (
                        <button
                          key={hit.id}
                          id={`${uid}-${i}`}
                          type="button"
                          role="option"
                          aria-selected={i === active}
                          onMouseEnter={() => setActive(i)}
                          onClick={() => go(hit)}
                          className="flex w-full items-start gap-3 px-4 py-2.5 text-left aria-selected:bg-brand-soft"
                        >
                          {hit.avatar ? (
                            <LegislatorAvatar id={hit.id} name={hit.label} size={32} className="mt-0.5" />
                          ) : (
                            <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-control bg-sunken text-ink-soft">
                              <Icon className="size-[18px]" stroke={1.75} />
                            </span>
                          )}
                          <span className="min-w-0 flex-1">
                            <span className="flex flex-wrap items-center gap-x-2 text-[15px] font-semibold text-ink">
                              <span className="tabular">{hit.label}</span>
                              {hit.origin && (
                                <span className="text-xs font-medium text-ink-faint">
                                  {hit.origin}
                                </span>
                              )}
                            </span>
                            {hit.sub && (
                              <span className="line-clamp-1 text-[13px] text-ink-soft">
                                {hit.sub}
                              </span>
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ) : null,
              )}
            </div>
          </>
        )}
      </dialog>
    </>
  );
}
