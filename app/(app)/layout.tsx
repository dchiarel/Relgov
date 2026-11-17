import Link from "next/link";
import { requireUser } from "@/lib/auth/guard";
import { BottomNav } from "@/components/bottom-nav";
import { logout } from "@/app/auth/actions";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  return (
    <>
      <header className="flex items-center justify-between bg-brand px-4 py-3 text-white">
        <span className="text-lg font-bold">Acompanha</span>
        <div className="flex items-center gap-1 text-sm">
          <Link href="/trocar-senha" className="flex min-h-11 max-w-40 items-center truncate px-2 opacity-90 underline-offset-2 hover:underline" title="Trocar senha">
            {user.name}
          </Link>
          <form action={logout}>
            <button type="submit" className="min-h-11 px-2 underline">
              Sair
            </button>
          </form>
        </div>
      </header>
      <main className="mx-auto w-full max-w-2xl flex-1 p-4">{children}</main>
      <BottomNav />
    </>
  );
}
