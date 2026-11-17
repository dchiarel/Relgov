import { and, eq, max } from "drizzle-orm";
import type { Db } from "@/lib/db";
import { bills } from "@/db/schema";
import type { User } from "@/lib/auth/types";
import { MANUAL_HOUSE, MANUAL_TYPE, validateManual, type ManualInput } from "@/lib/manual";

type Result<T> = ({ ok: true } & T) | { ok: false; errors: Record<string, string> };

/**
 * Inclui um projeto manual com o próximo número do ano de entrada (MAN 1/2027, MAN 2/2027...).
 * `today` é a data de Brasília. Se duas pessoas incluírem ao mesmo tempo, a restrição única do
 * banco barra o número repetido e a inclusão tenta o seguinte.
 */
export async function createManualBill(db: Db, user: User, input: ManualInput, today: string): Promise<Result<{ billId: string }>> {
  const valid = validateManual(input);
  if (!valid.ok) return valid;
  const year = Number(today.slice(0, 4));
  for (let attempt = 0; attempt < 5; attempt++) {
    const [{ last }] = await db
      .select({ last: max(bills.number) })
      .from(bills)
      .where(and(eq(bills.house, MANUAL_HOUSE), eq(bills.type, MANUAL_TYPE), eq(bills.year, year)));
    try {
      const [row] = await db
        .insert(bills)
        .values({
          house: MANUAL_HOUSE,
          type: MANUAL_TYPE,
          number: (last ?? 0) + 1,
          year,
          ...valid.values,
          ownerId: input.ownerId || null,
          createdBy: user.id,
        })
        .returning({ id: bills.id });
      return { ok: true, billId: row.id };
    } catch (err) {
      // Só número repetido (outra inclusão no mesmo instante) merece nova tentativa, relendo o maior número.
      const e = err as { code?: string; cause?: { code?: string } };
      if ((e.code ?? e.cause?.code) !== "23505" || attempt === 4) throw err;
    }
  }
  throw new Error("inalcançável");
}

/** Altera tipo, esfera, título, descrição e local. O número não muda. */
export async function updateManualBill(db: Db, _user: User, billId: string, input: ManualInput): Promise<Result<object>> {
  const valid = validateManual(input);
  const [bill] = await db.select({ house: bills.house }).from(bills).where(eq(bills.id, billId));
  if (!bill || bill.house !== MANUAL_HOUSE) return { ok: false, errors: { _: "Só projetos manuais são editados aqui." } };
  if (!valid.ok) return valid;
  await db.update(bills).set(valid.values).where(eq(bills.id, billId));
  return { ok: true };
}
