/**
 * Marca do aplicativo: quadrado azul com um filete dourado. Forma geométrica simples, sem
 * imitar o logotipo oficial da Fecomércio-RS.
 */
export function BrandMark({ size = 32 }: { size?: number }) {
  return (
    <span
      aria-hidden
      style={{ width: size, height: size }}
      className="relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-[7px] bg-brand text-white"
    >
      <span className="font-semibold" style={{ fontSize: size * 0.5, lineHeight: 1 }}>
        A
      </span>
      <span className="absolute inset-x-0 bottom-0 h-[3px] bg-gold" />
    </span>
  );
}

export function Wordmark({ compact }: { compact?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <BrandMark size={compact ? 28 : 32} />
      <span className="flex flex-col leading-none">
        <span className="text-[15px] font-semibold tracking-[-0.01em] text-ink">Acompanha</span>
        {!compact && <span className="mt-1 text-[11px] font-medium text-ink-faint">Fecomércio-RS</span>}
      </span>
    </span>
  );
}
