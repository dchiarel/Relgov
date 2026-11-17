import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth/guard";
import { listTeam } from "@/lib/data/bills";
import { PageHeader, Panel } from "@/components/ui/layout";
import { NewBillForm } from "./form";

export const metadata = { title: "Acompanhar projeto" };

export default async function NewBillPage() {
  const user = await requireUser();
  const team = await listTeam(getDb(), user);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Acompanhar projeto" back={{ href: "/projetos", label: "Projetos" }}>
        Ementa e autoria são buscadas na fonte oficial da Casa.
      </PageHeader>
      <Panel>
        <NewBillForm team={team} userId={user.id} />
      </Panel>
    </div>
  );
}
