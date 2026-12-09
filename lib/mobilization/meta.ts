import { createHmac, timingSafeEqual } from "node:crypto";

/** Confere `x-hub-signature-256` (`sha256=<hex>`) sobre o corpo CRU da requisição. */
export function verifyMetaSignature(rawBody: string | Uint8Array, header: string | null, appSecret: string): boolean {
  if (!appSecret || !header?.startsWith("sha256=")) return false;
  const given = header.slice("sha256=".length);
  if (!/^[0-9a-f]{64}$/i.test(given)) return false;
  const expected = createHmac("sha256", appSecret).update(rawBody).digest();
  return timingSafeEqual(expected, Buffer.from(given, "hex"));
}

export type InboundMessage = { from: string; id: string; text: string; at: Date };
export type StatusUpdate = { id: string; status: "sent" | "delivered" | "read" | "failed"; error?: string };

const STATUSES = new Set(["sent", "delivered", "read", "failed"]);

type Obj = Record<string, unknown>;
const obj = (x: unknown): Obj | null => (x && typeof x === "object" && !Array.isArray(x) ? (x as Obj) : null);
const arr = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
const str = (x: unknown): string | null => (typeof x === "string" && x ? x : null);
const at = (ts: unknown): Date => {
  const n = Number(ts);
  return Number.isFinite(n) && n > 0 ? new Date(n * 1000) : new Date();
};

function textOf(m: Obj): string {
  return str(obj(m.text)?.body) ?? str(obj(m.button)?.text) ?? str(obj(obj(m.interactive)?.button_reply)?.title) ?? str(obj(obj(m.interactive)?.list_reply)?.title) ?? "";
}

/** Extrai mensagens recebidas e status de entrega do corpo do webhook; nunca lança. */
export function parseWebhook(body: unknown): { messages: InboundMessage[]; statuses: StatusUpdate[] } {
  const messages: InboundMessage[] = [];
  const statuses: StatusUpdate[] = [];
  for (const entry of arr(obj(body)?.entry)) {
    for (const change of arr(obj(entry)?.changes)) {
      const value = obj(obj(change)?.value);
      if (!value) continue;
      for (const raw of arr(value.messages)) {
        const m = obj(raw);
        const from = str(m?.from);
        const id = str(m?.id);
        if (m && from && id) messages.push({ from, id, text: textOf(m), at: at(m.timestamp) });
      }
      for (const raw of arr(value.statuses)) {
        const s = obj(raw);
        const id = str(s?.id);
        const status = str(s?.status);
        if (!s || !id || !status || !STATUSES.has(status)) continue;
        const e = obj(arr(s.errors)[0]);
        const title = str(e?.title) ?? str(e?.message);
        const error = e ? (title ? `${title}${e.code != null ? ` (${String(e.code)})` : ""}` : e.code != null ? String(e.code) : undefined) : undefined;
        statuses.push({ id, status: status as StatusUpdate["status"], ...(error && { error }) });
      }
    }
  }
  return { messages, statuses };
}
