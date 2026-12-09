import { notFound } from "next/navigation";
import { IconBell, IconCheckbox, IconChecklist, IconFileText, IconMapPin, IconMessageCircle, IconMessages, IconPencil, IconPencilPlus, IconPlus, IconPrinter, IconRefresh, IconRoute, IconSend, IconSpeakerphone, IconTargetArrow } from "@tabler/icons-react";
import { getTimeline } from "@/lib/data/timeline";
import { Timeline } from "@/components/timeline";
import { isManual, originLabel } from "@/lib/manual";
import { getNoteState } from "@/lib/data/notes";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth/guard";
import { getBill, listTeam } from "@/lib/data/bills";
import { listContactsForBill } from "@/lib/data/contacts";
import { listVotingsForBill } from "@/lib/data/votes";
import { voteRequestSuggestions } from "@/lib/data/requests";
import { ConfirmResultButton } from "@/components/request-result";
import { REQUEST_KIND_LABEL } from "@/lib/requests/kinds";
import { POSITIONS, POSITION_LABEL, type Position } from "@/lib/votes/position";
import { VotingList } from "@/components/voting-list";
import { isUuid } from "@/lib/ids";
import Link from "next/link";
import { billLabel, formatDate, formatDateTime, summaryText } from "@/lib/labels";
import { ContactList } from "@/components/contact-list";
import { ButtonLink } from "@/components/ui/button";
import { inputClass } from "@/components/ui/field";
import { Badge, EmptyState, Notice } from "@/components/ui/feedback";
import { PageHeader, Panel } from "@/components/ui/layout";
import { refreshHistoryAction, setOwnerAction, setPositionAction, trackAction, untrackAction } from "../actions";
import { listTasksForBill } from "@/lib/data/tasks";
import { activeColleagues, listComments } from "@/lib/data/comments";
import { listMyRemindersForBill } from "@/lib/data/reminders";
import { todayInSaoPaulo } from "@/lib/dates";
import { TaskRow } from "@/components/task-row";
import { Conversa } from "./conversa";
import { Lembretes } from "./lembrete-form";
import { billMobilization } from "@/lib/data/mobilization/dispatches";

export const metadata = { title: "Projeto" };

const VOTE_WORD = { sim: "Sim", nao: "Não" } as const;

export default async function BillPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ salvo?: string; votacao?: string; manual?: string; tramitacao?: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const { salvo, votacao, manual: novoManual, tramitacao } = await searchParams;
  const db = getDb();
  const bill = await getBill(db, user, id);
  if (!bill) notFound();
  const team = await listTeam(db, user);
  const contacts = await listContactsForBill(db, user, id);
  const votingList = await listVotingsForBill(db, user, id);
  const note = await getNoteState(db, user, id);
  const timeline = await getTimeline(db, user, id, { votings: votingList });
  const today = todayInSaoPaulo();
  const [taskList, conversa, colleagues, myReminders, mobilization, suggestions] = await Promise.all([
    listTasksForBill(db, user, id, today),
    listComments(db, user, id),
    activeColleagues(db),
    listMyRemindersForBill(db, user, id, today),
    billMobilization(db, id),
    voteRequestSuggestions(db, user, id),
  ]);
  const openTasks = taskList.filter((t) => t.status !== "done");
  const position = bill.position as Position;
  const positionBy = team.find((p) => p.id === bill.positionUpdatedBy)?.name;
  const manual = isManual(bill);

  return (
    <div className="flex flex-col gap-6">
      {salvo === "1" && <Notice tone="ok">Registro salvo.</Notice>}
      {salvo === "dados" && <Notice tone="ok">Dados do projeto salvos.</Notice>}
      {novoManual === "1" && <Notice tone="ok">Projeto incluído como {billLabel(bill)}.</Notice>}
      {votacao === "1" && <Notice tone="ok">Votação salva.</Notice>}

      <PageHeader
        back={{ href: "/projetos", label: "Projetos" }}
        kicker={
          <>
            <Badge tone={manual ? "gold" : "neutral"}>{originLabel(bill)}</Badge>
            <Badge tone={position === "contra" ? "warn" : position === "none" ? "neutral" : "brand"}>{POSITION_LABEL[position]}</Badge>
            {!bill.tracked && <Badge tone="warn">Não acompanhado</Badge>}
          </>
        }
        title={<span className="tabular">{billLabel(bill)}</span>}
        actions={
          <ButtonLink href={`/registros/novo?projeto=${bill.id}`} icon={<IconPencilPlus stroke={2} />} className="max-sm:hidden">
            Registrar contato
          </ButtonLink>
        }
      >
        {bill.nickname && <p className="text-[15px] font-semibold text-brand-deep">{bill.nickname}</p>}
        <p className={bill.summary ? (manual ? "font-medium text-ink" : "") : "text-warn"}>{summaryText(bill)}</p>
        {bill.statusText && (
          <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px]">
            <span className="inline-flex items-center gap-1.5 rounded-md bg-brand-soft px-2 py-0.5 font-medium text-brand-deep">
              <IconRoute className="size-3.5" stroke={1.75} aria-hidden />
              {bill.statusText}
            </span>
            {bill.historyAt && <span className="text-ink-faint">situação na fonte oficial, lida em {formatDateTime(bill.historyAt)}</span>}
          </p>
        )}
        {manual && bill.place && (
          <p className="mt-1.5 flex items-center gap-1.5 text-[13px] text-ink-soft">
            <IconMapPin className="size-4 shrink-0 text-ink-faint" stroke={1.75} aria-hidden />
            {bill.place}
          </p>
        )}
        {manual && bill.description && <p className="mt-2 whitespace-pre-line">{bill.description}</p>}
        {bill.author && <p className="mt-1.5 text-[13px] text-ink-faint">Autoria: {bill.author}</p>}
        {manual && (
          <Link href={`/projetos/${bill.id}/editar`} className="mt-1 flex min-h-11 w-fit items-center gap-1.5 text-sm font-medium text-brand hover:underline">
            <IconPencil className="size-4" stroke={1.75} aria-hidden />
            Editar dados do projeto
          </Link>
        )}
      </PageHeader>

      <ButtonLink href={`/registros/novo?projeto=${bill.id}`} size="lg" icon={<IconPencilPlus stroke={2} />} className="sm:hidden">
        Registrar contato
      </ButtonLink>

      <Panel title="Posição e responsável">
        <div className="grid gap-5 sm:grid-cols-2">
          <form action={setPositionAction} className="flex flex-col gap-1.5">
            <input type="hidden" name="billId" value={bill.id} />
            <label htmlFor="posicao" className="text-sm font-medium text-ink">Posição da Fecomércio</label>
            <div className="flex gap-2">
              <select id="posicao" name="position" defaultValue={position} className={`${inputClass} flex-1`}>
                {POSITIONS.map((p) => (
                  <option key={p} value={p}>
                    {POSITION_LABEL[p]}
                  </option>
                ))}
              </select>
              <button type="submit" className="h-11 shrink-0 rounded-control border border-line-strong bg-surface px-4 text-[15px] font-medium text-ink hover:bg-sunken">
                Salvar
              </button>
            </div>
            <p className="text-[13px] text-ink-faint">
              {bill.positionUpdatedAt
                ? `Definida por ${positionBy ?? "alguém da equipe"} em ${formatDateTime(bill.positionUpdatedAt)}.`
                : "Orienta a aderência nas votações."}
            </p>
          </form>
          <form action={setOwnerAction} className="flex flex-col gap-1.5">
            <input type="hidden" name="billId" value={bill.id} />
            <label htmlFor="responsavel" className="text-sm font-medium text-ink">Responsável</label>
            <div className="flex gap-2">
              <select id="responsavel" name="ownerId" defaultValue={bill.ownerId ?? ""} className={`${inputClass} flex-1`}>
                <option value="">Sem responsável</option>
                {team.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <button type="submit" className="h-11 shrink-0 rounded-control border border-line-strong bg-surface px-4 text-[15px] font-medium text-ink hover:bg-sunken">
                Salvar
              </button>
            </div>
            <p className="text-[13px] text-ink-faint">Recebe os alertas de pauta. Sem responsável, a equipe toda recebe.</p>
          </form>
        </div>
      </Panel>

      <Panel
        id="nota"
        title="Nota técnica"
        actions={
          note.approved && (
            <ButtonLink href={`/imprimir/notas/${note.approved.id}`} target="_blank" variant="ghost" size="sm" icon={<IconPrinter stroke={1.75} />}>
              Imprimir
            </ButtonLink>
          )
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            {note.approved ? (
              <>
                <p className="flex flex-wrap items-center gap-2 text-[15px] font-semibold text-ink">
                  {note.approved.shortName}
                  <Badge tone="ok">Aprovada</Badge>
                  {note.draft && <Badge tone="gold">Nova versão em rascunho</Badge>}
                </p>
                <p className="mt-0.5 text-[13px] text-ink-faint">
                  Versão {note.approved.version}, {note.approved.arguments.length}{" "}
                  {note.approved.arguments.length === 1 ? "argumento" : "argumentos"}
                  {note.approved.approvedAt ? `, aprovada em ${formatDateTime(note.approved.approvedAt)}` : ""}.
                </p>
              </>
            ) : note.draft ? (
              <>
                <p className="flex flex-wrap items-center gap-2 text-[15px] font-semibold text-ink">
                  {note.draft.shortName || "Sem nome curto"}
                  <Badge tone="gold">Rascunho</Badge>
                </p>
                <p className="mt-0.5 text-[13px] text-ink-faint">
                  {note.draft.arguments.length} {note.draft.arguments.length === 1 ? "argumento" : "argumentos"}. Ainda não aprovada.
                </p>
              </>
            ) : (
              <p className="text-sm text-ink-soft">Ainda não há nota. Ela reúne posição, resumo e argumentos, e vira o documento para impressão.</p>
            )}
          </div>
          <ButtonLink href={`/projetos/${bill.id}/nota`} variant="secondary" icon={<IconFileText stroke={1.75} />}>
            {note.approved || note.draft ? "Abrir nota" : "Começar nota"}
          </ButtonLink>
        </div>
      </Panel>

      <Panel
        id="tarefas"
        title="Tarefas"
        icon={<IconChecklist stroke={1.75} />}
        description={taskList.length ? `${openTasks.length} em aberto${taskList.length > openTasks.length ? `, ${taskList.length - openTasks.length} feita${taskList.length - openTasks.length > 1 ? "s" : ""}` : ""}` : undefined}
        flush
        actions={
          <ButtonLink href={`/tarefas/nova?projeto=${bill.id}`} variant="ghost" size="sm" icon={<IconPlus stroke={2} />}>
            Nova tarefa
          </ButtonLink>
        }
      >
        {taskList.length ? (
          <ul className="divide-y divide-line">
            {taskList.map((t) => (
              <TaskRow key={t.id} task={t} showBill={false} />
            ))}
          </ul>
        ) : (
          <EmptyState icon={<IconChecklist stroke={1.75} />} title="Nenhuma tarefa neste projeto">
            Crie uma tarefa aqui ou, na conversa abaixo, mencione um colega com @ e marque “Criar como tarefa”.
          </EmptyState>
        )}
      </Panel>

      <Panel
        id="mobilizacao"
        title="Mobilização"
        icon={<IconSpeakerphone stroke={1.75} />}
        description="Empresas cadastradas e disparos sobre este projeto"
        actions={
          <ButtonLink href={`/mobilizacao/disparos/novo?projeto=${bill.id}`} variant="ghost" size="sm" icon={<IconSend stroke={1.75} />}>
            Preparar disparo
          </ButtonLink>
        }
      >
        <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-[15px] sm:grid-cols-4">
          <div>
            <dt className="text-[13px] text-ink-faint">Acompanham</dt>
            <dd className="tabular text-ink">{mobilization.following.toLocaleString("pt-BR")}</dd>
          </div>
          <div>
            <dt className="text-[13px] text-ink-faint">Apoiam</dt>
            <dd className="tabular text-ink">{mobilization.apoia.toLocaleString("pt-BR")}</dd>
          </div>
          <div>
            <dt className="text-[13px] text-ink-faint">Não apoiam</dt>
            <dd className="tabular text-ink">{mobilization.naoApoia.toLocaleString("pt-BR")}</dd>
          </div>
          <div>
            <dt className="text-[13px] text-ink-faint">Relevância média</dt>
            <dd className="tabular text-ink">{mobilization.relevanciaMedia === null ? "—" : `${mobilization.relevanciaMedia.toLocaleString("pt-BR")} de 5`}</dd>
          </div>
        </dl>
        {mobilization.dispatches.length ? (
          <ul className="mt-4 flex flex-col gap-1 border-t border-line pt-3 text-sm">
            {mobilization.dispatches.slice(0, 5).map((d) => (
              <li key={d.id}>
                <Link href={`/mobilizacao/disparos/${d.id}`} className="flex min-h-9 items-center text-ink-soft hover:text-brand">
                  {d.sentAt ? formatDateTime(d.sentAt) : "Sem data"}
                  {d.sentBy && ` · ${d.sentBy}`}
                  {` · ${d.channels.map((c) => ({ email: "E-mail", whatsapp: "WhatsApp", push: "Notificação" })[c] ?? c).join(", ")}`}
                </Link>
              </li>
            ))}
            {mobilization.dispatches.length > 5 && (
              <li>
                <Link href={`/mobilizacao/disparos?projeto=${bill.id}`} className="flex min-h-9 items-center font-medium text-brand hover:underline">
                  Ver os {mobilization.dispatches.length} disparos
                </Link>
              </li>
            )}
          </ul>
        ) : (
          <p className="mt-4 border-t border-line pt-3 text-sm text-ink-soft">Nenhum disparo sobre este projeto ainda.</p>
        )}
      </Panel>

      <Panel id="conversa" title="Conversa da equipe" icon={<IconMessageCircle stroke={1.75} />} description="Só a equipe vê" flush>
        <Conversa
          billId={bill.id}
          userId={user.id}
          isAdmin={user.role === "admin"}
          comments={conversa.items}
          hasMore={conversa.hasMore}
          colleagues={colleagues}
          today={today}
        />
      </Panel>

      <Panel id="lembretes" title="Meus lembretes" icon={<IconBell stroke={1.75} />} description="Só você vê. O aviso chega no sino.">
        <Lembretes billId={bill.id} today={today} reminders={myReminders} />
      </Panel>

      <Panel
        id="linha-do-tempo"
        title="Linha do tempo"
        description={manual ? "Pautas, contatos, votações e notas deste projeto" : "Tramitação oficial, pautas, contatos, votações e notas"}
        flush
        actions={
          !manual && (
            <form action={refreshHistoryAction}>
              <input type="hidden" name="billId" value={bill.id} />
              <button type="submit" className="flex h-9 items-center gap-1.5 rounded-control px-2.5 text-sm font-medium text-brand hover:bg-brand-soft">
                <IconRefresh className="size-4" stroke={1.75} aria-hidden />
                <span className="max-sm:sr-only">Atualizar tramitação</span>
              </button>
            </form>
          )
        }
      >
        {tramitacao === "erro" && (
          <div className="border-b border-line px-4 py-3 sm:px-5">
            <Notice tone="warn">A fonte oficial não respondeu agora. A linha do tempo mostra a última tramitação lida.</Notice>
          </div>
        )}
        {timeline.length ? (
          <Timeline events={timeline} />
        ) : (
          <EmptyState icon={<IconRoute stroke={1.75} />} title="Nada na linha do tempo ainda">
            {manual
              ? "Contatos, pautas, votações e notas deste projeto aparecem aqui, do mais recente ao mais antigo."
              : "A tramitação oficial é lida todos os dias pela rotina. Use Atualizar tramitação para ler agora."}
          </EmptyState>
        )}
      </Panel>

      <Panel id="historico" title="Histórico de contatos" description={contacts.length ? `${contacts.length} registro${contacts.length > 1 ? "s" : ""}` : undefined} flush>
        <ContactList
          contacts={contacts}
          userId={user.id}
          showBills={false}
          empty={
            <EmptyState icon={<IconMessages stroke={1.75} />} title="Nenhum contato registrado sobre este projeto">
              Cada conversa com parlamentar ou assessor sobre este projeto aparece aqui, da mais recente para a mais antiga.
            </EmptyState>
          }
        />
      </Panel>

      {suggestions.length > 0 && (
        <Panel
          id="pedidos-de-voto"
          title="Pedidos de voto aguardando resposta"
          description="O voto registrado sugere o resultado. Quem registrou o pedido confirma."
          icon={<IconTargetArrow stroke={1.75} />}
          flush
        >
          <ul className="divide-y divide-line">
            {suggestions.map((s) => (
              <li key={s.partyId} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:gap-4 sm:px-5">
                <span className="min-w-0 flex-1 text-[15px] text-ink">
                  <Link href={`/parlamentares/${s.legislatorId}`} className="font-semibold hover:text-brand hover:underline">
                    {s.personName}
                  </Link>{" "}
                  votou {VOTE_WORD[s.vote]} (orientação {VOTE_WORD[s.orientation]}) em {formatDate(s.votedOn)}
                  <span className="block text-[13px] text-ink-faint">
                    {REQUEST_KIND_LABEL[s.kind]}, pedido em {formatDate(s.contactDate)}
                    {s.authorId !== user.id && ` · pedido de ${s.authorName}`}
                  </span>
                </span>
                {s.authorId === user.id && <ConfirmResultButton partyId={s.partyId} result={s.suggestion} />}
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <Panel
        id="votacoes"
        title="Votações"
        description={votingList.length ? `${votingList.length} ${votingList.length > 1 ? "votações" : "votação"}` : undefined}
        flush
        actions={
          <ButtonLink href={`/votacoes/nova?projeto=${bill.id}`} variant="ghost" size="sm" icon={<IconPlus stroke={2} />}>
            Registrar votação
          </ButtonLink>
        }
      >
        <VotingList
          votings={votingList}
          empty={
            <EmptyState icon={<IconCheckbox stroke={1.75} />} title="Nenhuma votação registrada">
              {manual
                ? "Se o projeto for votado numa câmara ou conselho, registre aqui a data, o colegiado e o resultado."
                : "Depois de uma votação, registre como votaram os parlamentares que interessam. Isso alimenta a aderência."}
            </EmptyState>
          }
        />
      </Panel>

      {!bill.tracked && (
        <form action={trackAction} className="border-t border-line pt-4">
          <input type="hidden" name="billId" value={bill.id} />
          <button type="submit" className="min-h-11 text-sm font-medium text-brand underline-offset-2 hover:underline">
            Voltar a acompanhar este projeto
          </button>
          <p className="text-[13px] text-ink-faint">Ele volta para a lista de projetos{manual ? "" : " e para a leitura da pauta"}.</p>
        </form>
      )}

      {bill.tracked && (
        <form action={untrackAction} className="border-t border-line pt-4">
          <input type="hidden" name="billId" value={bill.id} />
          <button type="submit" className="min-h-11 text-sm text-ink-soft underline-offset-2 hover:text-danger hover:underline">
            Deixar de acompanhar este projeto
          </button>
          <p className="text-[13px] text-ink-faint">O histórico de contatos continua guardado.</p>
        </form>
      )}
    </div>
  );
}
