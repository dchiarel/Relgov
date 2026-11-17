import Link from "next/link";
import { redirect } from "next/navigation";
import { IconChevronLeft, IconLogout } from "@tabler/icons-react";
import { currentUser } from "@/lib/auth/guard";
import { logout } from "@/app/auth/actions";
import { AuthFrame } from "@/components/auth-frame";
import { ChangePasswordForm } from "./form";

export const metadata = { title: "Trocar senha" };

// Fora do grupo (app): quem está com a troca obrigatória precisa chegar aqui sem ser redirecionado.
export default async function ChangePasswordPage() {
  const user = await currentUser();
  if (!user) redirect("/login");
  return (
    <AuthFrame
      title="Trocar senha"
      intro={
        user.mustChangePassword
          ? `Olá, ${user.name}. Antes de continuar, troque a senha provisória por uma só sua.`
          : "Ao trocar, as outras sessões abertas com a sua conta são encerradas."
      }
      footer={
        <div className="flex items-center justify-between">
          {!user.mustChangePassword ? (
            <Link href="/" className="flex min-h-11 items-center gap-0.5 text-ink-soft hover:text-brand">
              <IconChevronLeft className="size-[18px]" stroke={1.75} />
              Voltar
            </Link>
          ) : (
            <span />
          )}
          <form action={logout}>
            <button type="submit" className="flex min-h-11 items-center gap-1.5 text-ink-soft hover:text-ink">
              <IconLogout className="size-[18px]" stroke={1.75} />
              Sair
            </button>
          </form>
        </div>
      }
    >
      <ChangePasswordForm email={user.email} />
    </AuthFrame>
  );
}
