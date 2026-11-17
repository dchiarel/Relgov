import { getDb } from "@/lib/db";
import { requireAdmin } from "@/lib/auth/guard";
import { ROLE_LABEL, listAccess, type AccessRow } from "@/lib/data/access";
import { Badge } from "@/components/ui/feedback";
import { PageHeader, Panel, RowList } from "@/components/ui/layout";
import { CreateAccessForm, PersonActions } from "./forms";
import { setApproverAction } from "./actions";

export const metadata = { title: "Acessos" };

function status(a: AccessRow) {
  if (!a.hasPassword) return <Badge tone="warn">Sem senha</Badge>;
  if (a.mustChangePassword) return <Badge tone="gold">Senha provisória</Badge>;
  return <Badge tone="ok">Ativo</Badge>;
}

export default async function AccessPage() {
  const admin = await requireAdmin();
  const list = await listAccess(getDb(), admin);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Acessos" back={{ href: "/admin", label: "Administração" }}>
        Só entra quem estiver nesta lista. Remover alguém encerra o acesso na hora, inclusive no celular.
      </PageHeader>

      <Panel title="Cadastrar pessoa">
        <CreateAccessForm />
      </Panel>

      <Panel title="Pessoas com acesso" description={`${list.length} ${list.length === 1 ? "pessoa" : "pessoas"}`} flush>
        <RowList>
          {list.map((a) => (
            <li key={a.email} className="px-4 py-3.5 sm:px-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-[15px] font-semibold text-ink">
                    {a.name ?? a.email}
                    {a.email === admin.email && <span className="font-normal text-ink-faint"> (você)</span>}
                  </p>
                  <p className="truncate text-[13px] text-ink-faint">{a.email}</p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <Badge tone={a.role === "admin" ? "brand" : "neutral"}>{ROLE_LABEL[a.role]}</Badge>
                  {a.canApprove && <Badge tone="gold">Aprova notas</Badge>}
                  {status(a)}
                </div>
              </div>
              <form action={setApproverAction} className="mt-1">
                <input type="hidden" name="email" value={a.email} />
                <input type="hidden" name="canApprove" value={a.canApprove ? "0" : "1"} />
                <button type="submit" className="flex min-h-11 items-center text-sm text-ink-soft underline-offset-2 hover:text-brand hover:underline">
                  {a.canApprove ? "Tirar a permissão de aprovar notas" : "Permitir aprovar notas técnicas"}
                </button>
              </form>
              {!a.hasPassword && <p className="mt-1 text-[13px] text-warn">Redefina a senha para liberar a entrada.</p>}
              {a.email !== admin.email && <PersonActions email={a.email} role={a.role} />}
            </li>
          ))}
        </RowList>
      </Panel>
    </div>
  );
}
