"use client";

import { useEffect } from "react";
import { IconAlertTriangle, IconRefresh } from "@tabler/icons-react";
import { Button, ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/feedback";
import { PageHeader, Panel } from "@/components/ui/layout";

/** Falha inesperada numa tela: mantém o menu, oferece tentar de novo e não mostra detalhes técnicos. */
export default function AppError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  const digest = typeof error === "object" && error && "digest" in error ? String((error as { digest?: string }).digest ?? "") : "";
  return (
    <>
      <PageHeader title="Algo deu errado" />
      <Panel>
        <EmptyState icon={<IconAlertTriangle stroke={1.75} />} title="Não foi possível abrir esta tela agora.">
          Tente de novo. Se continuar, avise quem administra o sistema{digest ? ` e informe o código ${digest}` : ""}.
        </EmptyState>
        <div className="flex flex-wrap gap-2 px-4 pb-5 sm:px-5">
          <Button onClick={() => retry()} icon={<IconRefresh stroke={2} />}>
            Tentar de novo
          </Button>
          <ButtonLink href="/" variant="secondary">
            Ir para o início
          </ButtonLink>
        </div>
      </Panel>
    </>
  );
}
