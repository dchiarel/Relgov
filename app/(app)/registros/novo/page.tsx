import { IconFileText } from "@tabler/icons-react";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth/guard";
import { todayInSaoPaulo } from "@/lib/dates";
import { pickerData } from "@/lib/data/pickers";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/feedback";
import { PageHeader, Panel } from "@/components/ui/layout";
import { ContactForm } from "../form";

export const metadata = { title: "Novo registro" };

export default async function NewContactPage({ searchParams }: { searchParams: Promise<{ projeto?: string; parlamentar?: string; stakeholder?: string }> }) {
  const user = await requireUser();
  const { projeto, parlamentar, stakeholder } = await searchParams;
  const data = await pickerData(getDb(), user, projeto ? [projeto] : []);
  const today = todayInSaoPaulo();
  const billIds = projeto && data.bills.some((b) => b.id === projeto) ? [projeto] : [];
  const stk = stakeholder ? data.people.find((p) => p.kind === "stakeholder" && p.id === stakeholder) : undefined;
  const parties =
    parlamentar && data.legislators.some((l) => l.id === parlamentar)
      ? [{ kind: "legislator" as const, legislatorId: parlamentar, viaAide: false, aideName: "" }]
      : stk
        ? [{ kind: "stakeholder" as const, stakeholderId: stk.id, viaAide: false, aideName: "", label: stk.label, sub: stk.sub }]
        : [];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Novo registro">Projeto, com quem você falou e o que foi conversado.</PageHeader>
      {!data.hasBills ? (
        <Panel flush>
          <EmptyState
            icon={<IconFileText stroke={1.75} />}
            title="Nenhum projeto acompanhado ainda"
            action={<ButtonLink href="/projetos/novo" variant="secondary">Acompanhar projeto</ButtonLink>}
          >
            Todo registro fica ligado a um projeto. Comece acompanhando o primeiro.
          </EmptyState>
        </Panel>
      ) : (
        <ContactForm {...data} today={today} initial={{ billIds, parties, date: today, content: "", status: "done", result: "", nextAction: "", dueDate: "" }} />
      )}
    </div>
  );
}
