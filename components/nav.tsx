"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  IconBriefcase,
  IconCalendarEvent,
  IconChecklist,
  IconDownload,
  IconFileText,
  IconHome,
  IconPencilPlus,
  IconScale,
  IconSettings,
  IconSpeakerphone,
  IconTargetArrow,
  IconTemperature,
  type Icon,
} from "@tabler/icons-react";

type Item = { href: string; label: string; icon: Icon };

// "Registrar" no meio da barra do celular, ao alcance do polegar.
const MAIN: Item[] = [
  { href: "/", label: "Início", icon: IconHome },
  { href: "/pauta", label: "Em pauta", icon: IconCalendarEvent },
  { href: "/registros/novo", label: "Registrar", icon: IconPencilPlus },
  { href: "/tarefas", label: "Tarefas", icon: IconChecklist },
  { href: "/projetos", label: "Projetos", icon: IconFileText },
];

const EXTRA: Item[] = [
  { href: "/relacionamento", label: "Relacionamento", icon: IconTemperature },
  { href: "/stakeholders", label: "Stakeholders", icon: IconBriefcase },
  { href: "/aderencia", label: "Aderência", icon: IconScale },
  { href: "/pedidos", label: "Pedidos", icon: IconTargetArrow },
  { href: "/mobilizacao", label: "Mobilização", icon: IconSpeakerphone },
  { href: "/exportar", label: "Exportar dados", icon: IconDownload },
];
const ADMIN: Item = { href: "/admin", label: "Administração", icon: IconSettings };

function isActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  if (href === "/registros/novo") return pathname.startsWith("/registros");
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Barra inferior do celular. "Registrar" é a ação principal e aparece em destaque. */
export function BottomNav() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Principal"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-sm lg:hidden"
    >
      <ul className="mx-auto grid h-16 max-w-xl grid-cols-5">
        {MAIN.map(({ href, label, icon: Ico }) => {
          const active = isActive(pathname, href);
          const primary = href === "/registros/novo";
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`flex h-full flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors duration-150 ${
                  active ? "text-brand" : "text-ink-faint hover:text-ink-soft"
                }`}
              >
                <span
                  className={`flex h-7 w-12 items-center justify-center rounded-full transition-colors duration-150 ${
                    primary ? "bg-brand text-white" : active ? "bg-brand-soft" : ""
                  }`}
                >
                  <Ico className="size-[21px]" stroke={primary ? 2 : 1.75} />
                </span>
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Navegação lateral do computador. */
export function SideNav({ isAdmin, children }: { isAdmin: boolean; children?: React.ReactNode }) {
  const pathname = usePathname();
  const link = ({ href, label, icon: Ico }: Item) => {
    const active = isActive(pathname, href);
    return (
      <li key={href}>
        <Link
          href={href}
          aria-current={active ? "page" : undefined}
          className={`flex h-10 items-center gap-3 rounded-control px-3 text-[14px] transition-colors duration-150 ${
            active ? "bg-brand-soft font-semibold text-brand" : "font-medium text-ink-soft hover:bg-sunken hover:text-ink"
          }`}
        >
          <Ico className="size-[19px] shrink-0" stroke={1.75} />
          {label}
        </Link>
      </li>
    );
  };
  return (
    <nav aria-label="Principal" className="flex flex-col gap-6">
      {/* "Registrar" já é o botão principal acima do menu. */}
      <ul className="flex flex-col gap-0.5">
        {MAIN.filter((i) => i.href !== "/registros/novo").map(link)}
        {children && <li>{children}</li>}
      </ul>
      <div>
        <p className="px-3 pb-1.5 text-xs font-medium text-ink-faint">Dados</p>
        <ul className="flex flex-col gap-0.5">{[...EXTRA, ...(isAdmin ? [ADMIN] : [])].map(link)}</ul>
      </div>
    </nav>
  );
}
