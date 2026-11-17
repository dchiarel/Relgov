import Link from "next/link";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth/guard";
import { todayInSaoPaulo } from "@/lib/dates";
import { pickerData } from "@/lib/data/pickers";
import { ContactForm } from "../form";

export default async function NewContactPage({
  searchParams,
}: {
  searchParams: Promise<{ projeto?: string; parlamentar?: string }>;
}) {
  const user = await requireUser();
  const { projeto, parlamentar } = await searchParams;
  const data = await pickerData(getDb(), user);
  const today = todayInSaoPaulo();
  const billIds = projeto && data.bills.some((b) => b.id === projeto) ? [projeto] : [];
  const parties =
    parlamentar && data.legislators.some((l) => l.id === parlamentar)
      ? [{ kind: "legislator" as const, legislatorId: parlamentar, viaAide: false, aideName: "" }]
      : [];

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-xl font-bold">Novo registro</h1>
      {data.bills.length === 0 ? (
        <p className="rounded-lg bg-white p-4 text-sm">
          Nenhum projeto acompanhado ainda.{" "}
          <Link href="/projetos/novo" className="text-brand underline">
            Acompanhe um projeto
          </Link>{" "}
          para poder registrar contatos.
        </p>
      ) : (
        <ContactForm
          {...data}
          today={today}
          initial={{ billIds, parties, date: today, content: "", status: "done", result: "", nextAction: "", dueDate: "" }}
        />
      )}
    </section>
  );
}
