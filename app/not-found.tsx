import { IconArrowLeft } from "@tabler/icons-react";
import { AuthFrame } from "@/components/auth-frame";
import { ButtonLink } from "@/components/ui/button";

export const metadata = { title: "Página não encontrada" };

/** Endereço que não existe, ou projeto, pessoa ou registro que foi apagado. */
export default function NotFound() {
  return (
    <AuthFrame title="Página não encontrada" intro="O endereço pode estar errado, ou o item foi removido.">
      <ButtonLink href="/" variant="secondary" icon={<IconArrowLeft stroke={2} />}>
        Voltar ao início
      </ButtonLink>
    </AuthFrame>
  );
}
