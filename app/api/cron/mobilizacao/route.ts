import { getDb } from "@/lib/db";
import { reportRoutineFailure } from "@/lib/data/health";
import { sendMail } from "@/lib/mail";
import { isCronAuthorized } from "@/lib/cron-auth";
import { runDeliveryWorker } from "@/lib/data/mobilization/worker";
import { channelsFromEnv } from "@/lib/mobilization/channels";

export const dynamic = "force-dynamic";
// Roda a cada minuto; o crontab corta em 55 s.
export const maxDuration = 55;

export async function GET(request: Request) {
  if (!isCronAuthorized(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return new Response("Unauthorized", { status: 401 });
  }
  const appUrl = process.env.APP_URL ?? "http://localhost:3000";
  try {
    const report = await runDeliveryWorker(getDb(), { channels: channelsFromEnv(), now: new Date(), appUrl });
    return Response.json(report);
  } catch (err) {
    // Roda a cada minuto: no máximo um aviso por hora, para não inundar a caixa dos administradores.
    await reportRoutineFailure(getDb(), { sendMail, appUrl }, "mobilização", err, {
      subject: "RelGov: a fila de envio da mobilização falhou",
      impact: "As mensagens da mobilização ficam na fila até a rotina voltar a funcionar.",
      throttleMinutes: 60,
    });
    return new Response("A rotina falhou.", { status: 500 });
  }
}
