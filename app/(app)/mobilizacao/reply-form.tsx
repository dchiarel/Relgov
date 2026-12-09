"use client";

import { useActionState } from "react";
import { IconSend } from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { textareaClass } from "@/components/ui/field";
import { replyConversationAction } from "./actions";

/** Caixa de resposta de uma conversa. Enviada, o campo esvazia; se não saiu, o texto continua lá. */
export function ReplyForm({ phone, label }: { phone: string; label: string }) {
  const [state, action, pending] = useActionState(replyConversationAction, null);
  const id = `resposta-${phone}`;
  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="phone" value={phone} />
      <label htmlFor={id} className="text-sm font-medium text-ink">
        {label}
      </label>
      <textarea id={id} name="text" defaultValue={state && !state.ok ? state.text : ""} rows={3} maxLength={4000} required className={`${textareaClass} min-h-24`} />
      {state && (
        <p role={state.ok ? "status" : "alert"} className={`text-[13px] font-medium ${state.ok ? "text-ok" : "text-danger"}`}>
          {state.message}
        </p>
      )}
      <Button type="submit" variant="secondary" size="sm" disabled={pending} icon={<IconSend stroke={1.75} />} className="self-start">
        {pending ? "Enviando…" : "Responder pelo WhatsApp"}
      </Button>
    </form>
  );
}
