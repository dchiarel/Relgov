import { IconPresentation } from "@tabler/icons-react";

/** Só na base de demonstração (DEMO_MODE=1): os registros ali são fictícios. */
export const isDemo = () => process.env.DEMO_MODE === "1";

export function DemoBanner() {
  if (!isDemo()) return null;
  return (
    <div role="note" className="no-print flex items-center justify-center gap-2 bg-gold px-4 py-1.5 text-center text-[13px] font-medium text-ink">
      <IconPresentation className="size-4 shrink-0" stroke={1.75} aria-hidden />
      <span>Base de demonstração: projetos e parlamentares reais, registros fictícios de exemplo.</span>
    </div>
  );
}
