import { requireAdmin } from "@/lib/auth/guard";
import { PageHeader, Panel } from "@/components/ui/layout";
import { ImportForm } from "./form";

export const metadata = { title: "Importar projetos" };

export default async function ImportPage() {
  await requireAdmin();
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Importar projetos" back={{ href: "/admin", label: "Administração" }}>
        Planilha com três colunas: <code className="rounded bg-sunken px-1.5 py-0.5 font-mono text-[13px] text-ink">casa;projeto;responsavel</code>. A casa é ALRS,
        Câmara ou Senado; o responsável é o e-mail da pessoa e pode ficar em branco.
      </PageHeader>
      <Panel>
        <ImportForm />
      </Panel>
    </div>
  );
}
