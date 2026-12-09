import { and, eq, isNotNull, isNull, ne, notInArray, or, sql } from "drizzle-orm";
import type { Db } from "@/lib/db";
import { legislatorPhotos, legislators } from "@/db/schema";
import type { User } from "@/lib/auth/types";
import { isUuid } from "@/lib/ids";
import { USER_AGENT } from "@/lib/sources/http";
import { HOUSES, type Committee, type House, type Source, type SourceLegislator } from "@/lib/sources";

/**
 * Espelha a lista oficial de uma Casa: insere, atualiza e marca como inativo quem saiu.
 * Uma lista vazia é tratada como falha da fonte e não desativa ninguém. Uma lista com menos da
 * metade dos ativos (fonte incompleta, comum na virada de legislatura) atualiza quem veio, mas não
 * desativa ninguém e devolve um aviso para a rotina repassar a quem administra.
 */
export async function syncLegislators(db: Db, house: House, list: SourceLegislator[]): Promise<{ count: number; warning?: string }> {
  if (list.length === 0) return { count: 0 };
  const [{ active }] = await db
    .select({ active: sql<number>`count(*)::int` })
    .from(legislators)
    .where(and(eq(legislators.house, house), eq(legislators.active, true)));
  await db
    .insert(legislators)
    .values(list.map((l) => ({ house, officialId: l.officialId, name: l.name, party: l.party, state: l.state, active: true, photoUrl: l.photoUrl ?? null, email: l.email ?? "" })))
    .onConflictDoUpdate({
      target: [legislators.house, legislators.officialId],
      set: { name: sql`excluded.name`, party: sql`excluded.party`, state: sql`excluded.state`, active: true, photoUrl: sql`excluded.photo_url`, email: sql`excluded.email` },
    });
  if (list.length * 2 < active) {
    return {
      count: list.length,
      warning: `A fonte devolveu só ${list.length} parlamentares, contra ${active} ativos no RelGov; ninguém foi marcado como fora de exercício. Rode a rotina de novo mais tarde.`,
    };
  }
  await db
    .update(legislators)
    .set({ active: false })
    .where(
      and(
        eq(legislators.house, house),
        notInArray(
          legislators.officialId,
          list.map((l) => l.officialId),
        ),
      ),
    );
  return { count: list.length };
}

export type LegislatorSyncReport = ({ house: House; ok: true; count: number; warning?: string } | { house: House; ok: false; error: string })[];

/** Chamada só pela rota de cron. A falha de uma Casa não afeta as outras. */
export async function syncAllLegislators(db: Db, sources: Record<House, Source>): Promise<LegislatorSyncReport> {
  const report: LegislatorSyncReport = [];
  for (const house of HOUSES) {
    const r = await sources[house].fetchLegislators();
    if (!r.ok) {
      report.push({ house, ok: false, error: r.error });
      continue;
    }
    report.push({ house, ok: true, ...(await syncLegislators(db, house, r.data)) });
  }
  return report;
}

const MAX_PHOTO_BYTES = 2_000_000;
/** Só formatos de foto comuns: nada de SVG (que pode levar script) nem outros tipos. */
export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
/** Só fotos dos sites oficiais das Casas, em https. */
const PHOTO_HOSTS = [/(^|\.)camara\.leg\.br$/i, /(^|\.)senado\.leg\.br$/i, /(^|\.)senado\.gov\.br$/i, /(^|\.)al\.rs\.gov\.br$/i];
function officialPhotoUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === "https:" && !u.port && PHOTO_HOSTS.some((rx) => rx.test(u.hostname));
  } catch {
    return false;
  }
}

/**
 * Baixa as fotos oficiais que faltam ou que mudaram na fonte. Chamada pela rotina semanal de
 * parlamentares. Quem falhou é tentado de novo na próxima rodada.
 */
export async function syncPhotos(db: Db, fetchImpl: typeof fetch = fetch, concurrency = 6): Promise<{ saved: number; failed: number }> {
  const todo = await db
    .select({ id: legislators.id, url: legislators.photoUrl })
    .from(legislators)
    .leftJoin(legislatorPhotos, eq(legislatorPhotos.legislatorId, legislators.id))
    .where(and(eq(legislators.active, true), isNotNull(legislators.photoUrl), or(isNull(legislatorPhotos.sourceUrl), ne(legislatorPhotos.sourceUrl, legislators.photoUrl))));
  let saved = 0;
  let failed = 0;
  const queue = [...todo];
  async function worker() {
    for (let item = queue.shift(); item; item = queue.shift()) {
      try {
        if (!officialPhotoUrl(item.url!)) throw new Error("endereço fora das Casas");
        // Redirecionamento não é seguido: um endereço oficial não pode levar a outro lugar.
        const res = await fetchImpl(item.url!, { headers: { "User-Agent": USER_AGENT }, redirect: "manual", signal: AbortSignal.timeout(30_000) });
        const type = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
        if (!res.ok || !PHOTO_TYPES.includes(type)) throw new Error("não é foto");
        if (Number(res.headers.get("content-length") ?? 0) > MAX_PHOTO_BYTES) throw new Error("grande demais");
        const data = Buffer.from(await res.arrayBuffer());
        if (data.length === 0 || data.length > MAX_PHOTO_BYTES) throw new Error("tamanho inválido");
        await db
          .insert(legislatorPhotos)
          .values({ legislatorId: item.id, contentType: type, data, sourceUrl: item.url! })
          .onConflictDoUpdate({ target: legislatorPhotos.legislatorId, set: { contentType: type, data, sourceUrl: item.url!, fetchedAt: new Date() } });
        saved++;
      } catch {
        failed++;
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, queue.length) }, worker));
  return { saved, failed };
}

export async function getLegislatorPhoto(db: Db, _user: User, legislatorId: string) {
  if (!isUuid(legislatorId)) return null;
  const [p] = await db.select().from(legislatorPhotos).where(eq(legislatorPhotos.legislatorId, legislatorId));
  return p ?? null;
}

const COMMITTEES_TTL_MS = 7 * 24 * 3600_000;

/**
 * Comissões atuais do parlamentar, guardadas por 7 dias. Se a fonte falhar, devolve o que havia.
 * `supported` é falso onde a Casa não publica comissões (ALRS).
 */
export async function getCommittees(
  db: Db,
  _user: User,
  legislatorId: string,
  lookup: (house: House) => Source,
  now: Date = new Date(),
): Promise<{ list: Committee[]; supported: boolean }> {
  const [l] = await db.select().from(legislators).where(eq(legislators.id, legislatorId));
  if (!l) return { list: [], supported: false };
  const source = lookup(l.house as House);
  if (!source.fetchCommittees) return { list: [], supported: false };
  const cached = l.committees ?? [];
  if (l.committeesAt && now.getTime() - l.committeesAt.getTime() < COMMITTEES_TTL_MS) return { list: cached, supported: true };
  const r = await source.fetchCommittees(l.officialId);
  if (!r.ok) return { list: cached, supported: true };
  await db.update(legislators).set({ committees: r.data, committeesAt: now }).where(eq(legislators.id, l.id));
  return { list: r.data, supported: true };
}
