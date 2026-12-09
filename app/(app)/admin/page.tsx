import Link from "next/link";
import { IconChevronRight, IconFileImport, IconSpeakerphone, IconUsers } from "@tabler/icons-react";
import { requireAdmin } from "@/lib/auth/guard";
import { PageHeader, Panel, RowList } from "@/components/ui/layout";

export const metadata = { title: "Administração" };

const ITEMS = [
  { href: "/admin/acessos", icon: IconUsers, title: "Acessos", body: "Quem pode entrar, perfis e senhas provisórias." },
  { href: "/admin/importar", icon: IconFileImport, title: "Importar projetos", body: "Carga inicial da lista de projetos acompanhados por planilha." },
  { href: "/admin/mobilizacao", icon: IconSpeakerphone, title: "Mobilização", body: "Canais de envio, número público do WhatsApp e textos de consentimento." },
];

export default async function AdminPage() {
  await requireAdmin();
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Administração" />
      <Panel flush>
        <RowList>
          {ITEMS.map(({ href, icon: Ico, title, body }) => (
            <li key={href}>
              <Link href={href} className="group flex items-center gap-4 px-4 py-4 transition-colors hover:bg-sunken/70 sm:px-5">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-control bg-brand-soft text-brand">
                  <Ico className="size-5" stroke={1.75} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-semibold text-ink group-hover:text-brand">{title}</span>
                  <span className="block text-[13px] text-ink-soft">{body}</span>
                </span>
                <IconChevronRight className="size-[18px] shrink-0 text-line-strong group-hover:text-brand" stroke={1.75} />
              </Link>
            </li>
          ))}
        </RowList>
      </Panel>
    </div>
  );
}
