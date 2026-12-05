import { and, eq, max, sql } from "drizzle-orm";
import type { Db } from "@/lib/db";
import { bills, noteArguments, noteVersions, users } from "@/db/schema";
import { MANUAL_HOUSE, MANUAL_TYPE } from "@/lib/manual";
import { DEFAULT_NOTE_ICON } from "@/lib/notes/icons";
import { matchAssessor, type Resolved } from "@/lib/import/cms/match";
import { planFor, type CmsProject, type Plan } from "@/lib/import/cms/projects";

/**
 * Importa os projetos exportados do CMS antigo. Só acrescenta: nunca altera ementa, posição,
 * responsável ou nota que já existam no RelGov. Rodar de novo com uma exportação mais nova traz
 * apenas o que faltou. Com `write: false` simula (mesmo relatório, nada gravado).
 */
export type ImportOptions = {
  write: boolean;
  exportDate: Date;
  /** AAAA-MM-DD: dá o ano da numeração MAN. */
  today: string;
  /** Casa de projeto sem Casa definida (CONGRESSO ou vazio), pelas fontes oficiais. */
  resolve: (p: CmsProject) => Promise<Resolved>;
};

export type ImportReport = {
  counts: { tracked: number; untracked: number; manual: number; notes: number; arguments: number; owners: number; alreadyThere: number; skipped: number };
  lines: { cmsId: string; label: string; issue: string }[];
};

const LIMIT = { summary: 4000, body: 4000, title: 120, manualTitle: 200, nickname: 80 };
const CUT = " […]";

class DryRun extends Error {}

export async function importCms(db: Db, projects: CmsProject[], opts: ImportOptions): Promise<ImportReport> {
  const report: ImportReport = {
    counts: { tracked: 0, untracked: 0, manual: 0, notes: 0, arguments: 0, owners: 0, alreadyThere: 0, skipped: 0 },
    lines: [],
  };
  const note = (p: CmsProject, issue: string) => report.lines.push({ cmsId: p.cmsId, label: `${p.type} ${p.number}/${p.year}`, issue });
  const team = await db.select({ id: users.id, name: users.name }).from(users);

  // 1. Fora da transação: decide o destino e consulta as fontes só para quem ainda não está no banco.
  const known = new Set((await db.select({ c: bills.cmsId }).from(bills)).map((r) => r.c).filter(Boolean));
  const work: { p: CmsProject; plan: Plan; resolved?: Resolved }[] = [];
  for (const p of projects) {
    const plan = planFor(p);
    let resolved: Resolved | undefined;
    if (plan.kind === "bill" && plan.house === null && !known.has(p.cmsId)) resolved = await opts.resolve(p);
    work.push({ p, plan, resolved });
  }

  // 2. Numa transação: grava (ou simula e desfaz).
  try {
    await db.transaction(async (tx) => {
      const year = Number(opts.today.slice(0, 4));
      for (const { p, plan, resolved } of work) {
        if (plan.kind === "skip") {
          report.counts.skipped++;
          note(p, `pulado: ${plan.reason}`);
          continue;
        }

        // Já existe? Pelo código do CMS ou, nos legislativos, pelo número na Casa.
        let [existing] = await tx.select().from(bills).where(eq(bills.cmsId, p.cmsId));
        let house: string | null = plan.kind === "bill" ? plan.house : MANUAL_HOUSE;
        if (!existing && plan.kind === "bill" && !house && resolved?.ok) house = resolved.house;
        if (!existing && plan.kind === "bill" && house) {
          [existing] = await tx
            .select()
            .from(bills)
            .where(and(eq(bills.house, house), eq(bills.type, p.type.toUpperCase()), eq(bills.number, p.number), eq(bills.year, p.year)));
          if (existing && !existing.cmsId) await tx.update(bills).set({ cmsId: p.cmsId }).where(eq(bills.id, existing.id));
        }

        let billId: string;
        if (existing) {
          report.counts.alreadyThere++;
          if (existing.cmsId && existing.cmsId !== p.cmsId) note(p, `duplicado de ${existing.cmsId}`);
          billId = existing.id;
        } else if (plan.kind === "manual") {
          const [{ last }] = await tx
            .select({ last: max(bills.number) })
            .from(bills)
            .where(and(eq(bills.house, MANUAL_HOUSE), eq(bills.type, MANUAL_TYPE), eq(bills.year, year)));
          const title = clip(p.nickname || p.summary, LIMIT.manualTitle);
          if (title.cut) note(p, "texto cortado: título");
          const [row] = await tx
            .insert(bills)
            .values({
              house: MANUAL_HOUSE,
              type: MANUAL_TYPE,
              number: (last ?? 0) + 1,
              year,
              manualKind: plan.manualKind,
              manualSphere: plan.sphere,
              summary: title.text || "Sem título no CMS",
              description: p.summary,
              tracked: plan.tracked,
              cmsId: p.cmsId,
            })
            .returning({ id: bills.id });
          billId = row.id;
          report.counts.manual++;
          if (plan.sphereGuessed) note(p, `esfera presumida: ${plan.sphere}`);
        } else {
          if (!house) {
            report.counts.skipped++;
            note(p, `Casa não identificada: ${resolved && !resolved.ok ? resolved.reason : "não encontrado"}`);
            continue;
          }
          const official = resolved?.ok ? resolved : null;
          const [row] = await tx
            .insert(bills)
            .values({
              house,
              type: p.type.toUpperCase(),
              number: p.number,
              year: p.year,
              officialId: official?.officialId ?? null,
              summary: official?.summary || p.summary,
              author: official?.author ?? "",
              tracked: plan.tracked,
              nickname: p.nickname,
              cmsId: p.cmsId,
            })
            .returning({ id: bills.id });
          billId = row.id;
          report.counts[plan.tracked ? "tracked" : "untracked"]++;
        }

        const [bill] = await tx.select().from(bills).where(eq(bills.id, billId));

        // Nome curto, responsável e posição só preenchem o que está vazio.
        if (!bill.nickname && p.nickname) await tx.update(bills).set({ nickname: p.nickname }).where(eq(bills.id, billId));
        if (p.assessor) {
          const owner = matchAssessor(p.assessor, team);
          if (!owner) note(p, `responsável fora da equipe: ${p.assessor}`);
          else if (!bill.ownerId) {
            await tx.update(bills).set({ ownerId: owner }).where(eq(bills.id, billId));
            report.counts.owners++;
          }
        }
        if (bill.position === "none" && p.position !== "none") {
          await tx.update(bills).set({ position: p.position, positionUpdatedAt: opts.exportDate }).where(eq(bills.id, billId));
        }

        // Nota: só se o projeto ainda não tem nenhuma.
        const args = [
          ...(p.initialArgument ? [{ title: "Argumentação inicial", body: p.initialArgument }] : []),
          ...p.arguments.map((a) => ({ title: a.title || "Argumento", body: a.body })),
        ];
        const hasContent = p.position !== "none" || p.resume || args.length > 0;
        const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(noteVersions).where(eq(noteVersions.billId, billId));
        if (hasContent && n === 0) {
          const summary = clip(p.resume, LIMIT.summary);
          if (summary.cut) note(p, "texto cortado: resumo");
          const [v] = await tx
            .insert(noteVersions)
            .values({
              billId,
              version: 1,
              status: "approved",
              source: "cms",
              shortName: clip(p.nickname, LIMIT.nickname).text,
              summary: summary.text,
              position: p.position,
              createdAt: opts.exportDate,
              updatedAt: opts.exportDate,
              approvedAt: opts.exportDate,
            })
            .returning({ id: noteVersions.id });
          const rows = args.map((a, ord) => {
            const title = clip(a.title, LIMIT.title);
            const body = clip(a.body, LIMIT.body);
            if (title.cut || body.cut) note(p, `texto cortado: argumento "${title.text}"`);
            return { versionId: v.id, ord, icon: DEFAULT_NOTE_ICON, title: title.text, body: body.text };
          });
          if (rows.length) await tx.insert(noteArguments).values(rows);
          report.counts.notes++;
          report.counts.arguments += rows.length;
        }
      }
      if (!opts.write) throw new DryRun();
    });
  } catch (e) {
    if (!(e instanceof DryRun)) throw e;
  }
  // Depois de uma carga grande, as estatísticas antigas levam o banco a planos ruins (a busca nas
  // notas chegou a 17 s). Atualiza já, sem esperar a manutenção automática do Postgres.
  if (opts.write) await db.execute(sql`analyze`);
  return report;
}

function clip(text: string, limit: number): { text: string; cut: boolean } {
  const t = text.trim();
  return t.length <= limit ? { text: t, cut: false } : { text: t.slice(0, limit - CUT.length).trimEnd() + CUT, cut: true };
}
