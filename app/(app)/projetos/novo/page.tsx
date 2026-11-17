import Link from "next/link";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth/guard";
import { listTeam } from "@/lib/data/bills";
import { PageHeader, Panel } from "@/components/ui/layout";
import { NewBillForm } from "./form";
import { ManualBillForm } from "../manual-form";

export const metadata = { title: "Acompanhar projeto" };

const tab = (active: boolean) =>
  `flex min-h-11 flex-1 items-center justify-center rounded-[6px] px-3 text-sm font-medium transition-colors ${
    active ? "bg-surface text-ink shadow-panel" : "text-ink-soft hover:text-ink"
  }`;

export default async function NewBillPage({ searchParams }: { searchParams: Promise<{ tipo?: string }> }) {
  const user = await requireUser();
  const manual = (await searchParams).tipo === "manual";
  const team = await listTeam(getDb(), user);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={manual ? "Incluir projeto manual" : "Acompanhar projeto"} back={{ href: "/projetos", label: "Projetos" }}>
        {manual
          ? "Infraestrutura, Poder Executivo ou câmara de vereadores. Recebe o próximo número MAN do ano e fica fora dos avisos automáticos."
          : "Ementa e autoria são buscadas na fonte oficial da Casa."}
      </PageHeader>
      <nav aria-label="O que incluir" className="flex gap-1 rounded-control bg-sunken p-1 sm:max-w-md">
        <Link href="/projetos/novo" aria-current={manual ? undefined : "page"} className={tab(!manual)}>
          Projeto de lei
        </Link>
        <Link href="/projetos/novo?tipo=manual" aria-current={manual ? "page" : undefined} className={tab(manual)}>
          Projeto manual (MAN)
        </Link>
      </nav>
      <Panel>{manual ? <ManualBillForm team={team} userId={user.id} /> : <NewBillForm team={team} userId={user.id} />}</Panel>
    </div>
  );
}
