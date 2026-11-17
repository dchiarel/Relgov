import Link from "next/link";
import { requireAdmin } from "@/lib/auth/guard";

export default async function AdminPage() {
  await requireAdmin();
  const item = "flex min-h-12 items-center rounded-lg bg-white px-4 shadow-sm";
  return (
    <section className="flex flex-col gap-3">
      <h1 className="text-xl font-bold">Administração</h1>
      <Link href="/admin/acessos" className={item}>
        Acessos: quem pode entrar
      </Link>
      <Link href="/admin/importar" className={item}>
        Importar projetos por planilha
      </Link>
    </section>
  );
}
