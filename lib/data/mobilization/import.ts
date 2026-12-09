// Importação da base do Representa+ (CSV da TI) e o caminho de volta: as empresas criadas aqui que a TI
// ainda precisa criar lá. Importar junta, não substitui: o que foi decidido no RelGov nunca é desfeito.
import { and, asc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import type { Db } from "@/lib/db";
import { billInterests, bills, companies, companyPeople, consents } from "@/db/schema";
import { REPRESENTA_TERMS_VERSION, addPerson, ensureRepresentaTermsText, upsertCompany, type Channel, type Origin } from "@/lib/data/mobilization/companies";
import type { CompanyCsvRow, CsvIssue } from "@/lib/import/companies-csv";
import { formatCnpj, normalizeCnpj } from "@/lib/mobilization/ids";
import { toCsv } from "@/lib/export/csv";

export type ImportCompaniesReport = {
  created: number;
  updated: number;
  /** Linhas com pessoa de contato (nova ou já existente). */
  people: number;
  /** Consentimentos novos vindos do aceite. */
  consents: number;
  /** Projetos acompanhados novos. */
  interests: number;
  warnings: CsvIssue[];
  errors: CsvIssue[];
};

/**
 * Grava as linhas já validadas por parseCompaniesCsv. Pode rodar de novo com um arquivo mais novo:
 * - situação e origem da empresa ficam como estão (upsertCompany só completa os dados cadastrais);
 * - pessoa é casada pelo e-mail ou pelo telefone; se os dois mudaram, entra como pessoa nova. O nome do arquivo só vale
 *   para pessoa nova (correções feitas aqui ficam). Pessoa casada que já tem outro e-mail fica com o dela (aviso);
 * - consentimento (versão REPRESENTA_TERMS_VERSION) só entra onde a pessoa não tem registro algum naquele canal: nunca
 *   passa por cima de uma revogação, e um aceite já registrado não ganha data nova. O de e-mail só entra para o
 *   endereço que veio no arquivo, e nunca para um endereço descadastrado em qualquer linha do cadastro. WhatsApp nunca;
 * - projeto acompanhado só entra onde a empresa ainda não tem interesse registrado;
 * - nada é apagado. A empresa que está no arquivo já existe no Representa+, então sai da fila de envio para lá.
 */
export async function importCompanies(db: Db, rows: CompanyCsvRow[], origin: Origin): Promise<ImportCompaniesReport> {
  const report: ImportCompaniesReport = { created: 0, updated: 0, people: 0, consents: 0, interests: 0, warnings: [], errors: [] };
  await ensureRepresentaTermsText(db);
  const billByCms = new Map(
    (await db.select({ id: bills.id, cmsId: bills.cmsId }).from(bills).where(isNotNull(bills.cmsId))).map((b) => [b.cmsId!.toLowerCase(), b.id]),
  );

  for (const row of rows) {
    try {
      const done = await db.transaction(async (tx) => {
        const t = tx as unknown as Db;
        const { id, created } = await upsertCompany(t, {
          cnpj: row.cnpj,
          legalName: row.legalName,
          tradeName: row.tradeName,
          city: row.city,
          uf: row.uf,
          origin,
        });
        await t.update(companies).set({ pendingRepresentaSync: false }).where(eq(companies.id, id));
        const counts = { created, people: 0, consents: 0, interests: 0, unknown: [] as string[], emailKept: false };

        if (row.name || row.email || row.phone) {
          // O nome do arquivo só vale para pessoa nova: quem já existe mantém o nome que tem aqui.
          const name = row.name ?? row.email ?? `Contato de ${row.legalName}`;
          const personId = await addPerson(t, id, { name, role: row.role, email: row.email, phone: row.phone, origin }, { keepName: true, keepEmail: true });
          counts.people++;
          const fileEmail = row.email?.trim().toLowerCase() || null;
          const [stored] = await t.select({ email: companyPeople.email }).from(companyPeople).where(eq(companyPeople.id, personId));
          const sameEmail = !!fileEmail && stored?.email?.toLowerCase() === fileEmail;
          counts.emailKept = !!fileEmail && !sameEmail;
          if (row.acceptedAt) {
            const channels: Channel[] = sameEmail && !(await emailSuppressed(t, fileEmail!)) ? ["email", "push"] : ["push"];
            const had = new Set(
              (await t.selectDistinct({ ch: consents.channel }).from(consents).where(and(eq(consents.personId, personId), inArray(consents.channel, channels)))).map(
                (c) => c.ch,
              ),
            );
            for (const channel of channels.filter((c) => !had.has(c))) {
              await t.insert(consents).values({ personId, channel, granted: true, source: "representa", textVersion: REPRESENTA_TERMS_VERSION, at: row.acceptedAt });
              counts.consents++;
            }
          }
        }

        for (const code of new Set(row.projects)) {
          const billId = billByCms.get(code.toLowerCase());
          if (!billId) {
            counts.unknown.push(code);
            continue;
          }
          const added = await t
            .insert(billInterests)
            .values({ companyId: id, billId, following: true, source: "representa" })
            .onConflictDoNothing()
            .returning({ billId: billInterests.billId });
          counts.interests += added.length;
        }
        return counts;
      });
      // Só depois de a linha estar gravada.
      if (done.emailKept) {
        report.warnings.push({ line: row.line, message: "A pessoa encontrada pelo telefone já tem outro e-mail no cadastro; o e-mail do arquivo não foi gravado." });
      }
      if (done.unknown.length) report.warnings.push({ line: row.line, message: `Projeto não encontrado no RelGov (código do CMS): ${done.unknown.join(", ")}.` });
      if (done.created) report.created++;
      else report.updated++;
      report.people += done.people;
      report.consents += done.consents;
      report.interests += done.interests;
    } catch (e) {
      report.errors.push({ line: row.line, message: `Não foi gravada: ${e instanceof Error ? e.message : String(e)}` });
    }
  }
  return report;
}

/** O endereço tem uma revogação vigente de e-mail em alguma linha do cadastro (qualquer empresa). */
async function emailSuppressed(db: Db, email: string): Promise<boolean> {
  const res = (await db.execute(sql`
    select 1 from company_people p
    where lower(p.email) = ${email}
      and (select c.granted from consents c where c.person_id = p.id and c.channel = 'email' order by c.at desc, c.id desc limit 1) = false
    limit 1`)) as unknown as { rows: unknown[] };
  return res.rows.length > 0;
}

const dateBr = (d: Date) => d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

/**
 * Empresas que o RelGov criou ou confirmou e que a TI ainda precisa criar no Representa+ (enquanto não houver API).
 * Uma linha por pessoa de contato; empresa sem pessoa sai numa linha com os campos da pessoa em branco.
 */
export async function pendingRepresentaCsv(db: Db): Promise<string> {
  const rows = await db
    .select({
      cnpj: companies.cnpj,
      legalName: companies.legalName,
      createdAt: companies.createdAt,
      name: companyPeople.name,
      email: companyPeople.email,
      phone: companyPeople.phone,
    })
    .from(companies)
    .leftJoin(companyPeople, eq(companyPeople.companyId, companies.id))
    .where(eq(companies.pendingRepresentaSync, true))
    .orderBy(asc(sql`lower(${companies.legalName})`), asc(companies.id), asc(companyPeople.createdAt), asc(companyPeople.id));
  return toCsv(
    rows.map((r) => ({ ...r, cnpj: formatCnpj(r.cnpj), createdAt: dateBr(r.createdAt) })),
    [
      { key: "cnpj", header: "CNPJ" },
      { key: "legalName", header: "Razão social" },
      { key: "name", header: "Nome" },
      { key: "email", header: "E-mail" },
      { key: "phone", header: "Telefone" },
      { key: "createdAt", header: "Cadastrada em" },
    ],
  );
}

/** A TI confirmou que criou estas empresas no Representa+: saem da fila. Só os CNPJs informados mudam. */
export async function markRepresentaSynced(db: Db, cnpjs: string[]): Promise<{ matched: number; notFound: string[]; invalid: string[] }> {
  const invalid: string[] = [];
  const valid = new Set<string>();
  for (const raw of cnpjs) {
    const c = normalizeCnpj(raw);
    if (c) valid.add(c);
    else invalid.push(raw);
  }
  if (!valid.size) return { matched: 0, notFound: [], invalid };
  const updated = await db
    .update(companies)
    .set({ pendingRepresentaSync: false })
    .where(inArray(companies.cnpj, [...valid]))
    .returning({ cnpj: companies.cnpj });
  const found = new Set(updated.map((u) => u.cnpj));
  return { matched: found.size, notFound: [...valid].filter((c) => !found.has(c)), invalid };
}
