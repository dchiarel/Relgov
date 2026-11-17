import { requireAdmin } from "@/lib/auth/guard";
import { ImportForm } from "./form";

export default async function ImportPage() {
  await requireAdmin();
  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-xl font-bold">Importar projetos</h1>
      <p className="text-sm text-slate-600">
        Planilha com três colunas: <code>casa;projeto;responsavel</code>. A casa é ALRS, Câmara ou Senado. O responsável é o e-mail da
        pessoa e pode ficar em branco.
      </p>
      <ImportForm />
    </section>
  );
}
