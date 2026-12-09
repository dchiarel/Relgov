import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth/guard";
import { getNoteFigure } from "@/lib/data/notes";
import { FIGURE_TYPES } from "@/lib/notes/figure";

/** Imagem de figura de argumento. Só para quem está logado; a imagem nunca muda, então o cache é longo. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const figure = await getNoteFigure(getDb(), user, (await params).id);
  if (!figure || !FIGURE_TYPES.includes(figure.contentType)) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(figure.data), {
    headers: {
      "Content-Type": figure.contentType,
      "Cache-Control": "private, max-age=604800, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Content-Disposition": "inline",
    },
  });
}
