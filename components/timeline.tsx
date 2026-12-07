"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { IconArchive, IconBell, IconCalendarEvent, IconCheckbox, IconFileText, IconMessages, IconRoute } from "@tabler/icons-react";
import type { TimelineEvent, TimelineKind } from "@/lib/data/timeline";

const KINDS: { kind: TimelineKind; label: string; icon: typeof IconRoute; tone: string }[] = [
  { kind: "tramitacao", label: "Tramitação", icon: IconRoute, tone: "bg-sunken text-ink-soft" },
  { kind: "pauta", label: "Pauta", icon: IconCalendarEvent, tone: "bg-gold-soft text-gold-ink" },
  { kind: "contato", label: "Contatos", icon: IconMessages, tone: "bg-brand-soft text-brand" },
  { kind: "votacao", label: "Votações", icon: IconCheckbox, tone: "bg-ok-soft text-ok" },
  { kind: "nota", label: "Notas", icon: IconFileText, tone: "bg-brand-soft text-brand-deep" },
  { kind: "lembrete", label: "Lembretes", icon: IconBell, tone: "bg-gold-soft text-gold-ink" },
  { kind: "cms", label: "Ações no CMS", icon: IconArchive, tone: "bg-sunken text-ink-soft" },
];
const BY_KIND = Object.fromEntries(KINDS.map((k) => [k.kind, k])) as Record<TimelineKind, (typeof KINDS)[number]>;

// As datas da tramitação foram gravadas em -03:00 fixo; o horário de verão antigo deslocaria uma hora.
const tz = "Etc/GMT+3";
const monthFmt = new Intl.DateTimeFormat("pt-BR", { timeZone: tz, month: "long", year: "numeric" });
const dayFmt = new Intl.DateTimeFormat("pt-BR", { timeZone: tz, day: "2-digit", month: "2-digit", year: "numeric" });
const timeFmt = new Intl.DateTimeFormat("pt-BR", { timeZone: tz, hour: "2-digit", minute: "2-digit" });
const PAGE = 15;

/** Hora só onde ela existe: andamentos e pautas com horário (datas sem hora ficam ao meio-dia). */
function when(e: TimelineEvent) {
  const d = new Date(e.at);
  if (Number.isNaN(d.getTime())) return "";
  const time = timeFmt.format(d);
  const showTime = (e.kind === "pauta" || e.kind === "tramitacao" || e.kind === "lembrete") && time !== "00:00" && time !== "12:00";
  return showTime ? `${dayFmt.format(d)} · ${time.replace(":", "h")}` : dayFmt.format(d);
}

export function Timeline({ events }: { events: TimelineEvent[] }) {
  const [only, setOnly] = useState<TimelineKind | null>(null);
  const [shown, setShown] = useState(PAGE);
  const counts = useMemo(() => Object.fromEntries(KINDS.map((k) => [k.kind, events.filter((e) => e.kind === k.kind).length])), [events]);
  const list = only ? events.filter((e) => e.kind === only) : events;
  // Cabeçalho de mês só no primeiro evento de cada mês.
  const visible = list.slice(0, shown).map((e, i, arr) => {
    const month = monthFmt.format(new Date(e.at));
    return { e, month, header: i === 0 || monthFmt.format(new Date(arr[i - 1]!.at)) !== month };
  });

  return (
    <div>
      <div role="group" aria-label="Filtrar a linha do tempo" className="flex gap-1.5 overflow-x-auto border-b border-line px-4 py-3 sm:px-5">
        <Chip active={only === null} onClick={() => (setOnly(null), setShown(PAGE))}>
          Tudo <span className="text-ink-faint">{events.length}</span>
        </Chip>
        {KINDS.filter((k) => counts[k.kind]).map((k) => (
          <Chip key={k.kind} active={only === k.kind} onClick={() => (setOnly(k.kind), setShown(PAGE))}>
            {k.label} <span className="text-ink-faint">{counts[k.kind]}</span>
          </Chip>
        ))}
      </div>

      <ol className="px-4 pt-2 pb-4 sm:px-5">
        {visible.map(({ e, month, header }, i) => {
          const k = BY_KIND[e.kind];
          const Icon = k.icon;
          return (
            <li key={`${e.kind}-${e.at}-${i}`}>
              {header && <p className="pt-4 pb-2 text-xs font-semibold text-ink-faint first-letter:uppercase">{month}</p>}
              <div className="relative flex gap-3 pb-4">
                {/* fio vertical entre os eventos */}
                <span aria-hidden className="absolute top-9 bottom-0 left-[15px] w-px bg-line" />
                <span className={`relative z-10 flex size-8 shrink-0 items-center justify-center rounded-full ring-4 ring-surface ${k.tone}`}>
                  <Icon className="size-4" stroke={1.75} aria-hidden />
                </span>
                <div className="min-w-0 flex-1 pt-1">
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px] text-ink-faint">
                    <span className="tabular">{when(e)}</span>
                    <span className="sr-only">{k.label}</span>
                    {e.body && <span className="rounded bg-sunken px-1.5 py-px text-[11px] font-semibold text-ink-soft">{e.body}</span>}
                  </p>
                  <p className="mt-0.5 text-[15px] leading-snug font-medium text-ink">
                    {e.href ? (
                      <Link href={e.href} className="hover:text-brand hover:underline">
                        {e.title}
                      </Link>
                    ) : (
                      e.title
                    )}
                  </p>
                  {e.text && <p className="mt-1 line-clamp-3 max-w-[68ch] text-sm leading-relaxed whitespace-pre-line text-ink-soft">{e.text}</p>}
                  {e.by && <p className="mt-1 text-[13px] text-ink-faint">{e.kind === "nota" ? `Aprovada por ${e.by}` : `Registrado por ${e.by}`}</p>}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
      {list.length > shown && (
        <div className="border-t border-line px-4 py-3 sm:px-5">
          <button type="button" onClick={() => setShown((n) => n + PAGE)} className="min-h-11 text-sm font-medium text-brand hover:underline">
            Mostrar mais ({list.length - shown})
          </button>
        </div>
      )}
    </div>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className="flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-line px-3 text-sm whitespace-nowrap text-ink-soft transition-colors hover:border-line-strong aria-pressed:border-brand aria-pressed:bg-brand-soft aria-pressed:font-medium aria-pressed:text-brand"
    >
      {children}
    </button>
  );
}
