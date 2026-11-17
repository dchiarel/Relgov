import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth/guard";
import { getBill } from "@/lib/data/bills";
import { isUuid } from "@/lib/ids";
import { billLabel } from "@/lib/labels";
import { isManual } from "@/lib/manual";
import { PageHeader, Panel } from "@/components/ui/layout";
import { ManualBillForm } from "../../manual-form";

export const metadata = { title: "Editar projeto" };

export default async function EditManualBillPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const bill = await getBill(getDb(), user, id);
  if (!bill || !isManual(bill)) notFound();
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={`Editar ${billLabel(bill)}`} back={{ href: `/projetos/${id}`, label: billLabel(bill) }}>
        O número não muda.
      </PageHeader>
      <Panel>
        <ManualBillForm
          billId={id}
          initial={{ kind: bill.manualKind ?? "", sphere: bill.manualSphere ?? "", title: bill.summary, description: bill.description, place: bill.place }}
        />
      </Panel>
    </div>
  );
}
