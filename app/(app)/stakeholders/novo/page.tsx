import { requireUser } from "@/lib/auth/guard";
import { PageHeader, Panel } from "@/components/ui/layout";
import { StakeholderForm } from "../form";

export const metadata = { title: "Novo stakeholder" };

export default async function NovoStakeholderPage() {
  await requireUser();
  return (
    <div className="flex flex-col gap-6">
      <PageHeader back={{ href: "/stakeholders", label: "Stakeholders" }} title="Novo stakeholder">
        Depois de cadastrada, a pessoa pode ser marcada com @ nos registros de contato.
      </PageHeader>
      <Panel>
        <StakeholderForm />
      </Panel>
    </div>
  );
}
