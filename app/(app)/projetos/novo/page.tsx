import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth/guard";
import { listTeam } from "@/lib/data/bills";
import { NewBillForm } from "./form";

export default async function NewBillPage() {
  const user = await requireUser();
  const team = await listTeam(getDb(), user);
  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-xl font-bold">Acompanhar projeto</h1>
      <NewBillForm team={team} userId={user.id} />
    </section>
  );
}
