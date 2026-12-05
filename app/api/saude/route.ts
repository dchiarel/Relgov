import { getDb } from "@/lib/db";
import { healthStatus } from "@/lib/data/health";

export const dynamic = "force-dynamic";

/**
 * Página de saúde para um monitor externo (UptimeRobot, Better Stack…): 200 quando o banco
 * responde e a rotina diária está em dia; 503 caso contrário. Pública e sem dados da equipe.
 */
export async function GET() {
  const health = await healthStatus(getDb(), new Date());
  return Response.json(health, { status: health.ok ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
