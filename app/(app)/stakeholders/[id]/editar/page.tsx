import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth/guard";
import { getStakeholder } from "@/lib/data/stakeholders";
import { PageHeader, Panel } from "@/components/ui/layout";
import { StakeholderForm } from "../../form";

export const metadata = { title: "Editar stakeholder" };

export default async function EditarStakeholderPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const s = await getStakeholder(getDb(), user, id);
  if (!s) notFound();
  return (
    <div className="flex flex-col gap-6">
      <PageHeader back={{ href: `/stakeholders/${s.id}`, label: s.name }} title="Editar stakeholder" />
      <Panel>
        <StakeholderForm
          id={s.id}
          initial={{
            name: s.name,
            role: s.role,
            organization: s.organization,
            sphere: s.sphere ?? "",
            city: s.city,
            email: s.email,
            phone: s.phone,
            notes: s.notes,
            birthDay: s.birthDay ? String(s.birthDay) : "",
            birthMonth: s.birthMonth ? String(s.birthMonth) : "",
            birthYear: s.birthYear ? String(s.birthYear) : "",
          }}
        />
      </Panel>
    </div>
  );
}
