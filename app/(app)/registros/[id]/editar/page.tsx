import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth/guard";
import { todayInSaoPaulo } from "@/lib/dates";
import { getContact } from "@/lib/data/contacts";
import { pickerData } from "@/lib/data/pickers";
import { isUuid } from "@/lib/ids";
import { Notice } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/layout";
import { ContactForm } from "../../form";

export const metadata = { title: "Editar registro" };

export default async function EditContactPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const db = getDb();
  const contact = await getContact(db, user, id);
  if (!contact) notFound();
  if (contact.authorId !== user.id) {
    return <Notice tone="warn">Só o autor pode editar este registro.</Notice>;
  }
  const data = await pickerData(
    db,
    user,
    contact.bills.map((b) => b.id),
  );

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Editar registro" back={{ href: `/projetos/${contact.bills[0]?.id ?? ""}`, label: "Voltar ao projeto" }} />
      <ContactForm
        {...data}
        today={todayInSaoPaulo()}
        initial={{
          contactId: contact.id,
          billIds: contact.bills.map((b) => b.id),
          parties: contact.parties.map((p, i) =>
            p.legislatorId
              ? { kind: "legislator" as const, legislatorId: p.legislatorId, viaAide: p.viaAide, aideName: p.aideName ?? "", result: p.result ?? undefined }
              : p.stakeholderId
                ? { kind: "stakeholder" as const, stakeholderId: p.stakeholderId, viaAide: p.viaAide, aideName: p.aideName ?? "", label: p.name, sub: p.role ?? undefined, result: p.result ?? undefined }
                : { kind: "other" as const, key: `o${i}`, otherName: p.name, otherRole: p.role ?? "", result: p.result ?? undefined },
          ),
          date: contact.contactDate,
          content: contact.content,
          status: contact.status,
          result: contact.result ?? "",
          nextAction: contact.nextAction ?? "",
          dueDate: contact.dueDate ?? "",
          requestKind: contact.requestKind ?? "",
        }}
      />
    </div>
  );
}
