import { LoginForm } from "./form";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ erro?: string }> }) {
  const { erro } = await searchParams;
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 p-6">
      <div>
        <h1 className="text-2xl font-bold text-brand">Acompanha</h1>
        <p className="mt-1 text-sm text-slate-600">Acompanhamento legislativo da Fecomércio-RS</p>
      </div>
      {erro === "link" && (
        <p role="alert" className="rounded-lg bg-amber-100 p-3 text-sm text-amber-900">
          Este link não vale mais. Peça um novo.
        </p>
      )}
      <LoginForm />
    </main>
  );
}
