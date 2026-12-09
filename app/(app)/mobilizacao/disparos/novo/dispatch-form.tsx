"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { IconEye, IconSend, IconDeviceFloppy, IconMailForward } from "@tabler/icons-react";
import { BillChooser } from "@/components/bill-chooser";
import type { PickerItem } from "@/components/search-picker";
import { Button } from "@/components/ui/button";
import { Field, inputClass, textareaClass } from "@/components/ui/field";
import { Notice } from "@/components/ui/feedback";
import { Panel } from "@/components/ui/layout";
import type { Channel } from "@/lib/data/mobilization/audience";
import type { ChannelState } from "@/lib/mobilization/channels";
import { renderText, renderWhatsappTemplate, type RenderContext } from "@/lib/mobilization/text";
import { CHANNELS, CHANNEL_LABEL, type AudienceInput } from "../audience-input";
import { countAudienceAction, dispatchFormAction, previewContextAction, type CountResult, type Intent } from "../actions";

export type FreeTemplate = { id: string; name: string; subject: string; body: string };
export type WaTemplate = { id: string; name: string; body: string; params: string[] };
export type DispatchInitial = {
  id: string;
  bill: PickerItem | null;
  audience: AudienceInput;
  channels: Channel[];
  templateId: string;
  subject: string;
  body: string;
};

const MAX_BODY = 4000;
const MAX_SUBJECT = 200;
const COUNT_DELAY_MS = 400;
const pessoas = (n: number) => `${n.toLocaleString("pt-BR")} ${n === 1 ? "pessoa" : "pessoas"}`;
const empresas = (n: number) => `${n.toLocaleString("pt-BR")} ${n === 1 ? "empresa" : "empresas"}`;

const checkbox = "size-[18px] shrink-0 accent-brand";
const legend = "mb-1.5 text-sm font-medium text-ink";

/** Novo disparo, de cima para baixo: projeto, público (com a contagem ao vivo), canais, texto e prévia. */
export function DispatchForm({
  initial,
  status,
  topics,
  cities,
  freeTemplates,
  waTemplates,
  initialContext,
}: {
  initial: DispatchInitial;
  status: Record<Channel, ChannelState>;
  topics: { id: string; name: string }[];
  cities: string[];
  freeTemplates: FreeTemplate[];
  waTemplates: WaTemplate[];
  initialContext: RenderContext;
}) {
  const [id, setId] = useState(initial.id);
  const [audience, setAudience] = useState<AudienceInput>(initial.audience);
  const [channels, setChannels] = useState<Channel[]>(initial.channels);
  const [templateId, setTemplateId] = useState(initial.templateId);
  const [subject, setSubject] = useState(initial.subject);
  const [body, setBody] = useState(initial.body);
  const [ctx, setCtx] = useState<RenderContext>(initialContext);
  const [count, setCount] = useState<CountResult | null>(null);
  const [counting, setCounting] = useState(true);
  const [result, setResult] = useState<{ errors: string[]; notice?: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState<Intent | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);

  const set = <K extends keyof AudienceInput>(k: K, v: AudienceInput[K]) => setAudience((a) => ({ ...a, [k]: v }));

  // Contagem ao vivo: espera 400 ms sem mudança antes de perguntar ao servidor; resposta velha é descartada.
  const countKey = JSON.stringify({ audience, channels });
  useEffect(() => {
    let stale = false;
    const parsed = JSON.parse(countKey) as { audience: AudienceInput; channels: Channel[] };
    const timer = setTimeout(async () => {
      setCounting(true);
      try {
        const r = await countAudienceAction(parsed);
        if (!stale) setCount(r);
      } catch {
        if (!stale) setCount({ ok: false, error: "Não foi possível contar agora." });
      } finally {
        if (!stale) setCounting(false);
      }
    }, COUNT_DELAY_MS);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [countKey]);

  function chooseBill(b: PickerItem | null) {
    setAudience((a) => ({ ...a, billId: b?.id ?? "", ...(b ? {} : { following: false, stance: "", minRelevance: "" }) }));
    previewContextAction(b?.id ?? "")
      .then(setCtx)
      .catch(() => {});
  }

  function toggleChannel(c: Channel, on: boolean) {
    setChannels((cs) => CHANNELS.filter((x) => (x === c ? on : cs.includes(x))));
  }

  function toggleTopic(t: string, on: boolean) {
    setAudience((a) => ({ ...a, topicIds: on ? [...a.topicIds, t] : a.topicIds.filter((x) => x !== t) }));
  }

  function applyFreeTemplate(tid: string) {
    const t = freeTemplates.find((x) => x.id === tid);
    if (!t) return;
    if ((body.trim() || subject.trim()) && !window.confirm(`Trocar o texto atual pelo do modelo “${t.name}”?`)) return;
    setSubject(t.subject);
    setBody(t.body);
  }

  function chooseWaTemplate(tid: string) {
    setTemplateId(tid);
    const t = waTemplates.find((x) => x.id === tid);
    // Só WhatsApp e texto vazio: o texto do modelo fica como registro do que saiu.
    if (t && !body.trim()) setBody(t.body);
  }

  function submit(intent: Intent) {
    setBusy(intent);
    startTransition(async () => {
      const r = await dispatchFormAction({ id, audience, channels, templateId: channels.includes("whatsapp") ? templateId : "", subject, body }, intent);
      // "Revisar" sem erros leva à confirmação (o servidor redireciona); aqui só chega o que fica na tela.
      if (r) {
        if (r.id) setId(r.id);
        setResult({ errors: r.errors, notice: r.notice });
        requestAnimationFrame(() => resultRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
      }
      setBusy(null);
    });
  }

  const wa = waTemplates.find((t) => t.id === templateId);
  const preview = useMemo(
    () => ({
      subject: renderText(subject, ctx).replace(/\s+/g, " ").trim(),
      body: renderText(body, ctx).trim(),
      wa: wa ? renderWhatsappTemplate(wa.body, wa.params, ctx) : "",
    }),
    [subject, body, ctx, wa],
  );

  const hasBill = !!audience.billId;
  const label = (intent: Intent, idle: string, working: string) => (busy === intent ? working : idle);

  return (
    <div className="flex flex-col gap-5">
      <Panel title="Projeto" description="Opcional. Com projeto, o texto pode usar os dados dele e o público pode ser filtrado pelo interesse das empresas.">
        <BillChooser label="Projeto" initial={initial.bill} onChange={chooseBill} />
      </Panel>

      <Panel title="Público">
        <div className="flex flex-col gap-5">
          {hasBill ? (
            <fieldset className="flex flex-col gap-3">
              <legend className={legend}>Interesse no projeto</legend>
              <label className="flex min-h-11 items-center gap-2 text-[15px] text-ink">
                <input type="checkbox" checked={audience.following} onChange={(e) => set("following", e.target.checked)} className={checkbox} />
                Só quem acompanha o projeto
              </label>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field label="Posição">
                  <select value={audience.stance} onChange={(e) => set("stance", e.target.value)} className={inputClass}>
                    <option value="">Qualquer posição</option>
                    <option value="apoia">Apoia</option>
                    <option value="nao_apoia">Não apoia</option>
                  </select>
                </Field>
                <Field label="Relevância mínima">
                  <select value={audience.minRelevance} onChange={(e) => set("minRelevance", e.target.value)} className={inputClass}>
                    <option value="">Qualquer relevância</option>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <option key={n} value={String(n)}>
                        {n} ou mais
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <p className="text-[13px] text-ink-faint">Com projeto, entram só as empresas que indicaram interesse nele.</p>
            </fieldset>
          ) : (
            <p className="text-[13px] text-ink-faint">Sem projeto, o público é filtrado só por tema e município.</p>
          )}

          {topics.length > 0 && (
            <fieldset>
              <legend className={legend}>Temas</legend>
              <p className="mb-1 text-[13px] text-ink-faint">Nenhum marcado: todos os temas.</p>
              <div className="flex flex-wrap gap-x-5">
                {topics.map((t) => (
                  <label key={t.id} className="flex min-h-11 items-center gap-2 text-[15px] text-ink">
                    <input type="checkbox" checked={audience.topicIds.includes(t.id)} onChange={(e) => toggleTopic(t.id, e.target.checked)} className={checkbox} />
                    {t.name}
                  </label>
                ))}
              </div>
            </fieldset>
          )}

          <Field label="Município">
            <select value={audience.city} onChange={(e) => set("city", e.target.value)} className={inputClass}>
              <option value="">Todos os municípios</option>
              {cities.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </Field>

          <label className="flex min-h-11 items-start gap-2 text-[15px] text-ink">
            <input type="checkbox" checked={audience.onlyConfirmed} onChange={(e) => set("onlyConfirmed", e.target.checked)} className={`${checkbox} mt-0.5`} />
            <span>
              Só cadastros confirmados
              <span className="block text-[13px] text-ink-faint">Desligado, entram também as empresas que ainda não confirmaram o cadastro. Empresas em conferência nunca entram.</span>
            </span>
          </label>

          <div aria-live="polite" className="rounded-control bg-sunken px-4 py-3">
            {!count ? (
              <p className="text-sm text-ink-soft">Contando…</p>
            ) : !count.ok ? (
              <p className="text-sm text-danger">{count.error}</p>
            ) : (
              <div className={`flex flex-col gap-1 transition-opacity ${counting ? "opacity-60" : ""}`}>
                <p className="text-[15px] text-ink">
                  {channels.length ? (
                    <>
                      Alcance com os canais escolhidos: <strong className="tabular font-semibold">{empresas(count.companies)}</strong>
                    </>
                  ) : (
                    "Escolha os canais para ver o alcance."
                  )}
                </p>
                <ul className="flex flex-col gap-0.5 text-sm text-ink-soft sm:flex-row sm:flex-wrap sm:gap-x-4">
                  {CHANNELS.map((c) => (
                    <li key={c} className={channels.includes(c) ? "" : "text-ink-faint"}>
                      {CHANNEL_LABEL[c]}: <span className="tabular">{pessoas(count.byChannel[c])}</span>
                    </li>
                  ))}
                </ul>
                <p className="text-[13px] text-ink-faint">Conta só quem autorizou receber por aquele canal.</p>
              </div>
            )}
          </div>
        </div>
      </Panel>

      <Panel title="Canais">
        <fieldset className="flex flex-col">
          <legend className="sr-only">Canais</legend>
          {CHANNELS.map((c) => {
            const ready = status[c] === "pronto";
            return (
              <label key={c} className={`flex min-h-11 items-center gap-2 text-[15px] ${ready ? "text-ink" : "text-ink-faint"}`}>
                <input type="checkbox" checked={channels.includes(c)} disabled={!ready} onChange={(e) => toggleChannel(c, e.target.checked)} className={checkbox} />
                {CHANNEL_LABEL[c]}
                {!ready && <span className="text-[13px]">· aguardando configuração</span>}
              </label>
            );
          })}
        </fieldset>
      </Panel>

      <Panel title="Mensagem">
        <div className="flex flex-col gap-4">
          {channels.includes("whatsapp") && (
            <Field
              label="Modelo do WhatsApp"
              hint={waTemplates.length ? "No WhatsApp sai o modelo aprovado pela Meta, com os campos dele." : "Nenhum modelo do WhatsApp aprovado pela Meta. Veja a aba Modelos."}
              hintId="wa-dica"
            >
              <select value={templateId} onChange={(e) => chooseWaTemplate(e.target.value)} className={inputClass} aria-describedby="wa-dica">
                <option value="">Escolha um modelo</option>
                {waTemplates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </Field>
          )}

          {freeTemplates.length > 0 && (
            <Field label="Começar de um modelo" optional>
              <select value="" onChange={(e) => applyFreeTemplate(e.target.value)} className={inputClass}>
                <option value="">Texto livre</option>
                {freeTemplates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </Field>
          )}

          <Field label="Assunto do e-mail" hint="No e-mail é o assunto; na notificação, o título." hintId="assunto-dica">
            <input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={MAX_SUBJECT} className={inputClass} aria-describedby="assunto-dica" />
          </Field>

          <Field label="Texto" hint={`Pode usar campos como {{empresa}}, {{projeto}} e {{link}}. ${body.length.toLocaleString("pt-BR")} de ${MAX_BODY.toLocaleString("pt-BR")} caracteres.`} hintId="texto-dica">
            <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={10} maxLength={MAX_BODY} className={`${textareaClass} min-h-56`} aria-describedby="texto-dica" />
          </Field>
        </div>
      </Panel>

      <Panel title="Prévia" description="Com uma empresa de exemplo e os dados do projeto escolhido. Campo sem dado sai vazio.">
        {channels.length ? (
          <div className="flex flex-col gap-5">
            {channels.includes("email") && (
              <PreviewBlock title="E-mail">
                <p className="text-[15px]">
                  <span className="text-ink-faint">Assunto: </span>
                  <span className="font-medium text-ink">{preview.subject || "(sem assunto)"}</span>
                </p>
                <Bubble>{preview.body || "(sem texto)"}</Bubble>
                <p className="text-[13px] text-ink-faint">No fim do e-mail vai o link para deixar de receber.</p>
              </PreviewBlock>
            )}
            {channels.includes("whatsapp") && (
              <PreviewBlock title="WhatsApp">
                <Bubble>{wa ? preview.wa || "(modelo sem texto)" : "Escolha o modelo do WhatsApp."}</Bubble>
              </PreviewBlock>
            )}
            {channels.includes("push") && (
              <PreviewBlock title="Notificação">
                <Bubble>
                  <strong className="block font-semibold">{preview.subject || "Fecomércio-RS"}</strong>
                  <span className="line-clamp-3">{preview.body || "(sem texto)"}</span>
                </Bubble>
              </PreviewBlock>
            )}
          </div>
        ) : (
          <p className="text-sm text-ink-soft">Escolha ao menos um canal para ver a prévia.</p>
        )}
      </Panel>

      <div ref={resultRef} className="flex flex-col gap-2 empty:hidden">
        {result?.errors.length ? (
          <Notice tone="danger" title="Ainda não dá para enviar">
            <ul className="list-disc pl-4">
              {result.errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          </Notice>
        ) : null}
        {result?.notice && <Notice tone="ok">{result.notice}</Notice>}
      </div>

      <div className="flex flex-col gap-2 sm:flex-row-reverse sm:justify-start">
        <Button type="button" size="lg" disabled={pending} onClick={() => submit("revisar")} icon={<IconEye stroke={1.75} />}>
          {label("revisar", "Revisar e enviar", "Conferindo…")}
        </Button>
        <Button type="button" variant="secondary" size="lg" disabled={pending} onClick={() => submit("teste")} icon={<IconMailForward stroke={1.75} />}>
          {label("teste", "Enviar teste para mim", "Enviando teste…")}
        </Button>
        <Button type="button" variant="secondary" size="lg" disabled={pending} onClick={() => submit("salvar")} icon={<IconDeviceFloppy stroke={1.75} />}>
          {label("salvar", "Salvar rascunho", "Salvando…")}
        </Button>
      </div>
      <p className="flex items-center gap-1.5 text-[13px] text-ink-faint">
        <IconSend className="size-4 shrink-0" stroke={1.75} aria-hidden />
        Nada sai antes da confirmação na próxima tela.
      </p>
    </div>
  );
}

function PreviewBlock({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold text-ink">{title}</h3>
      {children}
    </section>
  );
}

function Bubble({ children }: { children: React.ReactNode }) {
  return <div className="rounded-control bg-sunken px-4 py-3 text-[15px] leading-relaxed break-words whitespace-pre-wrap text-ink">{children}</div>;
}
