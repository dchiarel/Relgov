import { getDb } from "@/lib/db";
import { HOME_URL, recordClick } from "@/lib/data/mobilization/public";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  let url = HOME_URL;
  try {
    url = await recordClick(getDb(), token, new Date());
  } catch (err) {
    // Quem clicou chega ao destino mesmo se o registro falhar.
    console.error("clique da mobilização não registrado", err);
  }
  return new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
}
