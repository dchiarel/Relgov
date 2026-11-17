import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth/guard";
import { logout } from "@/app/auth/actions";
import { ChangePasswordForm } from "./form";

// Fora do grupo (app): quem está com a troca obrigatória precisa chegar aqui sem ser redirecionado.
export default async function ChangePasswordPage() {
  const user = await currentUser();
  if (!user) redirect("/login");
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 p-6">
      <div>
        <h1 className="text-2xl font-bold text-brand">Trocar senha</h1>
        <p className="mt-1 text-sm text-slate-600">
          {user.mustChangePassword
            ? `Olá, ${user.name}. Antes de continuar, troque a senha provisória por uma só sua.`
            : "Ao trocar, as outras sessões abertas com a sua conta são encerradas."}
        </p>
      </div>
      <ChangePasswordForm email={user.email} />
      <div className="flex justify-between text-sm">
        {!user.mustChangePassword && (
          <Link href="/" className="flex min-h-11 items-center text-brand underline">
            Voltar
          </Link>
        )}
        <form action={logout}>
          <button type="submit" className="min-h-11 text-slate-600 underline">
            Sair
          </button>
        </form>
      </div>
    </main>
  );
}
