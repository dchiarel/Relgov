import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth/guard";
import { getLegislatorPhoto } from "@/lib/data/legislators";

/** Foto oficial guardada no sistema. Sem foto: 404, e a tela mostra as iniciais. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const photo = await getLegislatorPhoto(getDb(), user, (await params).id);
  if (!photo) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(photo.data), {
    headers: {
      "Content-Type": photo.contentType,
      "Cache-Control": "private, max-age=604800",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
