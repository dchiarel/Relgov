import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth/guard";
import { unreadCount } from "@/lib/data/notifications";

/** Quantos avisos não lidos (o sino). Gera antes os avisos de lembretes que venceram. */
export async function GET() {
  const user = await requireUser();
  const count = await unreadCount(getDb(), user, new Date());
  return NextResponse.json({ count }, { headers: { "Cache-Control": "no-store" } });
}
