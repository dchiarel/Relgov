import { requireUser } from "@/lib/auth/guard";
import { EXPORTS } from "@/lib/data/export";

export default async function ExportPage() {
  await requireUser();
  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-xl font-bold">Exportar dados</h1>
      <p className="text-sm text-slate-600">
        Planilhas completas, com os identificadores oficiais de projetos e parlamentares. Abrem direto no Excel.
      </p>
      <ul className="flex flex-col gap-2">
        {Object.entries(EXPORTS).map(([name, e]) => (
          <li key={name}>
            {/* Link comum, não <Link>: é um download, não uma navegação. */}
            <a href={`/exportar/${name}`} download={e.filename} className="flex min-h-12 items-center justify-between rounded-lg bg-white px-4 shadow-sm">
              <span className="font-medium">{e.label}</span>
              <span className="text-xs text-slate-500">{e.filename}</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
