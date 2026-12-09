import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { IconCircleX } from "@tabler/icons-react";
import { getDb } from "@/lib/db";
import { bills, users } from "@/db/schema";
import { requireUser } from "@/lib/auth/guard";
import { isUuid } from "@/lib/ids";
import { billLabel } from "@/lib/labels";
import { countAudience, type AudienceFilter, type Channel } from "@/lib/data/mobilization/audience";
import { dispatchFingerprint, getDispatchReport, validateDispatch, validationContext, type ChannelReport } from "@/lib/data/mobilization/dispatches";
import { dispatchPreviewContext, listTemplates } from "@/lib/data/mobilization/templates";
import { listTopics } from "@/lib/data/mobilization/companies";
import { channelStatus } from "@/lib/mobilization/channels";
import { renderText, renderWhatsappTemplate } from "@/lib/mobilization/text";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/feedback";
import { PageHeader, Panel } from "@/components/ui/layout";
import { ConfirmForm } from "../../confirm-form";
import { cancelDispatchAction } from "../actions";
import { CHANNELS, CHANNEL_LABEL, describeAudience } from "../audience-input";
import { DispatchStatus, channelList, when } from "../labels";
import { AutoRefresh } from "./auto-refresh";
import { ConfirmDispatch } from "./confirm-dispatch";

export const metadata = { title: "Disparo" };

const BACK = { href: "/mobilizacao/disparos", label: "Disparos" };
const DONE: Record<string, { tone: "ok" | "warn"; text: string }> = {
  enviado: { tone: "ok", text: "Disparo confirmado. As mensagens saem pela fila nos próximos minutos." },
  cancelado: { tone: "ok", text: "Envios pendentes cancelados. O que já tinha saído continua registrado." },
  "nao-cancelado": { tone: "warn", text: "Este disparo não pode mais ser cancelado." },
  erro: { tone: "warn", text: "Não foi possível cancelar agora. Tente de novo." },
};
const n = (x: number) => x.toLocaleString("pt-BR");

function Bubble({ children }: { children: React.ReactNode }) {
  return <div className="rounded-control bg-sunken px-4 py-3 text-[15px] leading-relaxed break-words whitespace-pre-wrap text-ink">{children}</div>;
}

export default async function DisparoPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ feito?: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const { feito } = await searchParams;
  if (!isUuid(id)) notFound();
  const db = getDb();
  const report = await getDispatchReport(db, id).catch(() => null);
  if (!report) notFound();
  const d = report.dispatch;
  const filter = d.audience as AudienceFilter;
  const channels = CHANNELS.filter((c) => (d.channels as string[]).includes(c));

  const [bill] = d.billId ? await db.select().from(bills).where(eq(bills.id, d.billId)) : [];
  const billName = bill ? (bill.nickname ? `${bill.nickname} (${billLabel(bill)})` : billLabel(bill)) : null;
  const topics = new Map((await listTopics(db)).map((t) => [t.id, t.name]));
  const audience = describeAudience(filter, { bill: billName, topics });
  const templates = await listTemplates(db, { includeArchived: true });
  const wa = d.templateId ? templates.find((t) => t.id === d.templateId && t.kind === "whatsapp") : undefined;
  const done = feito ? DONE[feito] : undefined;

  const header = (
    <PageHeader back={BACK} kicker={<DispatchStatus status={d.status} />} title={d.subject || (billName ? `Disparo sobre ${billName}` : "Disparo")}>
      <p>
        {channelList(channels)}
        {billName && ` · ${billName}`}
      </p>
    </PageHeader>
  );

  if (d.status === "rascunho") {
    const errors = validateDispatch(
      { channels, subject: d.subject, body: d.body, templateId: d.templateId, billId: d.billId },
      templates,
      channelStatus(),
      await validationContext(db, d.billId),
    );
    const count = await countAudience(db, filter, channels);
    const ctx = await dispatchPreviewContext(db, d.billId);
    const parts = channels.map((c) => `${n(count.byChannel[c])} ${c === "email" ? "por e-mail" : c === "whatsapp" ? "por WhatsApp" : "por notificação"}`);
    return (
      <div className="flex flex-col gap-5">
        {header}
        <Panel title="Confirmação">
          <div className="flex flex-col gap-4">
            <p className="text-[17px] leading-snug text-ink">
              Vai para <strong className="tabular font-semibold">{n(count.companies)}</strong> {count.companies === 1 ? "empresa" : "empresas"}
              {parts.length ? `: ${parts.join(", ")}` : ""}.
            </p>
            <div>
              <p className="text-sm font-medium text-ink">Público</p>
              <ul className="mt-1 list-disc pl-5 text-[15px] text-ink-soft">
                {audience.map((a) => (
                  <li key={a}>{a}</li>
                ))}
              </ul>
            </div>
            {errors.length > 0 && (
              <Notice tone="danger" title="Ainda não dá para enviar">
                <ul className="list-disc pl-4">
                  {errors.map((e) => (
                    <li key={e}>{e}</li>
                  ))}
                </ul>
              </Notice>
            )}
            {count.companies === 0 && errors.length === 0 && <Notice tone="warn">Nenhuma empresa recebe com este público e estes canais. Volte e ajuste o filtro.</Notice>}
          </div>
        </Panel>

        <Panel title="Prévia" description="Com uma empresa de exemplo e os dados do projeto. Campo sem dado sai vazio.">
          <div className="flex flex-col gap-5">
            {channels.includes("email") && (
              <section className="flex flex-col gap-2">
                <h3 className="text-sm font-semibold text-ink">E-mail</h3>
                <p className="text-[15px]">
                  <span className="text-ink-faint">Assunto: </span>
                  <span className="font-medium text-ink">{renderText(d.subject ?? "", ctx).replace(/\s+/g, " ").trim()}</span>
                </p>
                <Bubble>{renderText(d.body, ctx).trim()}</Bubble>
              </section>
            )}
            {channels.includes("whatsapp") && (
              <section className="flex flex-col gap-2">
                <h3 className="text-sm font-semibold text-ink">WhatsApp</h3>
                <Bubble>{wa ? renderWhatsappTemplate(wa.body, wa.waParams ?? [], ctx) : "Sem modelo do WhatsApp."}</Bubble>
              </section>
            )}
            {channels.includes("push") && (
              <section className="flex flex-col gap-2">
                <h3 className="text-sm font-semibold text-ink">Notificação</h3>
                <Bubble>
                  <strong className="block font-semibold">{renderText(d.subject || "Fecomércio-RS", ctx)}</strong>
                  {renderText(d.body, ctx).trim()}
                </Bubble>
              </section>
            )}
          </div>
        </Panel>

        <ConfirmDispatch id={d.id} fingerprint={dispatchFingerprint(d)} blocked={errors.length > 0 || count.companies === 0} />
      </div>
    );
  }

  const isAdmin = user.role === "admin";
  const live = d.status === "na_fila" || d.status === "enviando";
  const queued = channels.reduce((s, c) => s + report.channels[c].na_fila, 0);
  const [sender] = d.sentBy ? await db.select({ name: users.name }).from(users).where(eq(users.id, d.sentBy)) : [];

  return (
    <div className="flex flex-col gap-5">
      {live && <AutoRefresh seconds={10} />}
      {done && <Notice tone={done.tone}>{done.text}</Notice>}
      {header}

      <Panel title="Resumo">
        <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-[15px] sm:grid-cols-2">
          <div>
            <dt className="text-[13px] text-ink-faint">Enviado em</dt>
            <dd className="text-ink">{d.sentAt ? when(d.sentAt) : "Não enviado"}</dd>
          </div>
          <div>
            <dt className="text-[13px] text-ink-faint">Por</dt>
            <dd className="text-ink">{sender?.name ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-[13px] text-ink-faint">Descadastros a partir dele</dt>
            <dd className="tabular text-ink">{n(report.descadastros)}</dd>
          </div>
          {d.billId && (
            <div>
              <dt className="text-[13px] text-ink-faint">Empresas que atualizaram o interesse depois</dt>
              <dd className="tabular text-ink">{n(report.votaramDepois)}</dd>
            </div>
          )}
        </dl>
        {live && <p className="mt-3 text-[13px] text-ink-faint">Os números se atualizam sozinhos a cada 10 segundos enquanto houver envio.</p>}
      </Panel>

      <Panel title="Por canal" flush>
        <ul className="divide-y divide-line">
          {channels.map((c) => (
            <ChannelBlock key={c} channel={c} r={report.channels[c]} isAdmin={isAdmin} />
          ))}
        </ul>
      </Panel>

      <Panel title="Público">
        <ul className="list-disc pl-5 text-[15px] text-ink-soft">
          {audience.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      </Panel>

      <Panel title="Texto">
        <div className="flex flex-col gap-2">
          {d.subject && (
            <p className="text-[15px]">
              <span className="text-ink-faint">Assunto: </span>
              <span className="font-medium text-ink">{d.subject}</span>
            </p>
          )}
          <Bubble>{d.body}</Bubble>
          {wa && <p className="text-[13px] text-ink-faint">No WhatsApp saiu o modelo “{wa.name}”.</p>}
        </div>
      </Panel>

      {live && queued > 0 && (
        <ConfirmForm action={cancelDispatchAction} message={`Cancelar os ${n(queued)} envios que ainda estão na fila? O que já saiu não volta.`} className="flex flex-col items-start gap-2">
          <input type="hidden" name="id" value={d.id} />
          <Button type="submit" variant="danger" icon={<IconCircleX stroke={1.75} />}>
            Cancelar envios pendentes
          </Button>
          <p className="text-[13px] text-ink-faint">
            {n(queued)} {queued === 1 ? "envio ainda está" : "envios ainda estão"} na fila.
          </p>
        </ConfirmForm>
      )}
    </div>
  );
}

const ROWS: { key: keyof Omit<ChannelReport, "motivos">; label: string }[] = [
  { key: "na_fila", label: "Na fila" },
  { key: "enviado", label: "Enviadas" },
  { key: "entregue", label: "Entregues" },
  { key: "lido", label: "Lidas" },
  { key: "clicado", label: "Clicaram" },
  { key: "falhou", label: "Falharam" },
  { key: "cancelado", label: "Canceladas" },
];

function ChannelBlock({ channel, r, isAdmin }: { channel: Channel; r: ChannelReport; isAdmin: boolean }) {
  return (
    <li className="flex flex-col gap-3 px-4 py-4 sm:px-5">
      <h3 className="text-[15px] font-semibold text-ink">{CHANNEL_LABEL[channel]}</h3>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4 lg:grid-cols-7">
        {ROWS.map((row) => (
          <div key={row.key}>
            <dt className="text-[13px] text-ink-faint">{row.label}</dt>
            <dd className="tabular text-[15px] text-ink">{n(r[row.key])}</dd>
          </div>
        ))}
      </dl>
      {r.falhou > 0 && (
        <div className="text-sm">
          <p className="text-danger">
            Falha no envio: <span className="tabular">{n(r.falhou)}</span>
          </p>
          {isAdmin && r.motivos.length > 0 && (
            <ul className="mt-1 flex flex-col gap-0.5 text-[12px] text-ink-faint">
              {r.motivos.map((m) => (
                <li key={m.motivo} className="break-words">
                  <span className="tabular">{n(m.total)}</span> · {m.motivo}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </li>
  );
}
