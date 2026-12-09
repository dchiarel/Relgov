import type { Metadata } from "next";
import { AuthFrame } from "@/components/auth-frame";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/feedback";
import { getDb } from "@/lib/db";
import { describeUnsubscribe } from "@/lib/data/mobilization/public";
import { unsubscribeAction } from "./actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Descadastro", robots: { index: false, follow: false } };

const BY_CHANNEL: Record<string, string> = { email: "por e-mail", whatsapp: "por WhatsApp", push: "por notificação" };

export default async function UnsubscribePage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ feito?: string }> }) {
  const { token } = await params;
  const { feito } = await searchParams;
  const view = await describeUnsubscribe(getDb(), token);

  if (view.kind === "invalido") {
    return (
      <AuthFrame title="Link inválido ou expirado">
        <Notice tone="warn">Não encontramos este pedido de descadastro. Se você ainda recebe mensagens indesejadas, responda SAIR no WhatsApp ou fale com a Fecomércio-RS.</Notice>
      </AuthFrame>
    );
  }
  if (view.kind === "teste") {
    return (
      <AuthFrame title="Descadastro">
        <Notice>Este é um envio de teste; nada foi alterado.</Notice>
      </AuthFrame>
    );
  }

  const channel = BY_CHANNEL[view.channel] ?? "deste canal";
  if (view.done && (feito === "todos" || feito === "canal")) {
    return (
      <AuthFrame title="Pronto" intro="Seu pedido foi registrado.">
        <Notice tone="ok">{feito === "todos" ? "Você não receberá mais mensagens da Fecomércio-RS sobre mobilização." : `Você não receberá mais mensagens ${channel}.`}</Notice>
      </AuthFrame>
    );
  }
  return (
    <AuthFrame title="Deixar de receber" intro="Escolha o que você não quer mais receber da Fecomércio-RS sobre projetos de lei e mobilização do setor.">
      {view.done && (
        <div className="mb-4">
          <Notice>Você já pediu para deixar de receber mensagens {channel}.</Notice>
        </div>
      )}
      <div className="flex flex-col gap-3">
        <form action={unsubscribeAction.bind(null, token, "canal")}>
          <Button type="submit" size="lg" className="w-full whitespace-normal">
            Não receber mais {channel}
          </Button>
        </form>
        <form action={unsubscribeAction.bind(null, token, "todos")}>
          <Button type="submit" variant="secondary" size="lg" className="w-full whitespace-normal">
            Não receber mais nada
          </Button>
        </form>
      </div>
    </AuthFrame>
  );
}
