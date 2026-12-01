import { inputClass } from "@/components/ui/field";
import { MONTHS } from "@/lib/stakeholders/birthdays";

/** Dia, mês e ano (opcional) da data de nascimento. Campos birthDay, birthMonth e birthYear. */
export function BirthFields({ value, error, legend = true }: { value?: { birthDay?: string; birthMonth?: string; birthYear?: string }; error?: string; legend?: boolean }) {
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className={legend ? "mb-1.5 text-sm font-medium text-ink" : "sr-only"}>
        Data de nascimento<span className="font-normal text-ink-faint"> (opcional; o ano também é opcional)</span>
      </legend>
      <div className="grid grid-cols-[5rem_1fr_6rem] gap-2">
        <label className="flex flex-col gap-1 text-[13px] text-ink-soft">
          Dia
          <select name="birthDay" defaultValue={value?.birthDay ?? ""} aria-invalid={!!error} className={inputClass}>
            <option value="">—</option>
            {Array.from({ length: 31 }, (_, i) => (
              <option key={i + 1} value={i + 1}>
                {i + 1}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[13px] text-ink-soft">
          Mês
          <select name="birthMonth" defaultValue={value?.birthMonth ?? ""} aria-invalid={!!error} className={inputClass}>
            <option value="">—</option>
            {MONTHS.map((m, i) => (
              <option key={m} value={i + 1}>
                {m}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[13px] text-ink-soft">
          Ano
          <input
            name="birthYear"
            inputMode="numeric"
            pattern="[0-9]{4}"
            maxLength={4}
            placeholder="AAAA"
            defaultValue={value?.birthYear}
            aria-invalid={!!error}
            className={inputClass}
          />
        </label>
      </div>
      {error && (
        <p role="alert" className="text-[13px] font-medium text-danger">
          {error}
        </p>
      )}
    </fieldset>
  );
}
