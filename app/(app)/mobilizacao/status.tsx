import { STATUS_LABEL, type Status } from "@/lib/data/mobilization/companies";

export type Tone = "ok" | "warn" | "danger" | "neutral";

const DOT: Record<Tone, string> = {
  ok: "bg-ok",
  warn: "bg-warn",
  danger: "bg-danger",
  neutral: "bg-ink-faint",
};

/** Situação em texto, com uma bolinha ao lado. A cor nunca vai sozinha. */
export function StatusText({ tone, children }: { tone: Tone; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[13px] font-medium whitespace-nowrap text-ink-soft">
      <span aria-hidden className={`size-2 shrink-0 rounded-full ${DOT[tone]}`} />
      {children}
    </span>
  );
}

const COMPANY_TONE: Record<Status, Tone> = {
  confirmado: "ok",
  em_conferencia: "warn",
  nao_confirmado: "neutral",
  descadastrado: "danger",
};

export function CompanyStatus({ status }: { status: string }) {
  const s = status as Status;
  return <StatusText tone={COMPANY_TONE[s] ?? "neutral"}>{STATUS_LABEL[s] ?? status}</StatusText>;
}
