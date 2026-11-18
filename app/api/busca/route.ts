import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth/guard";
import { globalSearch } from "@/lib/data/search";

/** Busca rápida (janela de busca do topo). Exige sessão, como o resto do aplicativo. */
export async function GET(request: Request) {
  const user = await requireUser();
  const q = new URL(request.url).searchParams.get("q") ?? "";
  return NextResponse.json(await globalSearch(getDb(), user, q), { headers: { "Cache-Control": "no-store" } });
}
