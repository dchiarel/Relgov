import { LoginForm } from "./form";

export default function LoginPage() {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 p-6">
      <div>
        <h1 className="text-2xl font-bold text-brand">Acompanha</h1>
        <p className="mt-1 text-sm text-slate-600">Acompanhamento legislativo da Fecomércio-RS</p>
      </div>
      <LoginForm />
    </main>
  );
}
