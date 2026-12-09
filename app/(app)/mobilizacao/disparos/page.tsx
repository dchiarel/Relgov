import { requireUser } from "@/lib/auth/guard";
import { PageHeader } from "@/components/ui/layout";

export const metadata = { title: "Disparos" };

// Provisória: a tela de disparos vem na próxima etapa.
export default async function DisparosPage() {
  await requireUser();
  return (
    <PageHeader title="Disparos">
      <p>Em construção.</p>
    </PageHeader>
  );
}
