import { getDb } from "@/lib/db";
import { parseWebhook, verifyMetaSignature } from "@/lib/mobilization/meta";
import { applyStatuses, recordInbound } from "@/lib/data/mobilization/public";
import { botRuntime, handleInboundBatch } from "@/lib/data/mobilization/bot";

export const dynamic = "force-dynamic";

const MAX_BODY = 1_000_000;
const tooBig = () => new Response("Corpo grande demais.", { status: 413 });

/** Lê o corpo em pedaços e desiste assim que passa do limite; devolve os bytes exatos. */
async function readLimited(request: Request, max: number): Promise<Buffer | null> {
  if (!request.body) return Buffer.alloc(0);
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

/** Verificação do webhook pela Meta. */
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const expected = process.env.WA_VERIFY_TOKEN;
  if (expected && q.get("hub.mode") === "subscribe" && q.get("hub.verify_token") === expected) {
    return new Response(q.get("hub.challenge") ?? "", { status: 200, headers: { "Content-Type": "text/plain" } });
  }
  return new Response("Forbidden", { status: 403 });
}

export async function POST(request: Request) {
  const secret = process.env.WA_APP_SECRET;
  if (!secret) return new Response("Webhook não configurado.", { status: 503 });
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_BODY) return tooBig();
  // A assinatura vale sobre o corpo cru: lê o texto antes de interpretar o JSON.
  const raw = await readLimited(request, MAX_BODY);
  if (raw === null) return tooBig();
  if (!verifyMetaSignature(raw, request.headers.get("x-hub-signature-256"), secret)) {
    return new Response("Assinatura inválida.", { status: 401 });
  }
  let json: unknown;
  try {
    json = JSON.parse(raw.toString("utf8"));
  } catch {
    return new Response("Corpo inválido.", { status: 400 });
  }
  const { messages, statuses } = parseWebhook(json);
  const db = getDb();
  // Só as mensagens novas: a Meta repete entregas, e a repetida não pode gerar uma segunda resposta.
  const fresh = await recordInbound(db, messages);
  await applyStatuses(db, statuses, new Date());
  // O robô responde depois do 200: a Meta reenvia o que demora, e as respostas podem levar segundos.
  if (fresh.length) botRuntime.schedule(() => handleInboundBatch(db, fresh));
  return new Response("ok", { status: 200 });
}
