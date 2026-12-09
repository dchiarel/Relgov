import { getDb } from "@/lib/db";
import { unsubscribeByToken } from "@/lib/data/mobilization/public";

export const dynamic = "force-dynamic";

/** Descadastro de um clique (RFC 8058): o cliente de e-mail faz POST com `List-Unsubscribe=One-Click`. */
export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const form = new URLSearchParams(await request.text());
  if (form.get("List-Unsubscribe") !== "One-Click") {
    return new Response("Pedido inválido.", { status: 400 });
  }
  const result = await unsubscribeByToken(getDb(), token, "canal", new Date());
  if (result === "invalido") return new Response("Link inválido ou expirado.", { status: 404 });
  return new Response("Descadastrado.", { status: 200 });
}
