import { getDb } from "@/lib/db";
import { requireAdmin } from "@/lib/auth/guard";
import { ROLE_LABEL, listAccess } from "@/lib/data/access";
import { GrantForm, RevokeButton } from "./forms";

export default async function AccessPage() {
  const admin = await requireAdmin();
  const list = await listAccess(getDb(), admin);
  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-xl font-bold">Acessos</h1>
      <p className="text-sm text-slate-600">
        Só entra quem estiver nesta lista. Remover alguém encerra o acesso na hora, inclusive no celular.
      </p>
      <GrantForm />
      <ul className="flex flex-col gap-2">
        {list.map((a) => (
          <li key={a.email} className="flex items-center justify-between gap-2 rounded-lg bg-white px-4 py-2 shadow-sm">
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium">{a.email}</span>
              <span className="block text-xs text-slate-500">
                {ROLE_LABEL[a.role]} · {a.name ? `entrou como ${a.name}` : "ainda não entrou"}
              </span>
            </span>
            {a.email !== admin.email && <RevokeButton email={a.email} />}
          </li>
        ))}
      </ul>
    </section>
  );
}
