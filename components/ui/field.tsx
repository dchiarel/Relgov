import type { ReactNode } from "react";

/** Classe comum a campo de texto, seleção e data. Altura 44px: alvo de toque confortável. */
export const inputClass =
  "w-full h-11 rounded-control border border-line-strong bg-surface px-3 text-[15px] text-ink placeholder:text-ink-faint transition-[border-color,box-shadow] duration-150 hover:border-ink-faint focus:border-brand focus:outline-none focus:ring-3 focus:ring-brand/15 aria-[invalid=true]:border-danger disabled:bg-sunken disabled:text-ink-faint";

export const textareaClass = inputClass.replace("h-11", "min-h-32 py-2.5 leading-relaxed");

/**
 * Rótulo acima do campo, dica e erro abaixo. A dica fica fora do <label> para não
 * entrar no nome acessível do campo; o campo aponta para ela com aria-describedby.
 */
export function Field({
  label,
  hint,
  hintId,
  error,
  optional,
  children,
}: {
  label: ReactNode;
  hint?: ReactNode;
  hintId?: string;
  error?: string;
  optional?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-ink">
          {label}
          {optional && <span className="font-normal text-ink-faint"> (opcional)</span>}
        </span>
        {children}
      </label>
      {hint && (
        <p id={hintId} className="text-[13px] leading-snug text-ink-faint">
          {hint}
        </p>
      )}
      {error && (
        <p role="alert" className="text-[13px] font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
