import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth/guard";
import { getLegislatorPhoto, PHOTO_TYPES } from "@/lib/data/legislators";

/** Foto oficial guardada no sistema. Sem foto: 404, e a tela mostra as iniciais. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const photo = await getLegislatorPhoto(getDb(), user, (await params).id);
  // Sem foto: 404 guardado por um dia, para a tela não pedir de novo a cada visita.
  if (!photo || !PHOTO_TYPES.includes(photo.contentType)) return new Response(null, { status: 404, headers: { "Cache-Control": "private, max-age=86400" } });
  return new Response(new Uint8Array(photo.data), {
    headers: {
      "Content-Type": photo.contentType,
      "Cache-Control": "private, max-age=604800",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Content-Disposition": "inline",
    },
  });
}
