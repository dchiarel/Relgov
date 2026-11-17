import { readFileSync } from "node:fs";

export type Route = { match: string; fixture?: string; body?: string; status?: number };

export const fixture = (name: string) => readFileSync(`tests/fixtures/${name}`, "utf8");

/**
 * fetch de mentira: responde pela primeira rota cujo `match` aparece na URL.
 * URL sem rota lança erro, para o teste denunciar chamadas inesperadas.
 */
export function fakeFetch(routes: Route[]) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const impl = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init });
    const route = routes.find((r) => url.includes(r.match));
    if (!route) throw new Error(`fetch inesperado: ${url}`);
    const body = route.body ?? (route.fixture ? fixture(route.fixture) : "");
    return new Response(body, { status: route.status ?? 200 });
  }) as typeof fetch;
  return Object.assign(impl, { calls });
}
