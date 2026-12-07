import { getDb } from "@/lib/db";
import { healthStatus, readLastBackup } from "@/lib/data/health";

export const dynamic = "force-dynamic";

/**
 * Página de saúde para um monitor externo (UptimeRobot, Better Stack…): 200 quando o banco
 * responde, a rotina diária está em dia e a cópia de segurança chegou ao OneDrive; 503 caso contrário. Pública e sem dados da equipe.
 */
export async function GET() {
  const health = await healthStatus(getDb(), new Date(), await readLastBackup(process.env.BACKUP_STATUS_FILE));
  return Response.json(health, { status: health.ok ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
