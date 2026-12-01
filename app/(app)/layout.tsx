import Link from "next/link";
import { IconKey, IconLogout, IconPencilPlus, IconUserCircle } from "@tabler/icons-react";
import { requireUser } from "@/lib/auth/guard";
import { logout } from "@/app/auth/actions";
import { Wordmark } from "@/components/brand";
import { BottomNav, SideNav } from "@/components/nav";
import { ButtonLink } from "@/components/ui/button";
import { QuickSearch } from "@/components/quick-search";
import { Bell } from "@/components/bell";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  return (
    <div className="min-h-[100dvh] lg:grid lg:grid-cols-[15.5rem_1fr]">
      {/* Computador: barra lateral fixa */}
      <aside className="sticky top-0 hidden h-[100dvh] flex-col border-r border-line bg-surface lg:flex">
        <div className="flex h-16 items-center px-5">
          <Link href="/" aria-label="Início">
            <Wordmark />
          </Link>
        </div>
        <div className="flex flex-1 flex-col gap-6 overflow-y-auto px-3 pt-2 pb-4">
          <QuickSearch variant="bar" />
          <ButtonLink href="/registros/novo" icon={<IconPencilPlus stroke={2} />} className="mx-1">
            Registrar contato
          </ButtonLink>
          <div className="-mb-4 flex flex-col">
            <Bell variant="bar" />
          </div>
          <SideNav isAdmin={user.role === "admin"} />
        </div>
        <div className="border-t border-line p-3">
          <div className="flex items-center gap-3 px-2 py-2">
            <IconUserCircle className="size-8 shrink-0 text-ink-faint" stroke={1.25} />
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-ink">{user.name}</p>
              <p className="truncate text-xs text-ink-faint">{user.role === "admin" ? "Administrador" : "Equipe"}</p>
            </div>
          </div>
          <div className="mt-1 flex gap-1">
            <Link href="/trocar-senha" className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-control text-[13px] text-ink-soft hover:bg-sunken hover:text-ink">
              <IconKey className="size-4" stroke={1.75} />
              Trocar senha
            </Link>
            <form action={logout} className="flex-1">
              <button type="submit" className="flex h-9 w-full items-center justify-center gap-1.5 rounded-control text-[13px] text-ink-soft hover:bg-sunken hover:text-ink">
                <IconLogout className="size-4" stroke={1.75} />
                Sair
              </button>
            </form>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-col">
        {/* Celular: barra superior */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-surface/95 px-4 backdrop-blur-sm lg:hidden">
          <Link href="/" aria-label="Início">
            <Wordmark compact />
          </Link>
          <div className="flex items-center">
            <QuickSearch variant="icon" />
            <Bell variant="icon" />
            <Link
              href="/trocar-senha"
              className="flex h-11 max-w-28 items-center gap-1.5 rounded-control px-2 text-sm text-ink-soft hover:text-ink"
              title="Trocar senha"
            >
              <IconUserCircle className="size-[22px] shrink-0" stroke={1.5} />
              <span className="truncate">{user.name}</span>
            </Link>
            <form action={logout}>
              <button type="submit" aria-label="Sair" title="Sair" className="flex size-11 items-center justify-center rounded-control text-ink-soft hover:text-ink">
                <IconLogout className="size-[21px]" stroke={1.75} />
              </button>
            </form>
          </div>
        </header>

        <main className="mx-auto w-full max-w-3xl flex-1 px-4 pt-5 pb-28 sm:px-6 lg:px-10 lg:pt-10 lg:pb-16">{children}</main>
      </div>

      <BottomNav />
    </div>
  );
}

