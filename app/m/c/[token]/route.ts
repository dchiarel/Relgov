import { getDb } from "@/lib/db";
import { HOME_URL, recordClick } from "@/lib/data/mobilization/public";

export const dynamic = "force-dynamic";

async function redirectFor(params: Promise<{ token: string }>, record: boolean) {
  const { token } = await params;
  let url = HOME_URL;
  try {
    url = await recordClick(getDb(), token, new Date(), record);
  } catch (err) {
    // Quem clicou chega ao destino mesmo se o registro falhar.
    console.error("clique da mobilização não registrado", err);
  }
  return new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
}

export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  return redirectFor(params, true);
}

/** Verificadores de link fazem HEAD: redireciona igual, sem contar como clique. */
export async function HEAD(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  return redirectFor(params, false);
}
