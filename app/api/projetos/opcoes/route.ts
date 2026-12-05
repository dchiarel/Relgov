import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth/guard";
import { searchBillOptions } from "@/lib/data/pickers";

/** Escolha de projeto nos formulários: busca enquanto a pessoa digita. Exige sessão. */
export async function GET(request: Request) {
  const user = await requireUser();
  const q = new URL(request.url).searchParams.get("q") ?? "";
  return NextResponse.json(await searchBillOptions(getDb(), user, q), { headers: { "Cache-Control": "no-store" } });
}
