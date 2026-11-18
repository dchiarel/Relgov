"use client";

import { keepFormOnSubmit } from "@/components/keep-form";
import { useActionState, useState } from "react";
import { IconX } from "@tabler/icons-react";
import { SearchPicker, type PickerItem } from "@/components/search-picker";
import { Button } from "@/components/ui/button";
import { Field, inputClass } from "@/components/ui/field";
import { Notice } from "@/components/ui/feedback";
import { ORIENTATIONS, ORIENTATION_LABEL, RESULTS, RESULT_LABEL, VOTES, VOTE_LABEL, type Orientation, type Result, type Vote } from "@/lib/votes/position";
import { saveVotingAction } from "./actions";
import { LegislatorAvatar } from "@/components/legislator-avatar";

export type VotingFormInitial = {
  votingId?: string;
  billId: string;
  agendaItemId?: string;
  votedOn: string;
  body: string;
  subject: string;
  orientation: Orientation;
  result: Result;
  symbolic: boolean;
  votes: { legislatorId: string; vote: Vote }[];
};

const VOTE_TONE: Record<Vote, string> = {
  sim: "aria-pressed:border-ok aria-pressed:bg-ok-soft aria-pressed:text-ok",
  nao: "aria-pressed:border-danger aria-pressed:bg-danger-soft aria-pressed:text-danger",
  abstencao: "aria-pressed:border-ink-faint aria-pressed:bg-sunken aria-pressed:text-ink",
  ausente: "aria-pressed:border-ink-faint aria-pressed:bg-sunken aria-pressed:text-ink",
};
const SHORT: Record<Vote, string> = { sim: "Sim", nao: "Não", abstencao: "Abst.", ausente: "Aus." };

/** Grupo de botões de escolha única, com o estado em aria-pressed. */
function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  className = "",
}: {
  value: T;
  options: { value: T; label: string; tone?: string; title?: string }[];
  onChange: (v: T) => void;
  label: string;
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={`flex gap-1 ${className}`}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          title={o.title}
          aria-label={o.title}
          onClick={() => onChange(o.value)}
          className={`h-11 min-w-0 flex-1 rounded-control border border-line-strong bg-surface px-2 text-sm font-medium text-ink-soft transition-colors hover:bg-sunken aria-pressed:font-semibold ${
            o.tone ?? "aria-pressed:border-brand aria-pressed:bg-brand-soft aria-pressed:text-brand"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function VotingForm({
  initial,
  legislators,
  billLabel,
  today,
  agendaOptions = [],
  resultOnly = false,
}: {
  initial: VotingFormInitial;
  legislators: PickerItem[];
  billLabel: string;
  today: string;
  /** Itens de pauta pendentes do projeto, para ligar a votação e fechar a pendência. */
  agendaOptions?: { id: string; label: string }[];
  /** Projeto manual: não há parlamentares, registra-se só o resultado (gravado como votação simbólica). */
  resultOnly?: boolean;
}) {
  const [state, action, pending] = useActionState(saveVotingAction, null);
  const [orientation, setOrientation] = useState<Orientation>(initial.orientation);
  const [symbolic, setSymbolic] = useState(resultOnly || initial.symbolic);
  const [list, setList] = useState(initial.votes);
  const errors = state?.errors ?? {};
  const byId = new Map(legislators.map((l) => [l.id, l]));
  const setAll = (vote: Vote) => setList((prev) => prev.map((v) => ({ ...v, vote })));

  return (
    <form action={action} onSubmit={keepFormOnSubmit(action)} className="flex flex-col gap-6">
      {initial.votingId && <input type="hidden" name="votingId" value={initial.votingId} />}
      <input type="hidden" name="billId" value={initial.billId} />
      {initial.agendaItemId && agendaOptions.length === 0 && <input type="hidden" name="agendaItemId" value={initial.agendaItemId} />}
      <input type="hidden" name="orientation" value={orientation} />
      <input type="hidden" name="symbolic" value={symbolic ? "1" : "0"} />
      <input type="hidden" name="votes" value={JSON.stringify(list)} />

      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-ink">Projeto</span>
        <p className="tabular text-[15px] font-semibold text-ink">{billLabel}</p>
      </div>

      {agendaOptions.length > 0 && (
        <Field label="Item de pauta" hint="Ligar a votação ao item de pauta tira ele da lista de votos não registrados.">
          <select name="agendaItemId" defaultValue={initial.agendaItemId ?? ""} className={inputClass}>
            <option value="">Nenhum (votação fora da pauta acompanhada)</option>
            {agendaOptions.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </Field>
      )}

      <div className="grid gap-4 sm:grid-cols-[12rem_1fr]">
        <Field label="Data" error={errors.votedOn}>
          <input type="date" name="votedOn" defaultValue={initial.votedOn} max={today} required className={inputClass} />
        </Field>
        <Field label="Comissão ou plenário" error={errors.body}>
          <input name="body" defaultValue={initial.body} required placeholder="Comissão de Finanças" className={inputClass} />
        </Field>
      </div>

      <Field label="O que foi votado" optional hint="Por exemplo: parecer do relator, emenda 3, redação final.">
        <input name="subject" defaultValue={initial.subject} className={inputClass} />
      </Field>

      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-ink">Orientação da Fecomércio nesta votação</span>
        <Segmented label="Orientação" value={orientation} onChange={setOrientation} options={ORIENTATIONS.map((o) => ({ value: o, label: ORIENTATION_LABEL[o] }))} className="sm:max-w-sm" />
        <p className="text-[13px] text-ink-faint">Vem da posição do projeto. Troque se votar Sim nesta etapa for votar contra o projeto. Liberado não entra na aderência.</p>
      </div>

      <Field label="Resultado" error={errors.result}>
        <select name="result" defaultValue={initial.result} className={`${inputClass} sm:max-w-64`}>
          {RESULTS.map((r) => (
            <option key={r} value={r}>
              {RESULT_LABEL[r]}
            </option>
          ))}
        </select>
      </Field>

      {!resultOnly && (
        <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-[15px] text-ink">
          <input type="checkbox" checked={symbolic} onChange={(e) => setSymbolic(e.target.checked)} className="size-[18px] accent-brand" />
          Votação simbólica (sem votos nominais)
        </label>
      )}

      {!symbolic && (
        <div className="flex flex-col gap-3">
          <SearchPicker
            label="Votos"
            placeholder="Nome do parlamentar"
            items={legislators}
            suggestedIds={[]}
            selectedIds={list.map((v) => v.legislatorId)}
            onAdd={(id) => setList((prev) => [...prev, { legislatorId: id, vote: "sim" }])}
            error={errors.votes}
          />
          {list.length > 0 && (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" size="sm" variant="secondary" onClick={() => setAll("sim")}>
                  Todos Sim
                </Button>
                <Button type="button" size="sm" variant="secondary" onClick={() => setAll("nao")}>
                  Todos Não
                </Button>
              </div>
              <ul className="divide-y divide-line overflow-hidden rounded-control border border-line bg-surface">
                {list.map((v, i) => (
                  <li key={v.legislatorId} className="flex flex-col gap-2 px-3 py-2.5 sm:flex-row sm:items-center sm:gap-3">
                    <div className="flex min-w-0 flex-1 items-center justify-between gap-2">
                      <LegislatorAvatar id={v.legislatorId} name={byId.get(v.legislatorId)?.label ?? "Parlamentar"} size={36} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-ink">{byId.get(v.legislatorId)?.label ?? "Parlamentar"}</span>
                        <span className="block text-[13px] text-ink-faint">{byId.get(v.legislatorId)?.sub}</span>
                      </span>
                      <button
                        type="button"
                        aria-label={`Remover ${byId.get(v.legislatorId)?.label ?? "parlamentar"}`}
                        onClick={() => setList((prev) => prev.filter((_, j) => j !== i))}
                        className="flex size-11 shrink-0 items-center justify-center rounded-control text-ink-faint hover:bg-sunken hover:text-ink sm:order-last"
                      >
                        <IconX className="size-[18px]" stroke={1.75} />
                      </button>
                    </div>
                    <Segmented
                      label={`Voto de ${byId.get(v.legislatorId)?.label ?? "parlamentar"}`}
                      value={v.vote}
                      onChange={(vote) => setList((prev) => prev.map((x, j) => (j === i ? { ...x, vote } : x)))}
                      options={VOTES.map((o) => ({ value: o, label: SHORT[o], title: VOTE_LABEL[o], tone: VOTE_TONE[o] }))}
                      className="sm:w-72"
                    />
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}

      {errors._ && <Notice tone="danger">{errors._}</Notice>}
      {(errors.orientation || (symbolic && errors.votes)) && <Notice tone="danger">{errors.orientation ?? errors.votes}</Notice>}

      <Button type="submit" size="lg" disabled={pending} className="w-full sm:w-auto sm:self-start sm:px-8">
        {pending ? "Salvando…" : "Salvar votação"}
      </Button>
    </form>
  );
}
