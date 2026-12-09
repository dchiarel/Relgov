import { getDb } from "@/lib/db";
import { currentUser } from "@/lib/auth/guard";
import { companiesCsv } from "@/lib/data/mobilization/companies";
import { todayInSaoPaulo } from "@/lib/dates";
import { companyFilters } from "../filters";

export const dynamic = "force-dynamic";

/** Planilha das empresas com os mesmos filtros da lista (todas as páginas). */
export async function GET(request: Request) {
  const user = await currentUser();
  // Senha provisória ainda não trocada: as telas mandam trocar a senha; aqui, nada sai.
  if (!user || user.mustChangePassword) return new Response("Unauthorized", { status: 401 });
  const sp = Object.fromEntries(new URL(request.url).searchParams);
  const csv = await companiesCsv(getDb(), companyFilters(sp));
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="empresas-${todayInSaoPaulo()}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
