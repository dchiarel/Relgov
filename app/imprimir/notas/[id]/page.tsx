import { NoteFigure } from "@/components/note-figure";
import { figureNumbers } from "@/lib/notes/figure";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth/guard";
import { getVersion } from "@/lib/data/notes";
import { isUuid } from "@/lib/ids";
import { billLabel } from "@/lib/labels";
import { originLabel } from "@/lib/manual";
import { POSITION_LABEL, type Position } from "@/lib/votes/position";
import { BrandMark } from "@/components/brand";
import { NoteIcon } from "@/components/note-icon";
import { PrintButton } from "./print-button";
import { isDemo } from "@/components/demo-banner";

export const metadata = { title: "Nota técnica" };

// Faixa de posição: azul para favorável, dourado para ressalvas, cinza-escuro para não favorável.
const BAND: Record<Position, string> = {
  favor: "bg-brand text-white",
  favor_reservas: "bg-gold text-ink",
  contra: "bg-ink text-white",
  none: "bg-sunken text-ink",
};

const PRINT_CSS = `
@page { size: A4; margin: 16mm 16mm 18mm; }
@media print {
  html, body { background: #fff !important; }
  .no-print { display: none !important; }
  .sheet { box-shadow: none !important; border: 0 !important; margin: 0 !important; padding: 0 !important; max-width: none !important; }
  .keep { break-inside: avoid; }
}
.sheet, .sheet * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
`;

export default async function PrintNotePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const note = await getVersion(getDb(), user, id);
  if (!note || !note.bill) notFound();
  const bill = note.bill;
  const numbers = figureNumbers(note.arguments);
  const isDraft = note.status === "draft";
  const isOld = note.status === "superseded";
  const mark = isDraft ? "RASCUNHO" : isOld ? "SUBSTITUÍDA" : isDemo() ? "EXEMPLO" : null;
  const date = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short" }).format(note.approvedAt ?? note.updatedAt);

  return (
    <div className="min-h-dvh bg-canvas py-4 sm:py-8">
      <style>{PRINT_CSS}</style>

      <div className="no-print mx-auto mb-4 flex max-w-[210mm] flex-wrap items-center justify-between gap-3 px-4">
        <Link href={`/projetos/${bill.id}/nota`} className="flex min-h-11 items-center text-sm text-ink-soft hover:text-brand">
          Voltar à nota
        </Link>
        <PrintButton />
      </div>

      {isOld && (
        <p className="no-print mx-auto mb-4 max-w-[210mm] px-4 text-sm text-warn">
          Esta versão foi substituída e não representa mais a posição da Fecomércio.{" "}
          <Link href={`/projetos/${bill.id}/nota`} className="font-medium underline">
            Ver a nota atual
          </Link>
        </p>
      )}

      {isDraft && (
        <p className="no-print mx-auto mb-4 max-w-[210mm] px-4 text-sm text-warn">
          Esta é a versão em rascunho. O documento sai marcado como rascunho até a aprovação.
        </p>
      )}

      <article className="sheet relative mx-auto max-w-[210mm] overflow-hidden border border-line bg-white px-6 py-8 shadow-panel sm:px-[16mm] sm:py-[14mm]">
        {mark && (
          <div aria-hidden className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <span className="-rotate-30 text-[88px] font-bold tracking-[0.08em] text-ink/[0.06]">{mark}</span>
          </div>
        )}

        <header className="flex items-start justify-between gap-6 border-b-2 border-brand pb-4">
          <div className="min-w-0">
            <p className="text-[13px] font-medium text-brand">Nota técnica{isDraft ? " · rascunho" : isOld ? " · versão substituída" : ""}</p>
            <h1 className="mt-1 text-[26px] leading-tight font-semibold tracking-[-0.01em] text-ink">{note.shortName || billLabel(bill)}</h1>
            <p className="mt-1.5 text-[14px] text-ink-soft">
              <span className="tabular font-medium text-ink">{billLabel(bill)}</span> · {originLabel(bill)}
            </p>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1.5 text-right">
            <BrandMark size={36} />
            <span className="text-[11px] font-medium text-ink-faint">Fecomércio-RS</span>
          </div>
        </header>

        <div className={`keep mt-5 flex items-center justify-between gap-4 rounded-control px-4 py-3 ${BAND[note.position]}`}>
          <span className="text-[13px] font-medium opacity-85">Posição da Fecomércio-RS</span>
          <span className="text-[17px] font-semibold">{POSITION_LABEL[note.position]}</span>
        </div>

        {bill.summary && (
          <section className="keep mt-6">
            <h2 className="text-[13px] font-semibold text-gold-ink">{bill.house === "manual" ? "Projeto" : "Ementa"}</h2>
            <p className="mt-1 text-[13px] leading-relaxed text-ink-soft">{bill.summary}</p>
          </section>
        )}

        <section className="keep mt-6">
          <h2 className="border-b border-line pb-1.5 text-[17px] font-semibold text-brand">Resumo</h2>
          <p className="mt-3 text-[14.5px] leading-relaxed whitespace-pre-line text-ink">{note.summary || "Resumo não preenchido."}</p>
        </section>

        <section className="mt-7">
          <h2 className="border-b border-line pb-1.5 text-[17px] font-semibold text-brand">Análise</h2>
          <div className="mt-4 flex flex-col gap-5">
            {note.arguments.length === 0 && <p className="text-[14px] text-ink-faint">Nenhum argumento incluído.</p>}
            {note.arguments.map((a) => {
              const fig = a.figure && <NoteFigure figure={a.figure} number={numbers.get(a.id)!} print />;
              return (
                <div key={a.id} className="keep flex gap-3.5">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-full border-2 border-gold text-brand">
                    <NoteIcon name={a.icon} className="size-[22px]" stroke={1.75} />
                  </span>
                  <div className="min-w-0 flex-1 pt-1">
                    <h3 className="text-[15px] font-semibold text-ink">{a.title}</h3>
                    {a.figure?.position === "antes" && fig}
                    <p className="mt-1 text-[14px] leading-relaxed whitespace-pre-line text-ink-soft">{a.body}</p>
                    {a.figure?.position === "depois" && fig}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <footer className="mt-10 flex justify-between gap-4 border-t border-line pt-3 text-[11px] text-ink-faint">
          <span>{isDemo() ? "Base de demonstração · conteúdo fictício" : "Fecomércio-RS · Relações governamentais"}</span>
          <span>
            {isDraft ? "Rascunho de " : isOld ? "Versão substituída, de " : note.source === "cms" ? "Importada do CMS em " : "Versão de "}
            {date}
          </span>
        </footer>
      </article>
    </div>
  );
}
