import Link from "next/link";
import { IconScale } from "@tabler/icons-react";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth/guard";
import { adherenceBoard, boardParties } from "@/lib/data/votes";
import { houseLabel } from "@/lib/labels";
import { HOUSES, HOUSE_LABEL, type House } from "@/lib/sources/types";
import { AdherenceMeter } from "@/components/adherence-panel";
import { Button } from "@/components/ui/button";
import { inputClass } from "@/components/ui/field";
import { EmptyState } from "@/components/ui/feedback";
import { PageHeader, Panel, RowList } from "@/components/ui/layout";
import { LegislatorAvatar } from "@/components/legislator-avatar";

export const metadata = { title: "Aderência" };

export default async function AdherencePage({ searchParams }: { searchParams: Promise<{ casa?: string; partido?: string }> }) {
  const user = await requireUser();
  const { casa = "", partido = "" } = await searchParams;
  const house = HOUSES.includes(casa as House) ? (casa as House) : undefined;
  const db = getDb();
  const [rows, parties] = await Promise.all([adherenceBoard(db, user, { house, party: partido || undefined }), boardParties(db, user)]);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Aderência">
        Quanto cada parlamentar votou com a orientação da Fecomércio-RS. Contam só os votos Sim e Não registrados nas votações com orientação Sim ou Não.
      </PageHeader>

      <form action="/aderencia" className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <label className="flex flex-1 flex-col gap-1.5 text-sm font-medium text-ink">
          Casa
          <select name="casa" defaultValue={house ?? ""} className={inputClass}>
            <option value="">Todas</option>
            {HOUSES.map((h) => (
              <option key={h} value={h}>
                {HOUSE_LABEL[h]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-1 flex-col gap-1.5 text-sm font-medium text-ink">
          Partido
          <select name="partido" defaultValue={partido} className={inputClass}>
            <option value="">Todos</option>
            {parties.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </label>
        <Button type="submit" variant="secondary">
          Filtrar
        </Button>
      </form>

      <Panel flush>
        {rows.length === 0 ? (
          <EmptyState icon={<IconScale stroke={1.75} />} title={house || partido ? "Ninguém com votos neste filtro" : "Ainda não há votos registrados"}>
            A aderência aparece quando as votações dos projetos acompanhados forem registradas, com orientação Sim ou Não.
          </EmptyState>
        ) : (
          <RowList>
            {rows.map((r) => (
              <li key={r.legislatorId}>
                <Link href={`/parlamentares/${r.legislatorId}`} className="group flex items-center gap-3 px-4 py-3 transition-colors hover:bg-sunken/70 sm:gap-4 sm:px-5">
                  <LegislatorAvatar id={r.legislatorId} name={r.name} size={40} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-semibold text-ink group-hover:text-brand">{r.name}</span>
                    <span className="block text-[13px] text-ink-faint">
                      {[r.house === "alrs" ? r.party : [r.party, r.state].filter(Boolean).join("-"), houseLabel(r.house)].filter(Boolean).join(", ")}
                    </span>
                  </span>
                  <span className="hidden text-right text-[13px] text-ink-soft sm:block">
                    {r.aligned} de {r.counted}
                  </span>
                  <AdherenceMeter aligned={r.aligned} counted={r.counted} />
                </Link>
              </li>
            ))}
          </RowList>
        )}
      </Panel>
    </div>
  );
}
