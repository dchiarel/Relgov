import { AuthFrame } from "@/components/auth-frame";
import { LoginForm } from "./form";

export const metadata = { title: "Entrar" };

export default function LoginPage() {
  return (
    <AuthFrame title="Entrar" intro="Relações governamentais da Fecomércio-RS.">
      <LoginForm />
    </AuthFrame>
  );
}
