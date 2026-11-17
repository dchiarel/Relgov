import { getDb } from "@/lib/db";
import { currentUser } from "@/lib/auth/guard";
import { EXPORTS, exportCsv, isExportName } from "@/lib/data/export";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ name: string }> }) {
  const user = await currentUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  const { name } = await params;
  if (!isExportName(name)) return new Response("Not found", { status: 404 });
  const csv = await exportCsv(getDb(), user, name);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${EXPORTS[name].filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
