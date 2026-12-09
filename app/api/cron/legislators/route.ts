import { getDb } from "@/lib/db";
import { mailAdmins, reportRoutineFailure } from "@/lib/data/health";
import { sendMail } from "@/lib/mail";
import { isCronAuthorized } from "@/lib/cron-auth";
import { syncAllLegislators, syncPhotos } from "@/lib/data/legislators";
import { syncBirthdates } from "@/lib/data/birthdays";
import { sourceFor } from "@/lib/sources";
import { houseLabel } from "@/lib/labels";

export const dynamic = "force-dynamic";
export const maxDuration = 900;

export async function GET(request: Request) {
  if (!isCronAuthorized(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return new Response("Unauthorized", { status: 401 });
  }
  try {
    const report = await syncAllLegislators(getDb(), {
      alrs: sourceFor("alrs"),
      camara: sourceFor("camara"),
      senado: sourceFor("senado"),
    });
    // Fonte incompleta (comum na virada de legislatura): ninguém foi desativado; quem administra é avisado.
    const warnings = report.flatMap((r) => (r.ok && r.warning ? [`${houseLabel(r.house)}: ${r.warning}`] : []));
    if (warnings.length) {
      const appUrl = process.env.APP_URL ?? "http://localhost:3000";
      const text = `A atualização semanal de parlamentares recebeu uma lista incompleta.\n\n${warnings.join("\n")}\n\nOs que vieram foram atualizados; quem não veio continua como em exercício. Depois da posse de uma nova legislatura, rode a rotina de novo (veja deploy/setup.md).\n\n${appUrl}`;
      await mailAdmins(getDb(), sendMail, "RelGov: lista de parlamentares incompleta", text).catch((e) => console.error("Não foi possível avisar os administradores:", e));
    }
    // Fotos novas ou trocadas na fonte; quem falhar é tentado de novo na semana seguinte.
    const photos = await syncPhotos(getDb());
    // Data de nascimento de quem ainda não tem (Câmara e Senado; a ALRS não publica).
    const birthdates = await syncBirthdates(getDb(), { camara: sourceFor("camara"), senado: sourceFor("senado") });
    return Response.json({ report, photos, birthdates });
  } catch (err) {
    // Avisa quem administra; o monitor externo também vê o atraso pela página de saúde.
    await reportRoutineFailure(getDb(), { sendMail, appUrl: process.env.APP_URL ?? "http://localhost:3000" }, "parlamentares", err);
    return new Response("A rotina falhou.", { status: 500 });
  }
}
