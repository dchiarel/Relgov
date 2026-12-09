import { sql, type SQL } from "drizzle-orm";
import type { Db } from "@/lib/db";

export type Channel = "whatsapp" | "email" | "push";
export type AudienceFilter = {
  billId?: string;
  following?: boolean;
  stance?: "apoia" | "nao_apoia";
  minRelevance?: number;
  topicIds?: string[];
  cities?: string[];
  onlyConfirmed: boolean;
};
export type Recipient = { personId: string; companyId: string; channel: Channel };

const ALL: Channel[] = ["whatsapp", "email", "push"];
const list = (xs: string[]) => sql.join(xs.map((x) => sql`${x}`), sql`, `);

/** Condições sobre a empresa `c`. */
function companyConditions(f: AudienceFilter): SQL {
  // Em conferência nunca entra: a equipe ainda não decidiu. Descadastrada, também não.
  const conds: SQL[] = [f.onlyConfirmed ? sql`c.status = 'confirmado'` : sql`c.status in ('nao_confirmado', 'confirmado')`];
  if (f.billId) {
    const bi: SQL[] = [sql`bi.company_id = c.id`, sql`bi.bill_id = ${f.billId}`];
    if (f.following !== undefined) bi.push(sql`bi.following = ${f.following}`);
    if (f.stance) bi.push(sql`bi.stance = ${f.stance}`);
    if (f.minRelevance !== undefined) bi.push(sql`bi.relevance >= ${f.minRelevance}`);
    conds.push(sql`exists (select 1 from bill_interests bi where ${sql.join(bi, sql` and `)})`);
  }
  if (f.topicIds?.length) {
    conds.push(sql`exists (select 1 from company_topics ct where ct.company_id = c.id and ct.topic_id in (${list(f.topicIds)}))`);
  }
  if (f.cities?.length) {
    const cities = f.cities.map((x) => x.trim().toLowerCase());
    conds.push(sql`lower(coalesce(c.city, '')) in (${list(cities)})`);
  }
  return sql.join(conds, sql` and `);
}

/** Quem recebe o disparo em cada canal, numa única consulta. Um registro por endereço e canal (push: por empresa). */
export async function resolveAudience(db: Db, f: AudienceFilter, channels: Channel[]): Promise<Recipient[]> {
  const wanted = ALL.filter((c) => channels.includes(c));
  if (!wanted.length) return [];
  const parts: SQL[] = [];
  // Um envio por endereço: o mesmo e-mail (sem diferenciar maiúsculas) ou telefone em várias empresas recebe uma vez só,
  // pela pessoa mais antiga entre as que podem receber.
  if (wanted.includes("email")) {
    parts.push(sql`(select person_id, company_id, channel from (
      select distinct on (lower(p.email)) p.id as person_id, p.company_id, 'email'::text as channel
      from company_people p join elig c on c.id = p.company_id
      join cur on cur.person_id = p.id and cur.channel = 'email' and cur.granted
      where p.email is not null and p.email <> '' and not p.invalid_email
      order by lower(p.email), p.created_at, p.id) e)`);
  }
  if (wanted.includes("whatsapp")) {
    parts.push(sql`(select person_id, company_id, channel from (
      select distinct on (p.phone) p.id as person_id, p.company_id, 'whatsapp'::text as channel
      from company_people p join elig c on c.id = p.company_id
      join cur on cur.person_id = p.id and cur.channel = 'whatsapp' and cur.granted
      where p.phone is not null and p.phone <> '' and not p.invalid_phone
      order by p.phone, p.created_at, p.id) w)`);
  }
  if (wanted.includes("push")) {
    // Push vai para a empresa (as inscrições são dela), pela pessoa principal.
    parts.push(sql`(select p.id as person_id, p.company_id, 'push'::text as channel
      from (select distinct on (company_id) id, company_id from company_people order by company_id, created_at, id) p
      join elig c on c.id = p.company_id
      join cur on cur.person_id = p.id and cur.channel = 'push' and cur.granted
      where exists (select 1 from push_subscriptions s where s.company_id = p.company_id and s.active))`);
  }
  const query = sql`
    with cur as (
      select distinct on (person_id, channel) person_id, channel, granted
      from consents where channel in (${list(wanted)})
      order by person_id, channel, at desc, id desc
    ), elig as (
      select c.id from companies c where ${companyConditions(f)}
    )
    ${sql.join(parts, sql` union all `)}`;
  const res = (await db.execute(query)) as unknown as { rows: { person_id: string; company_id: string; channel: Channel }[] };
  return res.rows.map((r) => ({ personId: r.person_id, companyId: r.company_id, channel: r.channel }));
}

/** Conta exatamente o que resolveAudience entrega (mesma consulta). */
export async function countAudience(db: Db, f: AudienceFilter, channels: Channel[]): Promise<{ companies: number; byChannel: Record<Channel, number> }> {
  const rows = await resolveAudience(db, f, channels);
  const byChannel: Record<Channel, number> = { whatsapp: 0, email: 0, push: 0 };
  for (const r of rows) byChannel[r.channel]++;
  return { companies: new Set(rows.map((r) => r.companyId)).size, byChannel };
}
