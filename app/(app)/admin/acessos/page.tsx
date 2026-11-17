import { getDb } from "@/lib/db";
import { requireAdmin } from "@/lib/auth/guard";
import { ROLE_LABEL, listAccess, type AccessRow } from "@/lib/data/access";
import { CreateAccessForm, PersonActions } from "./forms";

function status(a: AccessRow): string {
  if (!a.hasPassword) return "sem senha: redefina para liberar a entrada";
  if (a.mustChangePassword) return "senha provisória";
  return "ativo";
}

export default async function AccessPage() {
  const admin = await requireAdmin();
  const list = await listAccess(getDb(), admin);
  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-xl font-bold">Acessos</h1>
      <p className="text-sm text-slate-600">
        Só entra quem estiver nesta lista. Remover alguém encerra o acesso na hora, inclusive no celular.
      </p>
      <CreateAccessForm />
      <ul className="flex flex-col gap-2">
        {list.map((a) => (
          <li key={a.email} className="rounded-lg bg-white px-4 py-3 shadow-sm">
            <span className="block truncate text-sm font-medium">{a.name ?? a.email}</span>
            <span className="block truncate text-xs text-slate-500">{a.email}</span>
            <span className="block text-xs text-slate-500">
              {ROLE_LABEL[a.role]} · {status(a)}
            </span>
            {a.email !== admin.email && <PersonActions email={a.email} role={a.role} />}
          </li>
        ))}
      </ul>
    </section>
  );
}
