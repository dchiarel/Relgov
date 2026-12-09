import type { NoteFigureRef } from "@/lib/data/notes";

/** Figura de um argumento, numerada na ordem da nota. Na impressão, limitada a ~10 cm de altura e sem quebrar entre páginas. */
export function NoteFigure({ figure, number, print = false }: { figure: NoteFigureRef; number: number; print?: boolean }) {
  return (
    <figure className={`keep flex flex-col gap-1.5 ${print ? "my-2" : "my-2.5"}`} style={{ breakInside: "avoid" }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- imagem servida pela rota autenticada, sem otimização */}
      <img
        src={`/notas/figuras/${figure.id}`}
        alt={figure.caption}
        loading={print ? "eager" : "lazy"}
        className={`h-auto max-w-full rounded-control border border-line bg-surface object-contain ${print ? "max-h-[10cm]" : "max-h-96"}`}
      />
      <figcaption className={`${print ? "text-[12px]" : "text-[13px]"} text-ink-soft`}>
        <span className="font-semibold text-ink">Figura {number}</span> — {figure.caption}
      </figcaption>
    </figure>
  );
}
