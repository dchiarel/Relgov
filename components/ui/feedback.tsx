import { IconAlertTriangle, IconCircleCheck, IconCircleX, IconInfoCircle } from "@tabler/icons-react";
import type { ReactNode } from "react";

type Tone = "info" | "ok" | "warn" | "danger";

const tones: Record<Tone, { box: string; icon: ReactNode }> = {
  info: { box: "border-brand-tint bg-brand-soft text-brand-deep", icon: <IconInfoCircle stroke={1.75} /> },
  ok: { box: "border-ok/25 bg-ok-soft text-ok", icon: <IconCircleCheck stroke={1.75} /> },
  warn: { box: "border-warn/25 bg-warn-soft text-warn", icon: <IconAlertTriangle stroke={1.75} /> },
  danger: { box: "border-danger/25 bg-danger-soft text-danger", icon: <IconCircleX stroke={1.75} /> },
};

/** Aviso com ícone e texto: a cor nunca carrega o significado sozinha. */
export function Notice({ tone = "info", children, title }: { tone?: Tone; children: ReactNode; title?: string }) {
  const t = tones[tone];
  return (
    <div
      role={tone === "danger" || tone === "warn" ? "alert" : "status"}
      className={`flex gap-2.5 rounded-control border px-3.5 py-3 text-sm leading-snug [&>svg]:mt-px [&>svg]:size-[18px] [&>svg]:shrink-0 ${t.box}`}
    >
      {t.icon}
      <div className="min-w-0">
        {title && <p className="font-semibold">{title}</p>}
        <div className={title ? "mt-0.5" : ""}>{children}</div>
      </div>
    </div>
  );
}

type BadgeTone = "neutral" | "brand" | "gold" | "ok" | "warn" | "danger";
const badgeTones: Record<BadgeTone, string> = {
  neutral: "bg-sunken text-ink-soft",
  brand: "bg-brand-soft text-brand",
  gold: "bg-gold-soft text-gold-ink",
  ok: "bg-ok-soft text-ok",
  warn: "bg-warn-soft text-warn",
  danger: "bg-danger-soft text-danger",
};

export function Badge({ tone = "neutral", children, icon }: { tone?: BadgeTone; children: ReactNode; icon?: ReactNode }) {
  return (
    <span
      className={`inline-flex h-6 shrink-0 items-center gap-1 rounded-md px-2 text-xs font-medium whitespace-nowrap [&>svg]:size-3.5 ${badgeTones[tone]}`}
    >
      {icon}
      {children}
    </span>
  );
}

/** Estado vazio que diz o que fazer, não só que "não há nada". */
export function EmptyState({ icon, title, children, action }: { icon: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-3 px-4 py-6 sm:px-5">
      <span className="flex size-10 items-center justify-center rounded-control bg-sunken text-ink-faint [&>svg]:size-5">{icon}</span>
      <div>
        <p className="font-medium text-ink">{title}</p>
        {children && <p className="mt-1 max-w-[52ch] text-sm text-ink-soft">{children}</p>}
      </div>
      {action}
    </div>
  );
}
