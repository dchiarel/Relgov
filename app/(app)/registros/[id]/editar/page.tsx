import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth/guard";
import { todayInSaoPaulo } from "@/lib/dates";
import { getContact } from "@/lib/data/contacts";
import { pickerData } from "@/lib/data/pickers";
import { isUuid } from "@/lib/ids";
import { ContactForm } from "../../form";

export default async function EditContactPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const db = getDb();
  const contact = await getContact(db, user, id);
  if (!contact) notFound();
  if (contact.authorId !== user.id) {
    return <p className="rounded-lg bg-white p-4 text-sm">Só o autor pode editar este registro.</p>;
  }
  const data = await pickerData(
    db,
    user,
    contact.bills.map((b) => b.id),
  );

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-xl font-bold">Editar registro</h1>
      <ContactForm
        {...data}
        today={todayInSaoPaulo()}
        initial={{
          contactId: contact.id,
          billIds: contact.bills.map((b) => b.id),
          parties: contact.parties.map((p, i) =>
            p.legislatorId
              ? { kind: "legislator" as const, legislatorId: p.legislatorId, viaAide: p.viaAide, aideName: p.aideName ?? "" }
              : { kind: "other" as const, key: `o${i}`, otherName: p.name, otherRole: p.role ?? "" },
          ),
          date: contact.contactDate,
          content: contact.content,
          status: contact.status,
          result: contact.result ?? "",
          nextAction: contact.nextAction ?? "",
          dueDate: contact.dueDate ?? "",
        }}
      />
    </section>
  );
}
