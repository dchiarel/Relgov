"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/mobilizacao", label: "Painel" },
  { href: "/mobilizacao/disparos", label: "Disparos" },
  { href: "/mobilizacao/empresas", label: "Empresas" },
  { href: "/mobilizacao/modelos", label: "Modelos" },
];

function isActive(pathname: string, href: string) {
  if (href === "/mobilizacao") return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Abas da mobilização: uma linha, com filete sob a aba ativa. */
export function MobilizationTabs() {
  const pathname = usePathname();
  return (
    <nav aria-label="Mobilização" className="-mx-4 overflow-x-auto border-b border-line px-4 [scrollbar-width:none] sm:mx-0 sm:px-0">
      <ul className="flex gap-1">
        {TABS.map((t) => {
          const active = isActive(pathname, t.href);
          return (
            <li key={t.href} className="shrink-0">
              <Link
                href={t.href}
                aria-current={active ? "page" : undefined}
                className={`-mb-px flex h-11 items-center border-b-2 px-3 text-[15px] transition-colors duration-150 ${
                  active ? "border-brand font-semibold text-brand" : "border-transparent font-medium text-ink-soft hover:text-ink"
                }`}
              >
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
