import Link from "next/link";
import type { ReactNode } from "react";
import { IconPencil } from "@tabler/icons-react";
import type { VotingView } from "@/lib/data/votes";
import { formatDate } from "@/lib/labels";
import { ORIENTATION_LABEL, RESULT_LABEL, VOTE_LABEL, type Vote } from "@/lib/votes/position";
import { Badge } from "@/components/ui/feedback";

const voteTone: Record<Vote, "ok" | "danger" | "neutral"> = { sim: "ok", nao: "danger", abstencao: "neutral", ausente: "neutral" };

/** Votações de um projeto: data, colegiado, orientação, resultado e os votos registrados. */
export function VotingList({ votings, empty }: { votings: VotingView[]; empty: ReactNode }) {
  if (votings.length === 0) return <>{empty}</>;
  return (
    <ul className="divide-y divide-line">
      {votings.map((v) => (
        <li key={v.id} className="px-4 py-4 sm:px-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[13px] text-ink-faint">
                <time dateTime={v.votedOn} className="font-semibold text-ink-soft">
                  {formatDate(v.votedOn)}
                </time>
              </p>
              <p className="mt-0.5 text-[15px] font-semibold text-ink">{v.body}</p>
              {v.subject && <p className="text-sm text-ink-soft">{v.subject}</p>}
            </div>
            <Link href={`/votacoes/${v.id}/editar`} aria-label="Editar votação" title="Editar" className="-my-2.5 -mr-2 flex size-11 shrink-0 items-center justify-center rounded-control text-ink-faint hover:bg-sunken hover:text-brand">
              <IconPencil className="size-[17px]" stroke={1.75} />
            </Link>
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Badge tone={v.result === "aprovado" ? "brand" : v.result === "rejeitado" ? "warn" : "neutral"}>{RESULT_LABEL[v.result]}</Badge>
            <Badge tone="gold">Orientação: {ORIENTATION_LABEL[v.orientation]}</Badge>
            {v.symbolic && <Badge>Simbólica</Badge>}
            {!v.symbolic && v.summary.counted > 0 && (
              <Badge>
                {v.summary.aligned} de {v.summary.counted} com a Fecomércio
              </Badge>
            )}
          </div>
          {v.votes.length > 0 && (
            <ul className="mt-3 grid gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
              {v.votes.map((x) => (
                <li key={x.legislatorId} className="flex items-center justify-between gap-2">
                  <Link href={`/parlamentares/${x.legislatorId}`} className="min-w-0 truncate text-ink hover:text-brand hover:underline">
                    {x.name} <span className="text-ink-faint">{x.party}</span>
                  </Link>
                  <Badge tone={voteTone[x.vote]}>{VOTE_LABEL[x.vote]}</Badge>
                </li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ul>
  );
}
