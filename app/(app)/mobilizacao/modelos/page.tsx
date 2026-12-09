import Link from "next/link";
import { IconBrandWhatsapp, IconChevronRight, IconFileText, IconPlus, IconRefresh } from "@tabler/icons-react";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth/guard";
import { listTemplates, seedDefaultTemplates, type Template } from "@/lib/data/mobilization/templates";
import { Button, ButtonLink } from "@/components/ui/button";
import { EmptyState, Notice } from "@/components/ui/feedback";
import { PageHeader, Panel } from "@/components/ui/layout";
import { StatusText } from "../status";
import { syncWhatsappAction } from "./actions";
import { CHANNEL_OPTIONS, WA_STATUS } from "./fields";

export const metadata = { title: "Modelos" };

const channelNames = (t: Template) =>
  CHANNEL_OPTIONS.filter((c) => t.channels.includes(c.value))
    .map((c) => c.label)
    .join(", ");

const unmapped = (t: Template) => (t.waParams ?? []).some((p) => !p);

/** WhatsApp pronto para ler os modelos da Meta: conta e token informados. */
const whatsappConfigured = () => !!(process.env.WA_BUSINESS_ACCOUNT_ID && process.env.WA_TOKEN);

export default async function ModelosPage({ searchParams }: { searchParams: Promise<{ feito?: string; erro?: string; n?: string }> }) {
  const user = await requireUser();
  const { feito, erro, n } = await searchParams;
  const db = getDb();
  let templates = await listTemplates(db);
  if (!templates.length) {
    await seedDefaultTemplates(db, user);
    templates = await listTemplates(db);
  }
  const free = templates.filter((t) => t.kind === "livre");
  const wa = templates.filter((t) => t.kind === "whatsapp");
  const configured = whatsappConfigured();
  const isAdmin = user.role === "admin";
  const total = Number.parseInt(n ?? "", 10);

  return (
    <div className="flex flex-col gap-5">
      {feito === "arquivado" && <Notice tone="ok">Modelo arquivado. Ele não aparece mais na lista nem nos disparos.</Notice>}
      {feito === "atualizado" && (
        <Notice tone="ok">
          Modelos do WhatsApp atualizados{Number.isFinite(total) ? `: ${total === 1 ? "1 modelo lido" : `${total} modelos lidos`} na Meta` : ""}.
        </Notice>
      )}
      {erro === "meta" && <Notice tone="danger">Não foi possível ler os modelos na Meta. Tente de novo mais tarde; se continuar, confira a configuração do WhatsApp.</Notice>}

      <PageHeader
        title="Modelos"
        actions={
          <ButtonLink href="/mobilizacao/modelos/novo" icon={<IconPlus stroke={2} />}>
            Novo modelo
          </ButtonLink>
        }
      >
        <p>Textos prontos para os disparos. Os campos entre chaves, como {"{{empresa}}"}, viram os dados de cada empresa e do projeto.</p>
      </PageHeader>

      <Panel title="Modelos livres" description="Escritos e alterados pela equipe." flush>
        {free.length ? (
          <ul className="divide-y divide-line">
            {free.map((t) => (
              <li key={t.id}>
                <Link href={`/mobilizacao/modelos/${t.id}`} className="group flex min-h-16 items-center gap-3 px-4 py-3 transition-colors hover:bg-sunken sm:px-5">
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-[15px] font-medium text-ink">{t.name}</span>
                    <span className="text-[13px] text-ink-faint">{channelNames(t)}</span>
                  </span>
                  <IconChevronRight className="size-[18px] shrink-0 text-line-strong group-hover:text-brand" stroke={1.75} aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            icon={<IconFileText stroke={1.75} />}
            title="Nenhum modelo livre"
            action={
              <ButtonLink href="/mobilizacao/modelos/novo" variant="secondary">
                Criar um modelo
              </ButtonLink>
            }
          >
            Crie um texto para usar nos disparos.
          </EmptyState>
        )}
      </Panel>

      <Panel
        title="Modelos do WhatsApp"
        description="Escritos e aprovados na Meta. Aqui você só escolhe o dado de cada parâmetro."
        actions={
          configured && isAdmin ? (
            <form action={syncWhatsappAction}>
              <Button type="submit" variant="ghost" size="sm" icon={<IconRefresh stroke={1.75} />}>
                Atualizar da Meta
              </Button>
            </form>
          ) : undefined
        }
        flush
      >
        {!configured && (
          <p className="border-b border-line px-4 py-3 text-sm text-ink-soft sm:px-5">
            <StatusText tone="neutral">WhatsApp: aguardando configuração</StatusText>
          </p>
        )}
        {wa.length ? (
          <ul className="divide-y divide-line">
            {wa.map((t) => {
              const st = t.waStatus ? WA_STATUS[t.waStatus as keyof typeof WA_STATUS] : undefined;
              return (
                <li key={t.id}>
                  <Link href={`/mobilizacao/modelos/${t.id}`} className="group flex min-h-16 items-center gap-3 px-4 py-3 transition-colors hover:bg-sunken sm:px-5">
                    <span className="flex min-w-0 flex-1 flex-col gap-1">
                      <span className="text-[15px] font-medium break-all text-ink">{t.name}</span>
                      <span className="flex flex-wrap gap-x-3 gap-y-1">
                        {st ? <StatusText tone={st.tone}>{st.label}</StatusText> : <StatusText tone="neutral">Situação desconhecida</StatusText>}
                        {unmapped(t) && <StatusText tone="warn">Parâmetro sem campo</StatusText>}
                      </span>
                    </span>
                    <IconChevronRight className="size-[18px] shrink-0 text-line-strong group-hover:text-brand" stroke={1.75} aria-hidden />
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState icon={<IconBrandWhatsapp stroke={1.75} />} title="Nenhum modelo do WhatsApp">
            {configured
              ? isAdmin
                ? "Toque em “Atualizar da Meta” para trazer os modelos aprovados na conta do WhatsApp."
                : "Um administrador precisa trazer os modelos da Meta."
              : "Quando o WhatsApp estiver configurado, os modelos aprovados na Meta aparecem aqui."}
          </EmptyState>
        )}
      </Panel>
    </div>
  );
}
