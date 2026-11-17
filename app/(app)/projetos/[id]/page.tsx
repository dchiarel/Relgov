import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth/guard";
import { getBill, listTeam } from "@/lib/data/bills";
import { billLabel, houseLabel } from "@/lib/labels";
import { setOwnerAction, untrackAction } from "../actions";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function BillPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const db = getDb();
  const bill = await getBill(db, user, id);
  if (!bill) notFound();
  const team = await listTeam(db, user);

  return (
    <section className="flex flex-col gap-4">
      <div>
        <p className="text-xs text-slate-500">{houseLabel(bill.house)}</p>
        <h1 className="text-xl font-bold">{billLabel(bill)}</h1>
        <p className="mt-2 text-sm text-slate-700">{bill.summary || "Ementa pendente: fonte indisponível"}</p>
        {bill.author && <p className="mt-1 text-xs text-slate-500">Autoria: {bill.author}</p>}
        {!bill.tracked && <p className="mt-2 rounded bg-slate-200 p-2 text-xs">Este projeto não está mais sendo acompanhado.</p>}
      </div>

      <form action={setOwnerAction} className="flex items-end gap-2 rounded-lg bg-white p-4 shadow-sm">
        <input type="hidden" name="billId" value={bill.id} />
        <label className="flex flex-1 flex-col gap-1 text-sm font-medium">
          Responsável
          <select name="ownerId" defaultValue={bill.ownerId ?? ""} className="h-12 rounded-lg border border-slate-300 bg-white px-3 text-base">
            <option value="">Sem responsável</option>
            {team.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className="h-12 rounded-lg border border-slate-300 px-4 text-sm font-medium">
          Salvar
        </button>
      </form>

      <Link
        href={`/registros/novo?projeto=${bill.id}`}
        className="flex h-12 items-center justify-center rounded-lg bg-brand text-base font-semibold text-white"
      >
        Registrar contato
      </Link>

      <div id="historico" className="flex flex-col gap-2">
        <h2 className="text-base font-semibold">Histórico de contatos</h2>
        <p className="rounded-lg bg-white p-4 text-sm text-slate-600">Nenhum contato registrado sobre este projeto.</p>
      </div>

      {bill.tracked && (
        <form action={untrackAction}>
          <input type="hidden" name="billId" value={bill.id} />
          <button type="submit" className="min-h-11 text-sm text-slate-600 underline">
            Deixar de acompanhar
          </button>
        </form>
      )}
    </section>
  );
}
