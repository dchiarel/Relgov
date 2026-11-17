import Link from "next/link";
import { IconCheckbox, IconChevronDown } from "@tabler/icons-react";
import type { UnrecordedItem } from "@/lib/data/votes";
import { billLabel, formatDateTime, houseLabel } from "@/lib/labels";
import { NO_VOTE_LABEL, NO_VOTE_REASONS } from "@/lib/votes/position";
import { markNoVoteAction } from "@/app/(app)/votacoes/actions";
import { ButtonLink } from "@/components/ui/button";
import { inputClass } from "@/components/ui/field";
import { Badge } from "@/components/ui/feedback";

/** Pendências "votos não registrados": registrar a votação ou dizer que ela não houve. */
export function UnrecordedVotes({ items }: { items: UnrecordedItem[] }) {
  return (
    <ul className="divide-y divide-line">
      {items.map((i) => (
        <li key={i.id} className="px-4 py-3.5 sm:px-5">
          <div className="flex flex-wrap items-center gap-2">
            <Link href={`/projetos/${i.billId}`} className="tabular text-[15px] font-semibold text-brand hover:underline">
              {billLabel({ type: i.billType, number: i.billNumber, year: i.billYear })}
            </Link>
            <Badge>{houseLabel(i.house)}</Badge>
          </div>
          <p className="mt-1 text-sm text-ink">{i.body}</p>
          <p className="text-[13px] text-ink-faint">Em pauta em {formatDateTime(i.startsAt)}</p>
          <div className="mt-3 flex flex-wrap items-start gap-2">
            <ButtonLink href={`/votacoes/nova?projeto=${i.billId}&pauta=${i.id}`} size="sm" icon={<IconCheckbox stroke={2} />}>
              Registrar votos
            </ButtonLink>
            <details className="group">
              <summary className="flex h-9 cursor-pointer items-center gap-1 rounded-control border border-line-strong bg-surface px-3 text-sm font-medium text-ink-soft hover:bg-sunken">
                Não houve votação
                <IconChevronDown className="size-4 transition-transform duration-200 group-open:rotate-180" stroke={2} />
              </summary>
              <form action={markNoVoteAction} className="mt-2 flex gap-2">
                <input type="hidden" name="agendaItemId" value={i.id} />
                <select name="reason" defaultValue="adiado" aria-label="Motivo" className={`${inputClass} h-9 text-sm`}>
                  {NO_VOTE_REASONS.map((r) => (
                    <option key={r} value={r}>
                      {NO_VOTE_LABEL[r]}
                    </option>
                  ))}
                </select>
                <button type="submit" className="h-9 shrink-0 rounded-control bg-ink px-3 text-sm font-medium text-white hover:bg-ink-soft">
                  Confirmar
                </button>
              </form>
            </details>
          </div>
        </li>
      ))}
    </ul>
  );
}
