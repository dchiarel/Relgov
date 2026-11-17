import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth/guard";
import { listContactsForLegislator } from "@/lib/data/contacts";
import { getLegislator } from "@/lib/data/pickers";
import { isUuid } from "@/lib/ids";
import { houseLabel } from "@/lib/labels";
import { ContactList } from "@/components/contact-list";

export default async function LegislatorPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const db = getDb();
  const legislator = await getLegislator(db, user, id);
  if (!legislator) notFound();
  const contacts = await listContactsForLegislator(db, user, id);

  return (
    <section className="flex flex-col gap-4">
      <div>
        <p className="text-xs text-slate-500">
          {houseLabel(legislator.house)}
          {legislator.party && ` · ${legislator.party}`}
          {legislator.house !== "alrs" && legislator.state && `-${legislator.state}`}
        </p>
        <h1 className="text-xl font-bold">{legislator.name}</h1>
        {!legislator.active && <p className="mt-1 text-xs text-slate-500">Fora de exercício.</p>}
      </div>
      <Link
        href={`/registros/novo?parlamentar=${legislator.id}`}
        className="flex h-12 items-center justify-center rounded-lg bg-brand text-base font-semibold text-white"
      >
        Registrar contato
      </Link>
      <h2 className="text-base font-semibold">Histórico de contatos</h2>
      <ContactList contacts={contacts} userId={user.id} empty="Nenhum contato registrado com este parlamentar." />
    </section>
  );
}
