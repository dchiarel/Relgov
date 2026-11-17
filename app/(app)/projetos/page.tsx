import Link from "next/link";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/auth/guard";
import { listBills } from "@/lib/data/bills";
import { billLabel, houseLabel } from "@/lib/labels";

export default async function BillsPage({ searchParams }: { searchParams: Promise<{ q?: string; meus?: string }> }) {
  const user = await requireUser();
  const { q = "", meus } = await searchParams;
  const mine = meus === "1";
  const bills = await listBills(getDb(), user, { q, mine });

  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold">Projetos acompanhados</h1>
        <Link href="/projetos/novo" className="flex h-11 items-center rounded-lg bg-brand px-4 text-sm font-semibold text-white">
          Acompanhar
        </Link>
      </div>

      <form className="flex flex-col gap-2" action="/projetos">
        <input
          name="q"
          defaultValue={q}
          placeholder="Buscar por número ou ementa"
          aria-label="Buscar projeto"
          className="h-12 rounded-lg border border-slate-300 bg-white px-3 text-base"
        />
        <div className="flex items-center justify-between">
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input type="checkbox" name="meus" value="1" defaultChecked={mine} className="size-5" />
            Só os meus
          </label>
          <button type="submit" className="h-11 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium">
            Buscar
          </button>
        </div>
      </form>

      {bills.length === 0 ? (
        <p className="rounded-lg bg-white p-4 text-sm text-slate-600">
          {q || mine ? "Nenhum projeto encontrado com esse filtro." : "Nenhum projeto acompanhado ainda."}
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {bills.map((b) => (
            <li key={b.id}>
              <Link href={`/projetos/${b.id}`} className="block rounded-lg bg-white p-4 shadow-sm">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-semibold">{billLabel(b)}</span>
                  <span className="text-xs text-slate-500">{houseLabel(b.house)}</span>
                </div>
                <p className="mt-1 line-clamp-2 text-sm text-slate-700">
                  {b.summary || "Ementa pendente: fonte indisponível"}
                </p>
                <p className="mt-1 text-xs text-slate-500">Responsável: {b.ownerName ?? "sem responsável"}</p>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <div className="flex gap-4 text-sm">
        <Link href="/exportar" className="flex min-h-11 items-center text-brand underline">
          Exportar dados
        </Link>
        {user.role === "admin" && (
          <Link href="/admin" className="flex min-h-11 items-center text-brand underline">
            Administração
          </Link>
        )}
      </div>
    </section>
  );
}
