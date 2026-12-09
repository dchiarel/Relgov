import { getDb } from "@/lib/db";
import { currentUser } from "@/lib/auth/guard";
import { pendingRepresentaCsv } from "@/lib/data/mobilization/import";
import { todayInSaoPaulo } from "@/lib/dates";

export const dynamic = "force-dynamic";

/** Planilha para a TI: empresas criadas ou confirmadas aqui que ainda precisam ser criadas no Representa+. Só administradores. */
export async function GET() {
  const user = await currentUser();
  // Senha provisória ainda não trocada: as telas mandam trocar a senha; aqui, nada sai.
  if (!user || user.mustChangePassword) return new Response("Unauthorized", { status: 401 });
  if (user.role !== "admin") return new Response("Forbidden", { status: 403 });
  const csv = await pendingRepresentaCsv(getDb());
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="empresas-para-o-representa-${todayInSaoPaulo()}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
