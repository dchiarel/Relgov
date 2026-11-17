import { UNEXPECTED, type SourceResult } from "./types";

/** O aplicativo se identifica. Nunca se disfarça de navegador nem repete um pedido recusado. */
export const USER_AGENT = "acompanha-fecomercio-rs/0.1";
const TIMEOUT_MS = 60_000;

export async function getText(fetchImpl: typeof fetch, url: string, init: RequestInit = {}): Promise<SourceResult<string>> {
  try {
    const headers = new Headers(init.headers);
    headers.set("User-Agent", USER_AGENT);
    const res = await fetchImpl(url, { ...init, headers, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
    return { ok: true, data: await res.text() };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function getJson<T = unknown>(fetchImpl: typeof fetch, url: string, init: RequestInit = {}): Promise<SourceResult<T>> {
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  const text = await getText(fetchImpl, url, { ...init, headers });
  if (!text.ok) return text;
  try {
    return { ok: true, data: JSON.parse(text.data) as T };
  } catch {
    return { ok: false, error: UNEXPECTED };
  }
}

/** Onde há um só elemento, algumas fontes devolvem objeto em vez de lista. */
export function asArray<T>(x: T | T[] | null | undefined): T[] {
  return x == null ? [] : Array.isArray(x) ? x : [x];
}
