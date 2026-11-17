import Link from "next/link";
import type { LegislatorVote } from "@/lib/data/votes";
import { billLabel, formatDate } from "@/lib/labels";
import { ORIENTATION_LABEL, VOTE_LABEL } from "@/lib/votes/position";
import { Badge } from "@/components/ui/feedback";

/** Medida da aderência: barra simples, sem trilho, com o número ao lado. */
export function AdherenceMeter({ aligned, counted }: { aligned: number; counted: number }) {
  const pct = counted ? Math.round((aligned / counted) * 100) : 0;
  return (
    <div className="flex items-center gap-3">
      <span className="tabular w-11 text-right text-[15px] font-semibold text-ink">{counted ? `${pct}%` : "sem dado"}</span>
      <span aria-hidden className="h-2 w-24 overflow-hidden rounded-full bg-sunken">
        <span className="block h-full rounded-full bg-brand" style={{ width: `${pct}%` }} />
      </span>
    </div>
  );
}

function verdict(v: LegislatorVote): { label: string; tone: "ok" | "danger" | "neutral" } {
  if (v.symbolic) return { label: "Simbólica", tone: "neutral" };
  if (v.orientation === "liberado" || (v.vote !== "sim" && v.vote !== "nao")) return { label: "Fora da conta", tone: "neutral" };
  return v.vote === v.orientation ? { label: "Com a Fecomércio", tone: "ok" } : { label: "Contra a orientação", tone: "danger" };
}

export function AdherenceList({ votes }: { votes: LegislatorVote[] }) {
  return (
    <ul className="divide-y divide-line">
      {votes.map((v) => {
        const r = verdict(v);
        return (
          <li key={v.votingId} className="flex flex-col gap-1.5 px-4 py-3.5 sm:flex-row sm:items-center sm:gap-4 sm:px-5">
            <div className="min-w-0 flex-1">
              <p className="text-[13px] text-ink-faint">
                <time dateTime={v.votedOn}>{formatDate(v.votedOn)}</time>, {v.body}
              </p>
              <Link href={`/projetos/${v.billId}#votacoes`} className="tabular text-[15px] font-semibold text-brand hover:underline">
                {billLabel({ type: v.billType, number: v.billNumber, year: v.billYear })}
              </Link>
              {v.subject && <span className="text-sm text-ink-soft"> {v.subject}</span>}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[13px] text-ink-soft">
                Votou <strong className="font-semibold text-ink">{VOTE_LABEL[v.vote]}</strong>, orientação {ORIENTATION_LABEL[v.orientation]}
              </span>
              <Badge tone={r.tone}>{r.label}</Badge>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
