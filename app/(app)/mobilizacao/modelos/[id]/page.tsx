import { notFound } from "next/navigation";
import { IconArchive } from "@tabler/icons-react";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth/guard";
import { getTemplate, previewContext, type Template } from "@/lib/data/mobilization/templates";
import { renderText, type RenderContext } from "@/lib/mobilization/render";
import { Button } from "@/components/ui/button";
import { inputClass } from "@/components/ui/field";
import { Notice } from "@/components/ui/feedback";
import { PageHeader, Panel } from "@/components/ui/layout";
import { StatusText } from "../../status";
import { ConfirmForm } from "../../confirm-form";
import { archiveTemplateAction, saveWhatsappParamsAction } from "../actions";
import { FIELD_LABEL, WA_STATUS, type FieldName } from "../fields";
import { TemplateEditor } from "./editor";

export const metadata = { title: "Modelo" };

const BACK = { href: "/mobilizacao/modelos", label: "Modelos" };

/** Texto do WhatsApp com cada {{n}} trocado pelo campo escolhido (ou deixado como está, sem campo). */
function renderWhatsapp(body: string, params: string[], ctx: RenderContext) {
  return body.replace(/\{\{(\d+)\}\}/g, (whole, n: string) => {
    const field = params[Number(n) - 1] as FieldName | undefined;
    return field ? (ctx[field] ?? "") : whole;
  });
}

function Preview({ subject, body, note }: { subject?: string | null; body: string; note: string }) {
  return (
    <Panel title="Prévia" description={note}>
      <div className="flex flex-col gap-3">
        {subject && (
          <p className="text-[15px]">
            <span className="text-ink-faint">Assunto: </span>
            <span className="font-medium text-ink">{subject}</span>
          </p>
        )}
        <div className="rounded-control bg-sunken px-4 py-3 text-[15px] leading-relaxed break-words whitespace-pre-wrap text-ink">{body}</div>
      </div>
    </Panel>
  );
}

const previewNote = (billId: string | null) =>
  billId ? "Com um projeto acompanhado e uma empresa de exemplo. Mostra o texto salvo." : "Com dados de exemplo. Mostra o texto salvo.";

export default async function ModeloPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ feito?: string; erro?: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const { feito, erro } = await searchParams;

  if (id === "novo") {
    return (
      <div className="flex flex-col gap-5">
        <PageHeader back={BACK} title="Novo modelo" />
        <Panel>
          <TemplateEditor initial={{ id: "", name: "", subject: "", body: "", channels: ["email"] }} />
        </Panel>
      </div>
    );
  }

  const db = getDb();
  const t = await getTemplate(db, id);
  if (!t || t.archived) notFound();
  const { ctx, billId } = await previewContext(db);

  if (t.kind === "whatsapp") return <WhatsappTemplate t={t} ctx={ctx} billId={billId} isAdmin={user.role === "admin"} feito={feito} erro={erro} />;

  return (
    <div className="flex flex-col gap-5">
      {feito === "salvo" && <Notice tone="ok">Modelo salvo.</Notice>}
      <PageHeader back={BACK} title={t.name} />
      <Panel>
        <TemplateEditor initial={{ id: t.id, name: t.name, subject: t.subject ?? "", body: t.body, channels: t.channels }} />
      </Panel>
      <Preview subject={t.channels.includes("email") ? renderText(t.subject ?? "", ctx) : null} body={renderText(t.body, ctx)} note={previewNote(billId)} />
      <ConfirmForm action={archiveTemplateAction} message={`Arquivar o modelo “${t.name}”? Ele sai da lista e dos disparos.`}>
        <input type="hidden" name="id" value={t.id} />
        <Button type="submit" variant="danger" size="sm" icon={<IconArchive stroke={1.75} />}>
          Arquivar modelo
        </Button>
      </ConfirmForm>
    </div>
  );
}

function WhatsappTemplate({
  t,
  ctx,
  billId,
  isAdmin,
  feito,
  erro,
}: {
  t: Template;
  ctx: RenderContext;
  billId: string | null;
  isAdmin: boolean;
  feito?: string;
  erro?: string;
}) {
  const params = t.waParams ?? [];
  const st = t.waStatus ? WA_STATUS[t.waStatus as keyof typeof WA_STATUS] : undefined;
  const missing = params.filter((p) => !p).length;
  return (
    <div className="flex flex-col gap-5">
      {feito === "mapeado" && <Notice tone="ok">Campos salvos.</Notice>}
      {erro === "mapeamento" && <Notice tone="danger">Não foi possível salvar os campos: o modelo pode ter mudado na Meta. Recarregue a página e tente de novo.</Notice>}

      <PageHeader back={BACK} kicker={st ? <StatusText tone={st.tone}>{st.label}</StatusText> : undefined} title={<span className="break-all">{t.name}</span>}>
        <p>Modelo do WhatsApp, escrito e aprovado na Meta. O texto só muda lá; depois, “Atualizar da Meta” traz a versão nova.</p>
      </PageHeader>

      <Panel title="Texto na Meta" description={t.waLanguage ? `Idioma: ${t.waLanguage}` : undefined}>
        <div className="rounded-control bg-sunken px-4 py-3 text-[15px] leading-relaxed break-words whitespace-pre-wrap text-ink">{t.body || "Sem texto."}</div>
      </Panel>

      {params.length > 0 && (
        <Panel title="Campos dos parâmetros" description="Escolha o dado que preenche cada parâmetro na hora do envio.">
          <div className="flex flex-col gap-4">
            {missing > 0 && (
              <Notice tone="warn">
                {missing === 1 ? "Um parâmetro está sem campo" : `${missing} parâmetros estão sem campo`}: a mensagem sairia com o espaço vazio.
              </Notice>
            )}
            {isAdmin ? (
              <form action={saveWhatsappParamsAction} className="flex flex-col gap-3">
                <input type="hidden" name="id" value={t.id} />
                {params.map((p, i) => (
                  <label key={i} className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-4">
                    <span className="tabular w-16 shrink-0 text-sm font-medium text-ink">{`{{${i + 1}}}`}</span>
                    <select name="param" defaultValue={p} className={`${inputClass} sm:max-w-72`}>
                      <option value="">Sem campo</option>
                      {(Object.keys(FIELD_LABEL) as FieldName[]).map((f) => (
                        <option key={f} value={f}>
                          {FIELD_LABEL[f]}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
                <Button type="submit" className="sm:self-start">
                  Salvar campos
                </Button>
              </form>
            ) : (
              <dl className="flex flex-col gap-2 text-[15px]">
                {params.map((p, i) => (
                  <div key={i} className="flex gap-4">
                    <dt className="tabular w-16 shrink-0 font-medium text-ink">{`{{${i + 1}}}`}</dt>
                    <dd className="text-ink-soft">{p ? (FIELD_LABEL[p as FieldName] ?? p) : "Sem campo"}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
        </Panel>
      )}

      <Preview body={renderWhatsapp(t.body, params, ctx)} note={previewNote(billId)} />
    </div>
  );
}
