import { requireUser } from "@/lib/auth/guard";
import { BottomNav } from "@/components/bottom-nav";
import { logout } from "@/app/auth/confirm/actions";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  return (
    <>
      <header className="flex items-center justify-between bg-brand px-4 py-3 text-white">
        <span className="text-lg font-bold">Acompanha</span>
        <form action={logout} className="flex items-center gap-3 text-sm">
          <span className="max-w-40 truncate opacity-90">{user.name}</span>
          <button type="submit" className="min-h-11 px-2 underline">
            Sair
          </button>
        </form>
      </header>
      <main className="mx-auto w-full max-w-2xl flex-1 p-4">{children}</main>
      <BottomNav />
    </>
  );
}
