import { setRequestResultAction } from "@/app/(app)/registros/actions";
import { Badge } from "@/components/ui/feedback";
import { REQUEST_RESULT_LABEL, type RequestResult } from "@/lib/requests/kinds";

const TONE = { aguardando: "neutral", atendeu: "ok", nao_atendeu: "danger" } as const;

export function RequestResultBadge({ result }: { result: RequestResult }) {
  return <Badge tone={TONE[result]}>{REQUEST_RESULT_LABEL[result]}</Badge>;
}

/** Um botão que grava o resultado sugerido (ex.: pela votação). */
export function ConfirmResultButton({ partyId, result }: { partyId: string; result: RequestResult }) {
  return (
    <form action={setRequestResultAction}>
      <input type="hidden" name="partyId" value={partyId} />
      <input type="hidden" name="result" value={result} />
      <button type="submit" className="min-h-9 rounded-control border border-brand bg-brand-soft px-3 text-[13px] font-semibold text-brand hover:bg-brand hover:text-white">
        Confirmar: {REQUEST_RESULT_LABEL[result]}
      </button>
    </form>
  );
}

/** Botões para mudar o resultado do pedido de uma pessoa, sem abrir a edição. Só para o autor do registro. */
export function RequestResultButtons({ partyId, result, compact = false }: { partyId: string; result: RequestResult; compact?: boolean }) {
  const options: { value: RequestResult; label: string }[] =
    result === "aguardando"
      ? [
          { value: "atendeu", label: "Atendeu" },
          { value: "nao_atendeu", label: "Não atendeu" },
        ]
      : [
          { value: result === "atendeu" ? "nao_atendeu" : "atendeu", label: `Mudar para ${result === "atendeu" ? "Não atendeu" : "Atendeu"}` },
          { value: "aguardando", label: "Voltar a aguardando" },
        ];
  return (
    <span className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <form key={o.value} action={setRequestResultAction}>
          <input type="hidden" name="partyId" value={partyId} />
          <input type="hidden" name="result" value={o.value} />
          <button
            type="submit"
            className={`rounded-control border border-line bg-surface font-medium text-ink-soft hover:border-brand hover:text-brand ${compact ? "min-h-8 px-2.5 text-xs" : "min-h-9 px-3 text-[13px]"}`}
          >
            {o.label}
          </button>
        </form>
      ))}
    </span>
  );
}
