import { IconArrowLeft, IconMapPinQuestion } from "@tabler/icons-react";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/feedback";
import { PageHeader, Panel } from "@/components/ui/layout";

export const metadata = { title: "Não encontrado" };

/** Dentro do aplicativo: mantém o menu e diz o que fazer. */
export default function AppNotFound() {
  return (
    <>
      <PageHeader title="Não encontrado" />
      <Panel>
        <EmptyState icon={<IconMapPinQuestion stroke={1.75} />} title="Esta página não existe ou o item foi removido.">
          Confira o endereço ou procure pela busca no alto da tela.
        </EmptyState>
        <div className="px-4 pb-5 sm:px-5">
          <ButtonLink href="/" variant="secondary" icon={<IconArrowLeft stroke={2} />}>
            Voltar ao início
          </ButtonLink>
        </div>
      </Panel>
    </>
  );
}
