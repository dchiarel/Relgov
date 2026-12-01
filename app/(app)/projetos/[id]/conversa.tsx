"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";
import { IconChecklist, IconSend, IconTrash } from "@tabler/icons-react";
import { MentionTextarea } from "@/components/mention-textarea";
import { MentionText } from "@/components/mention-text";
import { Button } from "@/components/ui/button";
import { inputClass } from "@/components/ui/field";
import { Notice } from "@/components/ui/feedback";
import { deleteCommentAction, postCommentAction } from "./actions";

type Comment = { id: string; authorId: string | null; authorName: string; body: string; createdAt: Date; deleted: boolean; taskId: string | null };

const when = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/** Conversa da equipe sobre o projeto: "@" menciona um colega; com uma menção, pode virar tarefa. */
export function Conversa({
  billId,
  userId,
  isAdmin,
  comments,
  hasMore,
  colleagues,
  today,
}: {
  billId: string;
  userId: string;
  isAdmin: boolean;
  comments: Comment[];
  hasMore: boolean;
  colleagues: { id: string; name: string }[];
  today: string;
}) {
  const [state, action, pending] = useActionState(postCommentAction, null);
  const [claimed, setClaimed] = useState<string[]>([]);
  const [asTask, setAsTask] = useState(state?.values?.asTask ?? false);
  const listRef = useRef<HTMLOListElement>(null);
  const formKey = state?.ok ?? "form";

  // Mensagem enviada: limpa as menções e a opção de tarefa, e mostra a mensagem nova.
  const [seenOk, setSeenOk] = useState(state?.ok);
  if (state?.ok !== seenOk) {
    setSeenOk(state?.ok);
    if (state?.ok) {
      setClaimed([]);
      setAsTask(false);
    }
  }
  useEffect(() => {
    if (state?.ok) listRef.current?.lastElementChild?.scrollIntoView({ block: "nearest" });
  }, [state?.ok]);

  const people = colleagues.map((c) => ({ name: c.name }));
  const candidates = colleagues.filter((c) => c.id !== userId).map((c) => ({ id: c.id, label: c.name, kind: "colleague" }));

  return (
    <div className="flex flex-col">
      {hasMore && <p className="border-b border-line px-4 py-2.5 text-[13px] text-ink-faint sm:px-5">Mostrando as 50 mensagens mais recentes.</p>}
      {comments.length > 0 ? (
        <ol ref={listRef} className="divide-y divide-line">
          {comments.map((c) => (
            <li key={c.id} className="flex flex-col gap-1 px-4 py-3 sm:px-5">
              <div className="flex items-baseline justify-between gap-3">
                <p className="text-sm font-semibold text-ink">
                  {c.authorName}
                  <span className="ml-2 text-[13px] font-normal text-ink-faint tabular">{when.format(new Date(c.createdAt)).replace(",", " às")}</span>
                </p>
                {!c.deleted && (c.authorId === userId || isAdmin) && (
                  <form action={deleteCommentAction}>
                    <input type="hidden" name="id" value={c.id} />
                    <input type="hidden" name="billId" value={billId} />
                    <button
                      type="submit"
                      aria-label="Apagar mensagem"
                      title="Apagar mensagem"
                      className="-my-2 flex size-9 items-center justify-center rounded-control text-ink-faint hover:bg-danger-soft hover:text-danger"
                    >
                      <IconTrash className="size-4" stroke={1.75} />
                    </button>
                  </form>
                )}
              </div>
              {c.deleted ? (
                <p className="text-sm text-ink-faint italic">Mensagem apagada.</p>
              ) : (
                <p className="text-[15px] leading-relaxed whitespace-pre-line text-ink-soft">
                  <MentionText text={c.body} people={people} />
                </p>
              )}
              {c.taskId && (
                <Link href={`/tarefas?tarefa=${c.taskId}`} className="flex min-h-9 w-fit items-center gap-1.5 text-[13px] font-medium text-brand hover:underline">
                  <IconChecklist className="size-4" stroke={1.75} aria-hidden />
                  Virou tarefa
                </Link>
              )}
            </li>
          ))}
        </ol>
      ) : (
        <p className="px-4 py-5 text-sm text-ink-soft sm:px-5">Nenhuma mensagem ainda. Combine aqui o que fazer neste projeto; digite @ para chamar um colega.</p>
      )}

      <form action={action} key={formKey} className="flex flex-col gap-3 border-t border-line bg-sunken/40 px-4 py-4 sm:px-5">
        <input type="hidden" name="billId" value={billId} />
        {claimed.map((id) => (
          <input key={id} type="hidden" name="mention" value={id} />
        ))}
        <MentionTextarea
          name="body"
          label="Nova mensagem"
          rows={3}
          maxLength={5000}
          required
          placeholder="Escreva para a equipe. Use @ para mencionar alguém."
          candidates={candidates}
          defaultValue={state?.values?.body ?? ""}
          onMention={(id) => setClaimed((ids) => (ids.includes(id) ? ids : [...ids, id]))}
          error={state?.errors?.body}
        />
        <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
          <label className="flex min-h-11 items-center gap-2.5 text-sm text-ink">
            <input type="checkbox" name="asTask" checked={asTask} onChange={(e) => setAsTask(e.target.checked)} className="size-[18px] accent-brand" />
            Criar como tarefa para quem eu mencionei
          </label>
          {asTask && (
            <label className="flex flex-col gap-1.5 text-sm font-medium text-ink">
              Prazo <span className="sr-only">(opcional)</span>
              <input type="date" name="dueDate" min={today} defaultValue={state?.values?.dueDate ?? ""} className={`${inputClass} w-44`} />
            </label>
          )}
          <Button type="submit" disabled={pending} icon={<IconSend stroke={1.75} />} className="ml-auto">
            {pending ? "Enviando…" : "Enviar"}
          </Button>
        </div>
        {(state?.errors?.mentionIds || state?.errors?.dueDate) && <Notice tone="warn">{state.errors.mentionIds ?? state.errors.dueDate}</Notice>}
      </form>
    </div>
  );
}
