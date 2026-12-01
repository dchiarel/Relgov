import { getDb } from "@/lib/db";
import { isCronAuthorized } from "@/lib/cron-auth";
import { syncAllLegislators, syncPhotos } from "@/lib/data/legislators";
import { syncBirthdates } from "@/lib/data/birthdays";
import { sourceFor } from "@/lib/sources";

export const dynamic = "force-dynamic";
export const maxDuration = 900;

export async function GET(request: Request) {
  if (!isCronAuthorized(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return new Response("Unauthorized", { status: 401 });
  }
  const report = await syncAllLegislators(getDb(), {
    alrs: sourceFor("alrs"),
    camara: sourceFor("camara"),
    senado: sourceFor("senado"),
  });
  // Fotos novas ou trocadas na fonte; quem falhar é tentado de novo na semana seguinte.
  const photos = await syncPhotos(getDb());
  // Data de nascimento de quem ainda não tem (Câmara e Senado; a ALRS não publica).
  const birthdates = await syncBirthdates(getDb(), { camara: sourceFor("camara"), senado: sourceFor("senado") });
  return Response.json({ report, photos, birthdates });
}
