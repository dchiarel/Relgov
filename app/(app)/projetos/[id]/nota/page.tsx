import { NoteFigure } from "@/components/note-figure";
import { figureNumbers } from "@/lib/notes/figure";
import Link from "next/link";
import { notFound } from "next/navigation";
import { IconArrowDown, IconArrowUp, IconCopy, IconFileText, IconPencil, IconPrinter, IconSearch, IconTrash } from "@tabler/icons-react";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth/guard";
import { getBill } from "@/lib/data/bills";
import { getNoteState, searchArguments, type NoteView } from "@/lib/data/notes";
import { isUuid } from "@/lib/ids";
import { billLabel, formatDateTime } from "@/lib/labels";
import { originLabel } from "@/lib/manual";
import { POSITION_LABEL } from "@/lib/votes/position";
import { NoteIcon } from "@/components/note-icon";
import { Button, ButtonLink } from "@/components/ui/button";
import { inputClass } from "@/components/ui/field";
import { Badge, EmptyState, Notice } from "@/components/ui/feedback";
import { PageHeader, Panel, RowList } from "@/components/ui/layout";
import { copyArgumentAction, discardAction, moveArgumentAction, removeArgumentAction, startDraftAction } from "./actions";
import { ApproveForm, ArgumentForm, HeaderForm } from "./forms";

export const metadata = { title: "Nota técnica" };

const iconBtn =
  "flex size-11 items-center justify-center rounded-control text-ink-soft hover:bg-sunken hover:text-ink disabled:pointer-events-none disabled:opacity-35 [&>svg]:size-5";

function Hidden({ billId, versionId, argId }: { billId: string; versionId?: string; argId?: string }) {
  return (
    <>
      <input type="hidden" name="billId" value={billId} />
      {versionId && <input type="hidden" name="versionId" value={versionId} />}
      {argId && <input type="hidden" name="argId" value={argId} />}
    </>
  );
}

/** Corpo da nota, só leitura: o mesmo conteúdo que vai para a impressão. */
function NoteReading({ note }: { note: NoteView }) {
  const numbers = figureNumbers(note.arguments);
  return (
    <div className="flex flex-col gap-6">
      <div>
        <p className="text-[13px] font-medium text-ink-faint">Posição</p>
        <p className="mt-0.5 text-[15px] font-semibold text-ink">{POSITION_LABEL[note.position]}</p>
      </div>
      <div>
        <p className="text-[13px] font-medium text-ink-faint">Resumo</p>
        <p className="mt-1 max-w-[68ch] text-[15px] leading-relaxed whitespace-pre-line text-ink">{note.summary}</p>
      </div>
      <div className="flex flex-col gap-5">
        <p className="text-[13px] font-medium text-ink-faint">Análise</p>
        {note.arguments.map((a) => {
          const fig = a.figure && <NoteFigure figure={a.figure} number={numbers.get(a.id)!} />;
          return (
          <article key={a.id} className="flex gap-3.5">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-control bg-brand-soft text-brand">
              <NoteIcon name={a.icon} className="size-[22px]" />
            </span>
            <div className="min-w-0">
              <h3 className="text-[15px] font-semibold text-ink">{a.title}</h3>
              {a.figure?.position === "antes" && fig}
              <p className="mt-1 max-w-[68ch] text-[15px] leading-relaxed whitespace-pre-line text-ink-soft">{a.body}</p>
              {a.figure?.position === "depois" && fig}
            </div>
          </article>
          );
        })}
      </div>
    </div>
  );
}

export default async function NotePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ editar?: string; busca?: string; aprovada?: string; erro?: string }>;
}) {
  const user = await requireUser();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const { editar, busca = "", aprovada, erro } = await searchParams;
  const erroNotice =
    erro === "rascunho" ? (
      <Notice tone="warn">Não deu para alterar: este rascunho já foi aprovado ou descartado por outra pessoa. Esta é a situação atual da nota.</Notice>
    ) : erro === "copia" ? (
      <Notice tone="warn">Esse argumento não está mais numa nota aprovada e não pode ser copiado.</Notice>
    ) : null;
  const db = getDb();
  const bill = await getBill(db, user, id);
  if (!bill) notFound();
  const { approved, draft } = await getNoteState(db, user, id);
  const found = draft && busca ? await searchArguments(db, user, busca) : [];
  const back = { href: `/projetos/${id}`, label: billLabel(bill) };
  const kicker = (
    <>
      <Badge>{originLabel(bill)}</Badge>
      {draft ? <Badge tone="gold">Rascunho</Badge> : approved ? <Badge tone="ok">Aprovada</Badge> : null}
    </>
  );

  if (!draft && !approved) {
    return (
      <div className="flex flex-col gap-6">
        {erroNotice}
        <PageHeader back={back} kicker={kicker} title="Nota técnica" />
        <Panel flush>
          <EmptyState
            icon={<IconFileText stroke={1.75} />}
            title="Este projeto ainda não tem nota técnica"
            action={
              <form action={startDraftAction}>
                <Hidden billId={id} />
                <Button type="submit">Começar a nota</Button>
              </form>
            }
          >
            A nota reúne a posição da Fecomércio, um resumo do projeto e os argumentos, um a um, cada um com título e símbolo. Depois de aprovada,
            vira o documento para impressão.
          </EmptyState>
        </Panel>
      </div>
    );
  }

  if (!draft && approved) {
    return (
      <div className="flex flex-col gap-6">
        {erroNotice}
        {aprovada === "1" && <Notice tone="ok">Nota aprovada. A posição do projeto foi atualizada.</Notice>}
        <PageHeader
          back={back}
          kicker={kicker}
          title={approved.shortName || "Nota técnica"}
          actions={
            <>
              <ButtonLink href={`/imprimir/notas/${approved.id}`} target="_blank" variant="secondary" icon={<IconPrinter stroke={1.75} />}>
                Imprimir
              </ButtonLink>
              <form action={startDraftAction}>
                <Hidden billId={id} />
                <Button type="submit" icon={<IconPencil stroke={1.75} />}>
                  Editar nota
                </Button>
              </form>
            </>
          }
        >
          {approved.source === "cms" ? (
            <>Versão {approved.version}, importada do CMS{approved.approvedAt ? ` (exportação de ${formatDateTime(approved.approvedAt)})` : ""}.</>
          ) : (
            <>
              Versão {approved.version}, aprovada por {approved.approvedByName ?? "alguém da equipe"}
              {approved.approvedAt ? ` em ${formatDateTime(approved.approvedAt)}` : ""}.
            </>
          )}
        </PageHeader>
        <Panel>
          <NoteReading note={approved} />
        </Panel>
      </div>
    );
  }

  const d = draft!;
  const draftNumbers = figureNumbers(d.arguments);
  const ids = { billId: id, versionId: d.id };
  const isAuthor = d.createdBy === user.id || d.updatedBy === user.id;
  return (
    <div className="flex flex-col gap-6">
      {erroNotice}
      <PageHeader
        back={back}
        kicker={kicker}
        title={d.shortName || "Nota técnica"}
        actions={
          <ButtonLink href={`/imprimir/notas/${d.id}`} target="_blank" variant="secondary" icon={<IconPrinter stroke={1.75} />}>
            Ver impressão
          </ButtonLink>
        }
      >
        {approved
          ? `Rascunho da versão ${d.version}. A versão ${approved.version} continua valendo até esta ser aprovada.`
          : "Rascunho. A nota passa a valer depois de aprovada por alguém que não a escreveu."}
      </PageHeader>

      <Panel title="Cabeçalho">
        <HeaderForm ids={ids} shortName={d.shortName} summary={d.summary} position={d.position} />
      </Panel>

      <Panel id="argumentos" title="Argumentos" description={d.arguments.length ? `${d.arguments.length} na ordem da impressão` : undefined} flush>
        {d.arguments.length === 0 ? (
          <EmptyState icon={<IconFileText stroke={1.75} />} title="Nenhum argumento ainda">
            Escreva cada argumento como um parágrafo que se sustenta sozinho, com título e símbolo. Você também pode reaproveitar argumentos de outras notas.
          </EmptyState>
        ) : (
          <RowList>
            {d.arguments.map((a, i) =>
              editar === a.id ? (
                <li key={a.id} id={`arg-${a.id}`} className="scroll-mt-20 bg-sunken/50 px-4 py-4 sm:px-5">
                  <ArgumentForm ids={ids} argId={a.id} initial={a} submitLabel="Salvar argumento" />
                  <Link href={`/projetos/${id}/nota#arg-${a.id}`} className="mt-2 flex min-h-11 w-fit items-center text-sm text-ink-soft hover:text-brand">
                    Cancelar
                  </Link>
                </li>
              ) : (
                <li key={a.id} id={`arg-${a.id}`} className="scroll-mt-20 px-4 py-3.5 sm:px-5">
                  <div className="flex gap-3">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-control bg-brand-soft text-brand">
                      <NoteIcon name={a.icon} className="size-[22px]" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <h3 className="text-[15px] font-semibold text-ink">
                        <span className="tabular mr-1.5 text-ink-faint">{i + 1}.</span>
                        {a.title}
                      </h3>
                      {a.figure?.position === "antes" && <NoteFigure figure={a.figure} number={draftNumbers.get(a.id)!} />}
                      <p className="mt-1 line-clamp-3 text-sm leading-relaxed whitespace-pre-line text-ink-soft">{a.body}</p>
                      {a.figure?.position === "depois" && <NoteFigure figure={a.figure} number={draftNumbers.get(a.id)!} />}
                    </div>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-0.5 pl-[52px]">
                    <form action={moveArgumentAction}>
                      <Hidden billId={id} argId={a.id} />
                      <input type="hidden" name="dir" value="up" />
                      <button type="submit" className={iconBtn} disabled={i === 0} aria-label={`Subir “${a.title}”`}>
                        <IconArrowUp stroke={1.75} />
                      </button>
                    </form>
                    <form action={moveArgumentAction}>
                      <Hidden billId={id} argId={a.id} />
                      <input type="hidden" name="dir" value="down" />
                      <button type="submit" className={iconBtn} disabled={i === d.arguments.length - 1} aria-label={`Descer “${a.title}”`}>
                        <IconArrowDown stroke={1.75} />
                      </button>
                    </form>
                    <Link href={`/projetos/${id}/nota?editar=${a.id}#arg-${a.id}`} className={iconBtn} aria-label={`Editar “${a.title}”`}>
                      <IconPencil stroke={1.75} />
                    </Link>
                    <form action={removeArgumentAction}>
                      <Hidden billId={id} argId={a.id} />
                      <button type="submit" className={`${iconBtn} hover:text-danger`} aria-label={`Remover “${a.title}”`}>
                        <IconTrash stroke={1.75} />
                      </button>
                    </form>
                  </div>
                </li>
              ),
            )}
          </RowList>
        )}
      </Panel>

      <Panel id="novo-argumento" title="Novo argumento">
        <ArgumentForm ids={ids} submitLabel="Incluir argumento" />
      </Panel>

      <Panel id="reaproveitar" title="Reaproveitar de outra nota" description="Busca nos argumentos de notas já aprovadas." flush>
        <form action={`/projetos/${id}/nota#reaproveitar`} className="flex gap-2 px-4 py-4 sm:px-5">
          <label htmlFor="busca" className="sr-only">
            Buscar argumento
          </label>
          <input id="busca" name="busca" type="search" defaultValue={busca} placeholder="Ex.: preços, jornada, Simples" className={`${inputClass} min-w-0 flex-1`} />
          <Button type="submit" variant="secondary" icon={<IconSearch stroke={1.75} />}>
            Buscar
          </Button>
        </form>
        {busca && (
          <div className="border-t border-line">
            {busca.trim().length < 2 ? (
              <p className="px-4 py-4 text-sm text-ink-soft sm:px-5">Digite ao menos duas letras.</p>
            ) : found.length === 0 ? (
              <p className="px-4 py-4 text-sm text-ink-soft sm:px-5">Nenhum argumento aprovado com “{busca}”.</p>
            ) : (
              <RowList>
                {found.map((f) => (
                  <li key={f.id} className="flex gap-3 px-4 py-3.5 sm:px-5">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-control bg-sunken text-ink-soft">
                      <NoteIcon name={f.icon} className="size-[22px]" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[15px] font-semibold text-ink">{f.title}</p>
                      <p className="text-[13px] text-ink-faint">{f.billLabel}</p>
                      <p className="mt-1 line-clamp-2 text-sm text-ink-soft">{f.body}</p>
                      <form action={copyArgumentAction} className="mt-1.5">
                        <Hidden billId={id} versionId={d.id} />
                        <input type="hidden" name="sourceId" value={f.id} />
                        <Button type="submit" variant="ghost" size="sm" icon={<IconCopy stroke={1.75} />} className="-ml-3 h-11">
                          Copiar para esta nota
                        </Button>
                      </form>
                    </div>
                  </li>
                ))}
              </RowList>
            )}
          </div>
        )}
      </Panel>

      <Panel title="Aprovação">
        <div className="flex flex-col gap-4">
          {!user.canApprove ? (
            <p className="text-sm text-ink-soft">Quem tem permissão de aprovar notas vê aqui o botão de aprovação. A permissão é dada em Administração, Acessos.</p>
          ) : isAuthor ? (
            <p className="text-sm text-ink-soft">Você escreveu ou editou este rascunho por último, então outra pessoa com permissão precisa aprová-lo.</p>
          ) : (
            <>
              <p className="text-sm text-ink-soft">
                Ao aprovar, esta versão passa a valer
                {approved ? ` no lugar da versão ${approved.version}` : ""} e a posição do projeto vira “{POSITION_LABEL[d.position]}”.
              </p>
              <ApproveForm ids={ids} seen={d.updatedAt.getTime()} />
            </>
          )}
          <details className="border-t border-line pt-3">
            <summary className="flex min-h-11 cursor-pointer items-center text-sm text-ink-soft hover:text-danger">Descartar este rascunho</summary>
            <form action={discardAction} className="mt-2 flex flex-col gap-2">
              <Hidden billId={id} versionId={d.id} />
              <p className="text-sm text-ink-soft">
                {approved ? `As mudanças se perdem; a versão ${approved.version} aprovada continua valendo.` : "O rascunho e seus argumentos são apagados."}
              </p>
              <Button type="submit" variant="danger" icon={<IconTrash stroke={1.75} />} className="sm:self-start">
                Descartar rascunho
              </Button>
            </form>
          </details>
        </div>
      </Panel>
    </div>
  );
}
