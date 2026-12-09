import Link from "next/link";
import { notFound } from "next/navigation";
import { IconMail, IconPhone, IconUserOff } from "@tabler/icons-react";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth/guard";
import { ORIGIN_LABEL, getCompany, type Channel, type ConsentInfo, type Origin } from "@/lib/data/mobilization/companies";
import { formatCnpj } from "@/lib/mobilization/ids";
import { billLabel, formatDateTime } from "@/lib/labels";
import { Button } from "@/components/ui/button";
import { EmptyState, Notice } from "@/components/ui/feedback";
import { PageHeader, Panel } from "@/components/ui/layout";
import { CompanyStatus, StatusText, type Tone } from "../../status";
import { ConfirmForm } from "../../confirm-form";
import { unsubscribeCompanyAction } from "../actions";

export const metadata = { title: "Empresa" };

const CHANNEL_LABEL: Record<Channel, string> = { whatsapp: "WhatsApp", email: "E-mail", push: "Notificação" };
const CHANNELS: Channel[] = ["whatsapp", "email", "push"];
const SOURCE_LABEL: Record<string, string> = {
  robo: "pelo robô",
  representa: "pelo Representa+",
  manual: "pela equipe",
  descadastro: "pelo descadastro",
};
const DELIVERY: Record<string, { label: string; tone: Tone }> = {
  na_fila: { label: "Na fila", tone: "neutral" },
  enviado: { label: "Enviada", tone: "neutral" },
  entregue: { label: "Entregue", tone: "ok" },
  lido: { label: "Lida", tone: "ok" },
  falhou: { label: "Falhou", tone: "danger" },
  cancelado: { label: "Cancelada", tone: "neutral" },
};
const STANCE: Record<string, string> = { apoia: "Apoia", nao_apoia: "Não apoia" };

const day = (d: Date) => formatDateTime(d).slice(0, 10);

function consentLine(channel: Channel, c: ConsentInfo | null) {
  if (!c) return `${CHANNEL_LABEL[channel]}: sem registro`;
  const source = SOURCE_LABEL[c.source] ?? c.source;
  return `${CHANNEL_LABEL[channel]}: ${c.granted ? "sim" : "não"} desde ${day(c.at)}, ${source}`;
}

const formatPhone = (p: string) => p.replace(/^55(\d{2})(\d{4,5})(\d{4})$/, "($1) $2-$3");

export default async function EmpresaPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ feito?: string }>;
}) {
  const user = await requireUser();
  const { id } = await params;
  const { feito } = await searchParams;
  const data = await getCompany(getDb(), id);
  if (!data) notFound();
  const { company: c, people, interests, deliveries } = data;
  const isAdmin = user.role === "admin";

  return (
    <div className="flex flex-col gap-5">
      {feito === "descadastrada" && <Notice tone="ok">Empresa descadastrada. Ninguém dela recebe mais avisos.</Notice>}

      <PageHeader back={{ href: "/mobilizacao/empresas", label: "Empresas" }} kicker={<CompanyStatus status={c.status} />} title={c.legalName}>
        {c.tradeName && <p>{c.tradeName}</p>}
      </PageHeader>

      <Panel title="Dados">
        <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-[15px] sm:grid-cols-2">
          <div>
            <dt className="text-[13px] text-ink-faint">CNPJ</dt>
            <dd className="tabular text-ink">{formatCnpj(c.cnpj)}</dd>
          </div>
          <div>
            <dt className="text-[13px] text-ink-faint">Município</dt>
            <dd className="text-ink">{[c.city, c.uf].filter(Boolean).join(" · ") || "Não informado"}</dd>
          </div>
          <div>
            <dt className="text-[13px] text-ink-faint">Origem</dt>
            <dd className="text-ink">{ORIGIN_LABEL[c.origin as Origin] ?? c.origin}</dd>
          </div>
          <div>
            <dt className="text-[13px] text-ink-faint">Confirmada em</dt>
            <dd className="text-ink">{c.confirmedAt ? day(c.confirmedAt) : "Ainda não confirmou"}</dd>
          </div>
          {c.cnae && (
            <div>
              <dt className="text-[13px] text-ink-faint">CNAE</dt>
              <dd className="tabular text-ink">{c.cnae}</dd>
            </div>
          )}
          <div>
            <dt className="text-[13px] text-ink-faint">Cadastrada em</dt>
            <dd className="text-ink">{day(c.createdAt)}</dd>
          </div>
        </dl>
      </Panel>

      <Panel title="Pessoas" flush>
        {people.length ? (
          <ul className="divide-y divide-line">
            {people.map((p) => (
              <li key={p.id} className="flex flex-col gap-1.5 px-4 py-3.5 sm:px-5">
                <p className="text-[15px] font-medium text-ink">
                  {p.name}
                  {p.role && <span className="font-normal text-ink-faint"> · {p.role}</span>}
                </p>
                <div className="flex flex-col gap-0.5 text-sm text-ink-soft sm:flex-row sm:flex-wrap sm:gap-x-4">
                  {p.phone && (
                    <span className="flex items-center gap-1.5">
                      <IconPhone className="size-4 shrink-0 text-ink-faint" stroke={1.75} aria-hidden />
                      <span className="tabular">{formatPhone(p.phone)}</span>
                      {p.invalidPhone && <span className="text-danger">(inválido)</span>}
                    </span>
                  )}
                  {p.email && (
                    <span className="flex min-w-0 items-center gap-1.5">
                      <IconMail className="size-4 shrink-0 text-ink-faint" stroke={1.75} aria-hidden />
                      <span className="break-all">{p.email}</span>
                      {p.invalidEmail && <span className="text-danger">(inválido)</span>}
                    </span>
                  )}
                </div>
                <ul className="flex flex-col gap-0.5 text-[13px] text-ink-soft">
                  {CHANNELS.map((ch) => (
                    <li key={ch}>{consentLine(ch, p.consentInfo[ch])}</li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-4 py-4 text-sm text-ink-soft sm:px-5">Nenhuma pessoa de contato cadastrada.</p>
        )}
      </Panel>

      <Panel title="Interesses" flush>
        {interests.length ? (
          <ul className="divide-y divide-line">
            {interests.map((i) => (
              <li key={i.billId} className="flex flex-col gap-0.5 px-4 py-3 sm:px-5">
                <Link href={`/projetos/${i.billId}`} className="w-fit text-[15px] font-medium text-ink hover:text-brand">
                  {i.nickname || billLabel(i)}
                  {i.nickname && <span className="font-normal text-ink-faint"> · {billLabel(i)}</span>}
                </Link>
                <p className="text-[13px] text-ink-soft">
                  {[
                    i.following ? "Acompanha" : "Não acompanha",
                    i.stance ? STANCE[i.stance] ?? i.stance : "Sem posição",
                    i.relevance ? `Relevância ${i.relevance} de 5` : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-4 py-4 text-sm text-ink-soft sm:px-5">A empresa ainda não indicou projetos de interesse.</p>
        )}
      </Panel>

      <Panel title="Últimas mensagens" flush>
        {deliveries.length ? (
          <ul className="divide-y divide-line">
            {deliveries.map((d) => {
              const st = DELIVERY[d.status] ?? { label: d.status, tone: "neutral" as Tone };
              const bill = d.billType && d.billNumber && d.billYear ? d.billNickname || billLabel({ type: d.billType, number: d.billNumber, year: d.billYear }) : null;
              return (
                <li key={d.id} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4 sm:px-5">
                  <div className="min-w-0">
                    <p className="text-[15px] text-ink">{d.subject || bill || "Mensagem"}</p>
                    <p className="text-[13px] text-ink-faint">
                      {CHANNEL_LABEL[d.channel as Channel] ?? d.channel} · {d.personName}
                      {bill && d.subject && ` · ${bill}`}
                      {" · "}
                      <time className="tabular">{formatDateTime(d.sentAt ?? d.nextAttemptAt)}</time>
                    </p>
                    {d.status === "falhou" && (
                      <>
                        <p className="mt-0.5 text-[13px] text-danger">Falha no envio</p>
                        {isAdmin && d.error && <p className="text-[12px] break-words text-ink-faint">{d.error}</p>}
                      </>
                    )}
                  </div>
                  <StatusText tone={st.tone}>{st.label}</StatusText>
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState icon={<IconMail stroke={1.75} />} title="Nenhuma mensagem enviada">
            Os avisos enviados a esta empresa nos disparos aparecem aqui.
          </EmptyState>
        )}
      </Panel>

      {isAdmin && c.status !== "descadastrado" && (
        <ConfirmForm
          action={unsubscribeCompanyAction}
          message={`Descadastrar ${c.legalName}? Ninguém da empresa receberá mais avisos.`}
          className="flex flex-col items-start gap-2"
        >
          <input type="hidden" name="id" value={c.id} />
          <Button type="submit" variant="danger" icon={<IconUserOff stroke={1.75} />}>
            Descadastrar empresa
          </Button>
          <p className="text-[13px] text-ink-faint">A empresa deixa de receber avisos por todos os canais.</p>
        </ConfirmForm>
      )}
    </div>
  );
}
