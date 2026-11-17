import { confirmLogin } from "./actions";

// O link do e-mail só mostra este botão. O acesso é consumido no clique,
// para que a pré-visualização de links do servidor de e-mail não gaste o link.
export default async function ConfirmPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 p-6">
      <h1 className="text-2xl font-bold text-brand">Acompanha</h1>
      <form action={confirmLogin} className="flex flex-col gap-4">
        <input type="hidden" name="token" value={token ?? ""} />
        <button type="submit" className="h-12 rounded-lg bg-brand text-base font-semibold text-white">
          Entrar
        </button>
      </form>
    </main>
  );
}
