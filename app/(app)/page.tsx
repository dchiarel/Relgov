import { requireUser } from "@/lib/auth/guard";

export default async function HomePage() {
  const user = await requireUser();
  return (
    <section className="flex flex-col gap-2">
      <h1 className="text-xl font-bold">Olá, {user.name}</h1>
      <p className="text-sm text-slate-600">Suas pendências e os projetos em pauta vão aparecer aqui.</p>
    </section>
  );
}
