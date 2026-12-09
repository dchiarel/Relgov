import Link from "next/link";
import QRCode from "qrcode";
import { IconBrandWhatsapp, IconCheck, IconMessages, IconPlus, IconSend } from "@tabler/icons-react";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth/guard";
import { ORIGINS, ORIGIN_LABEL, STATUSES, mobilizationSummary } from "@/lib/data/mobilization/companies";
import { listDispatches } from "@/lib/data/mobilization/dispatches";
import { listWaitingConversations, type WaitingConversation } from "@/lib/data/mobilization/bot";
import { publicWhatsappNumber, whatsappLink } from "@/lib/mobilization/render";
import { lastMonths } from "@/lib/mobilization/months";
import { formatDateTime } from "@/lib/labels";
import { Button, ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/feedback";
import { PageHeader, Panel } from "@/components/ui/layout";
import { CompanyStatus } from "./status";
import { DispatchStatus, channelList, countsText, projectName, when } from "./disparos/labels";
import { resolveConversationAction } from "./actions";
import { ReplyForm } from "./reply-form";

export const metadata = { title: "Mobilização" };

const n = (x: number) => x.toLocaleString("pt-BR");
const formatPhone = (p: string) => p.replace(/^55(\d{2})(\d{4,5})(\d{4})$/, "($1) $2-$3");

export default async function MobilizacaoPage() {
  await requireUser();
  const db = getDb();
  const now = new Date();
  const [summary, recent, waiting] = await Promise.all([mobilizationSummary(db), listDispatches(db, { limit: 5 }), listWaitingConversations(db)]);
  const months = lastMonths(summary.confirmedByMonth, now, 12);
  const totalCompanies = STATUSES.reduce((s, k) => s + summary.byStatus[k], 0);
  const number = publicWhatsappNumber();
  const link = number ? whatsappLink() : "";
  const qr = link ? await QRCode.toString(link, { type: "svg", margin: 1, errorCorrectionLevel: "M" }) : "";

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Mobilização"
        actions={
          <ButtonLink href="/mobilizacao/disparos/novo" icon={<IconPlus stroke={2} />}>
            Novo disparo
          </ButtonLink>
        }
      >
        <p>Empresas cadastradas para receber os alertas, os disparos feitos e as conversas que pedem a equipe.</p>
      </PageHeader>

      {waiting.length > 0 && (
        <Panel title="Conversas aguardando a equipe" icon={<IconMessages stroke={1.75} />} description={`${waiting.length} ${waiting.length === 1 ? "conversa" : "conversas"}`} flush>
          <ul className="divide-y divide-line">
            {waiting.map((c) => (
              <Conversation key={c.phone} c={c} now={now} />
            ))}
          </ul>
        </Panel>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Panel title="Empresas por situação" description={`${n(totalCompanies)} no cadastro`} flush>
          <ul className="divide-y divide-line">
            {STATUSES.map((s) => (
              <li key={s}>
                <Link href={`/mobilizacao/empresas?situacao=${s}`} className="flex min-h-12 items-center justify-between gap-3 px-4 py-2.5 transition-colors hover:bg-sunken sm:px-5">
                  <CompanyStatus status={s} />
                  <span className="tabular text-[15px] font-medium text-ink">
                    {n(summary.byStatus[s])}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Panel>

        <Panel title="Empresas por origem" flush>
          <ul className="divide-y divide-line">
            {ORIGINS.map((o) => (
              <li key={o} className="flex min-h-12 items-center justify-between gap-3 px-4 py-2.5 sm:px-5">
                <span className="text-[15px] text-ink-soft">{ORIGIN_LABEL[o]}</span>
                <span className="tabular text-[15px] font-medium text-ink">{n(summary.byOrigin[o])}</span>
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      <Panel title="Confirmadas por mês" description="Empresas que confirmaram o cadastro, nos últimos 12 meses">
        <MonthBars months={months} />
      </Panel>

      <Panel
        title="Últimos disparos"
        flush
        actions={
          <Link href="/mobilizacao/disparos" className="flex h-9 items-center rounded-control px-2.5 text-sm font-medium text-brand hover:bg-brand-soft">
            Ver todos
          </Link>
        }
      >
        {recent.rows.length ? (
          <ul className="divide-y divide-line">
            {recent.rows.map((r) => {
              const project = projectName(r);
              const numbers = countsText(r.counts);
              return (
                <li key={r.id}>
                  <Link
                    href={r.status === "rascunho" ? `/mobilizacao/disparos/novo?rascunho=${r.id}` : `/mobilizacao/disparos/${r.id}`}
                    className="flex items-start gap-3 px-4 py-3 transition-colors hover:bg-sunken sm:px-5"
                  >
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="text-[15px] font-medium text-ink">{r.subject || (project ? `Disparo sobre ${project}` : "Disparo sem assunto")}</span>
                      <span className="text-[13px] text-ink-faint">
                        <time className="tabular">{when(r.sentAt ?? r.createdAt)}</time> · {channelList(r.channels)}
                        {numbers && ` · ${numbers}`}
                      </span>
                    </span>
                    <DispatchStatus status={r.status} />
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState icon={<IconSend stroke={1.75} />} title="Nenhum disparo ainda">
            Use Novo disparo para levar uma mensagem às empresas cadastradas.
          </EmptyState>
        )}
      </Panel>

      <Panel title="Divulgação" icon={<IconBrandWhatsapp stroke={1.75} />} description="Para a empresa se cadastrar pelo WhatsApp">
        {link ? (
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
            <div
              className="size-44 shrink-0 rounded-control border border-line bg-white p-2 [&>svg]:size-full"
              role="img"
              aria-label={`Código QR que abre a conversa com o WhatsApp ${formatPhone(number)}`}
              // SVG gerado aqui no servidor pela biblioteca qrcode, a partir do nosso próprio endereço.
              dangerouslySetInnerHTML={{ __html: qr }}
            />
            <div className="flex min-w-0 flex-col gap-2 text-[15px]">
              <p className="text-ink-soft">Quem lê o código ou abre o link começa a conversa com o robô, que faz o cadastro.</p>
              <a href={link} target="_blank" rel="noreferrer" className="font-medium break-all text-brand hover:underline">
                {link}
              </a>
              <p className="text-[13px] text-ink-faint">Número: {formatPhone(number)}</p>
            </div>
          </div>
        ) : (
          <p className="text-[15px] text-ink-soft">Número do WhatsApp ainda não configurado</p>
        )}
      </Panel>
    </div>
  );
}

/** Barras horizontais, uma por mês, com o valor escrito ao lado. Uma cor só. */
function MonthBars({ months }: { months: { month: string; label: string; n: number }[] }) {
  const max = Math.max(1, ...months.map((m) => m.n));
  const total = months.reduce((s, m) => s + m.n, 0);
  return (
    <figure className="flex flex-col gap-3">
      <table className="w-full border-collapse text-sm">
        <caption className="sr-only">Empresas confirmadas por mês</caption>
        <thead className="sr-only">
          <tr>
            <th scope="col">Mês</th>
            <th scope="col">Confirmadas</th>
          </tr>
        </thead>
        <tbody>
          {months.map((m) => (
            <tr key={m.month}>
              <th scope="row" className="w-16 py-1 pr-3 text-left font-normal whitespace-nowrap text-ink-soft tabular">
                {m.label}
              </th>
              <td className="py-1">
                <div className="flex items-center gap-2">
                  <div className="h-4 min-w-0 flex-1">
                    {m.n > 0 && <div className="h-full rounded-sm bg-brand" style={{ width: `${(m.n / max) * 100}%` }} aria-hidden />}
                  </div>
                  <span className="w-12 shrink-0 text-right font-medium text-ink tabular">{n(m.n)}</span>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <figcaption className="text-[13px] text-ink-faint">
        {total ? `${n(total)} ${total === 1 ? "confirmação" : "confirmações"} no período.` : "Nenhuma confirmação no período."}
      </figcaption>
    </figure>
  );
}

function Conversation({ c, now }: { c: WaitingConversation; now: Date }) {
  const open = c.windowUntil > now;
  const who = [c.personName, c.companyName].filter(Boolean).join(" · ") || "Contato sem cadastro";
  return (
    <li className="flex flex-col gap-3 px-4 py-4 sm:px-5">
      <div>
        <p className="text-[15px] font-medium text-ink">{who}</p>
        <p className="text-[13px] text-ink-faint tabular">{formatPhone(c.phone)}</p>
      </div>
      <ol className="flex flex-col gap-1.5">
        {c.messages.map((m) => (
          <li key={m.id} className={`max-w-[85%] rounded-control px-3 py-2 text-sm ${m.direction === "in" ? "self-start bg-sunken text-ink" : "self-end bg-brand-soft text-brand-deep"}`}>
            <span className="sr-only">{m.direction === "in" ? "Empresa: " : "Fecomércio-RS: "}</span>
            <span className="break-words whitespace-pre-wrap">{m.body}</span>
            <time className="mt-0.5 block text-[12px] text-ink-faint tabular">{formatDateTime(m.at)}</time>
          </li>
        ))}
      </ol>
      {open ? (
        <ReplyForm phone={c.phone} label={`Resposta para ${c.personName ?? formatPhone(c.phone)}`} />
      ) : (
        <p className="text-sm text-ink-soft">A janela de 24 horas fechou; a empresa precisa escrever de novo.</p>
      )}
      <form action={resolveConversationAction}>
        <input type="hidden" name="phone" value={c.phone} />
        <Button type="submit" variant="ghost" size="sm" icon={<IconCheck stroke={1.75} />}>
          Marcar como resolvida
        </Button>
      </form>
    </li>
  );
}
