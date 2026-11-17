import { IconDownload, IconFileSpreadsheet } from "@tabler/icons-react";
import { requireUser } from "@/lib/auth/guard";
import { EXPORTS } from "@/lib/data/export";
import { PageHeader, Panel, RowList } from "@/components/ui/layout";

export const metadata = { title: "Exportar dados" };

const DESCRIPTION: Record<string, string> = {
  projetos: "Todos os projetos, com identificador oficial, ementa e responsável.",
  parlamentares: "Parlamentares das três Casas, com partido e situação.",
  registros: "Uma linha por contato, interlocutor e projeto.",
  pauta: "Itens de pauta coletados e lançados à mão.",
  votacoes: "Cada votação registrada, com orientação e resultado.",
  votos: "Um voto por linha, dizendo se acompanhou a orientação da Fecomércio.",
  notas: "Cada versão das notas técnicas: rascunho, aprovada ou substituída, com posição e resumo.",
  argumentos: "Os argumentos de cada versão, na ordem da nota, com título, texto e símbolo.",
};

export default async function ExportPage() {
  await requireUser();
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Exportar dados">Planilhas completas, com os identificadores oficiais de projetos e parlamentares. Abrem direto no Excel.</PageHeader>
      <Panel flush>
        <RowList>
          {Object.entries(EXPORTS).map(([name, e]) => (
            <li key={name}>
              {/* Link comum, não <Link>: é um download, não uma navegação. */}
              <a href={`/exportar/${name}`} download={e.filename} className="group flex items-center gap-4 px-4 py-4 transition-colors hover:bg-sunken/70 sm:px-5">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-control bg-brand-soft text-brand">
                  <IconFileSpreadsheet className="size-5" stroke={1.75} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-semibold text-ink group-hover:text-brand">{e.label}</span>
                  <span className="block text-[13px] text-ink-soft">{DESCRIPTION[name]}</span>
                  <span className="mt-0.5 block font-mono text-xs text-ink-faint">{e.filename}</span>
                </span>
                <IconDownload className="size-5 shrink-0 text-ink-faint group-hover:text-brand" stroke={1.75} />
              </a>
            </li>
          ))}
        </RowList>
      </Panel>
    </div>
  );
}
