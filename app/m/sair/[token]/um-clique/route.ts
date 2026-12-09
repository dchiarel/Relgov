import { getDb } from "@/lib/db";
import { unsubscribeByToken } from "@/lib/data/mobilization/public";

export const dynamic = "force-dynamic";

/** Descadastro de um clique (RFC 8058): o cliente de e-mail faz POST com `List-Unsubscribe=One-Click`. */
export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  // O corpo pode vir como urlencoded ou multipart/form-data (RFC 8058).
  let one: FormDataEntryValue | null = null;
  try {
    one = (await request.formData()).get("List-Unsubscribe");
  } catch {
    return new Response("Pedido inválido.", { status: 400 });
  }
  if (one !== "One-Click") {
    return new Response("Pedido inválido.", { status: 400 });
  }
  const result = await unsubscribeByToken(getDb(), token, "canal", new Date());
  if (result === "invalido") return new Response("Link inválido ou expirado.", { status: 404 });
  return new Response("Descadastrado.", { status: 200 });
}
