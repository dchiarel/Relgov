import { requireUser } from "@/lib/auth/guard";
import { PageHeader } from "@/components/ui/layout";

export const metadata = { title: "Mobilização" };

// Provisória: o painel da mobilização vem na próxima etapa.
export default async function MobilizacaoPage() {
  await requireUser();
  return (
    <PageHeader title="Mobilização">
      <p>Em construção.</p>
    </PageHeader>
  );
}
