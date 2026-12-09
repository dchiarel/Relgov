import { getDb } from "@/lib/db";
import { parseWebhook, verifyMetaSignature } from "@/lib/mobilization/meta";
import { applyStatuses, recordInbound } from "@/lib/data/mobilization/public";

export const dynamic = "force-dynamic";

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
  const MAX = 1_000_000;
  if (Number(request.headers.get("content-length") ?? 0) > MAX) return new Response("Corpo grande demais.", { status: 413 });
  // A assinatura vale sobre o corpo cru: lê o texto antes de interpretar o JSON.
  const raw = await request.text();
  if (Buffer.byteLength(raw) > MAX) return new Response("Corpo grande demais.", { status: 413 });
  if (!verifyMetaSignature(raw, request.headers.get("x-hub-signature-256"), secret)) {
    return new Response("Assinatura inválida.", { status: 401 });
  }
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return new Response("Corpo inválido.", { status: 400 });
  }
  const { messages, statuses } = parseWebhook(json);
  const db = getDb();
  await recordInbound(db, messages);
  await applyStatuses(db, statuses, new Date());
  return new Response("ok", { status: 200 });
}
