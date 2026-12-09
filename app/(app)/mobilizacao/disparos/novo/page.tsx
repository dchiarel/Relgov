import { notFound, redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { dispatches } from "@/db/schema";
import { requireUser } from "@/lib/auth/guard";
import { isUuid } from "@/lib/ids";
import type { AudienceFilter, Channel } from "@/lib/data/mobilization/audience";
import { listCompanyCities, listTopics } from "@/lib/data/mobilization/companies";
import { dispatchPreviewContext, ensureDefaultTemplates, listTemplates } from "@/lib/data/mobilization/templates";
import { billOptions } from "@/lib/data/pickers";
import { channelStatus } from "@/lib/mobilization/channels";
import { PageHeader } from "@/components/ui/layout";
import { audienceToInput, parseChannels } from "../audience-input";
import { DispatchForm, type DispatchInitial } from "./dispatch-form";

export const metadata = { title: "Novo disparo" };

const one = (v: unknown) => (typeof v === "string" ? v : "");

export default async function NovoDisparoPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const rascunho = one(sp.rascunho);
  const projeto = one(sp.projeto);
  const db = getDb();

  let initial: DispatchInitial;
  if (rascunho) {
    if (!isUuid(rascunho)) notFound();
    const [d] = await db.select().from(dispatches).where(eq(dispatches.id, rascunho));
    if (!d) notFound();
    if (d.status !== "rascunho") redirect(`/mobilizacao/disparos/${d.id}`);
    const [bill] = d.billId ? await billOptions(db, [d.billId]) : [];
    initial = {
      id: d.id,
      bill: bill ?? null,
      audience: audienceToInput(d.audience as AudienceFilter),
      channels: parseChannels(d.channels),
      templateId: d.templateId ?? "",
      subject: d.subject ?? "",
      body: d.body,
    };
  } else {
    const [bill] = projeto && isUuid(projeto) ? await billOptions(db, [projeto]) : [];
    initial = {
      id: "",
      bill: bill ?? null,
      audience: { ...audienceToInput(null), billId: bill?.id ?? "" },
      channels: [],
      templateId: "",
      subject: "",
      body: "",
    };
  }

  const status = channelStatus();
  // Canal sem configuração não fica marcado (nem num rascunho antigo).
  initial.channels = initial.channels.filter((c: Channel) => status[c] === "pronto");
  await ensureDefaultTemplates(db, user);
  const [templates, topics, cities, ctx] = await Promise.all([
    listTemplates(db),
    listTopics(db),
    listCompanyCities(db),
    dispatchPreviewContext(db, initial.bill?.id ?? null),
  ]);

  return (
    <div className="flex flex-col gap-5">
      <PageHeader back={{ href: "/mobilizacao/disparos", label: "Disparos" }} title={initial.id ? "Rascunho de disparo" : "Novo disparo"}>
        <p>Escolha quem recebe, por quais canais e com que texto. Antes de sair, há uma tela de confirmação.</p>
      </PageHeader>
      <DispatchForm
        initial={initial}
        status={status}
        topics={topics.filter((t) => t.active || initial.audience.topicIds.includes(t.id)).map((t) => ({ id: t.id, name: t.name }))}
        cities={initial.audience.city && !cities.includes(initial.audience.city) ? [...cities, initial.audience.city] : cities}
        freeTemplates={templates.filter((t) => t.kind === "livre").map((t) => ({ id: t.id, name: t.name, subject: t.subject ?? "", body: t.body }))}
        waTemplates={templates
          .filter((t) => t.kind === "whatsapp" && (t.waStatus === "aprovado" || t.id === initial.templateId))
          .map((t) => ({ id: t.id, name: t.name, body: t.body, params: t.waParams ?? [] }))}
        initialContext={ctx}
      />
    </div>
  );
}
