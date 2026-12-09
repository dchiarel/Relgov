import { desc } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { consentTexts } from "@/db/schema";
import { requireAdmin } from "@/lib/auth/guard";
import { CONSENT_TEXT_VERSION } from "@/lib/data/mobilization/companies";
import { DEFAULT_LIMITS } from "@/lib/data/mobilization/worker";
import { channelStatus } from "@/lib/mobilization/channels";
import { publicWhatsappNumber } from "@/lib/mobilization/render";
import { formatDateTime } from "@/lib/labels";
import { PageHeader, Panel } from "@/components/ui/layout";
import { StatusText } from "../../mobilizacao/status";
import { CHANNELS, CHANNEL_LABEL } from "../../mobilizacao/disparos/audience-input";

export const metadata = { title: "Mobilização · Administração" };

const yes = (v: string | undefined) => (v ? "Configurado" : "Não configurado");

/** Situação da mobilização lida do ambiente do servidor. Nada aqui se altera pela tela. */
export default async function AdminMobilizacaoPage() {
  await requireAdmin();
  const status = channelStatus();
  const env = process.env;
  const number = publicWhatsappNumber();
  const texts = await getDb().select().from(consentTexts).orderBy(desc(consentTexts.createdAt));
  const current = texts.find((t) => t.version === CONSENT_TEXT_VERSION);
  const older = texts.filter((t) => t.version !== CONSENT_TEXT_VERSION);
  const emailDev = !env.MOB_SMTP_HOST && env.NODE_ENV !== "production";

  return (
    <div className="flex flex-col gap-5">
      <PageHeader back={{ href: "/admin", label: "Administração" }} title="Mobilização">
        <p>Como estão os canais de envio. Estes dados vêm da configuração do servidor e só mudam por lá.</p>
      </PageHeader>

      <Panel title="Canais" flush>
        <ul className="divide-y divide-line">
          {CHANNELS.map((c) => (
            <li key={c} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
              <span className="text-[15px] font-medium text-ink">{CHANNEL_LABEL[c]}</span>
              <span className="flex flex-col gap-0.5 sm:items-end">
                <StatusText tone={status[c] === "pronto" ? "ok" : "warn"}>{status[c] === "pronto" ? "Pronto" : "Aguardando configuração"}</StatusText>
                <span className="text-[13px] text-ink-faint">Até {DEFAULT_LIMITS[c].toLocaleString("pt-BR")} envios por minuto</span>
              </span>
            </li>
          ))}
        </ul>
        {emailDev && (
          <p className="border-t border-line px-4 py-3 text-[13px] text-ink-faint sm:px-5">
            Ambiente de desenvolvimento sem servidor de e-mail: os e-mails da mobilização aparecem só no registro do servidor.
          </p>
        )}
      </Panel>

      <Panel title="Configuração">
        <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-[15px] sm:grid-cols-2">
          <div>
            <dt className="text-[13px] text-ink-faint">Número público do WhatsApp</dt>
            <dd className="tabular text-ink">{number || "Número do WhatsApp ainda não configurado"}</dd>
          </div>
          <div>
            <dt className="text-[13px] text-ink-faint">Remetente dos e-mails</dt>
            <dd className="break-all text-ink">{env.MOB_MAIL_FROM || "Não configurado"}</dd>
          </div>
          <div>
            <dt className="text-[13px] text-ink-faint">Telefone de teste do WhatsApp</dt>
            <dd className="text-ink">{yes(env.WA_TEST_PHONE)}</dd>
          </div>
          <div>
            <dt className="text-[13px] text-ink-faint">Contato de ajuda no robô</dt>
            <dd className="text-ink">{env.MOB_HELP_CONTACT?.trim() || "Não configurado"}</dd>
          </div>
          <div>
            <dt className="text-[13px] text-ink-faint">Endereço do aplicativo nos links</dt>
            <dd className="break-all text-ink">{env.APP_URL || "Não configurado (usa http://localhost:3000)"}</dd>
          </div>
        </dl>
      </Panel>

      <Panel title="Texto de consentimento" description={`Versão atual: ${CONSENT_TEXT_VERSION}`}>
        <div className="flex flex-col gap-3">
          {current ? (
            <>
              <div className="rounded-control bg-sunken px-4 py-3 text-[15px] leading-relaxed whitespace-pre-wrap text-ink">{current.body}</div>
              <p className="text-[13px] text-ink-faint">Gravado em {formatDateTime(current.createdAt)}. Cada autorização guarda a versão que a pessoa aceitou.</p>
            </>
          ) : (
            <p className="text-[15px] text-ink-soft">Ainda não gravado. O texto é gravado na primeira conversa com o robô.</p>
          )}
          <p className="text-[13px] text-ink-faint">
            Uma nova versão do texto é publicada pela equipe técnica, com um novo número de versão. As autorizações já dadas continuam valendo com o texto que a pessoa aceitou.
          </p>
        </div>
      </Panel>

      {older.length > 0 && (
        <Panel title="Versões anteriores" flush>
          <ul className="divide-y divide-line">
            {older.map((t) => (
              <li key={t.version} className="flex flex-col gap-1.5 px-4 py-3 sm:px-5">
                <p className="text-sm font-medium text-ink">
                  {t.version} <span className="font-normal text-ink-faint">· {formatDateTime(t.createdAt)}</span>
                </p>
                <p className="text-sm whitespace-pre-wrap text-ink-soft">{t.body}</p>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </div>
  );
}
