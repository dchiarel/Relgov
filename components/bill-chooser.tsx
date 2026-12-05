"use client";

import { useState } from "react";
import { IconX } from "@tabler/icons-react";
import { SearchPicker, searchBills, type PickerItem } from "@/components/search-picker";

/**
 * Escolhe um projeto (um só). Mostra o escolhido com um botão de trocar; sem escolha, busca no
 * servidor enquanto a pessoa digita. Com `name`, o id vai num campo oculto do formulário.
 */
export function BillChooser({
  name,
  label = "Projeto",
  initial = null,
  suggestions = [],
  error,
  onChange,
}: {
  name?: string;
  label?: string;
  initial?: PickerItem | null;
  suggestions?: PickerItem[];
  error?: string;
  onChange?: (bill: PickerItem | null) => void;
}) {
  const [bill, setBill] = useState<PickerItem | null>(initial);
  const choose = (b: PickerItem | null) => {
    setBill(b);
    onChange?.(b);
  };
  return (
    <>
      {name && <input type="hidden" name={name} value={bill?.id ?? ""} />}
      {bill ? (
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-ink">{label}</span>
          <div className="flex items-center justify-between gap-2 rounded-control border border-brand-tint bg-brand-soft px-3 py-2">
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-brand-deep">{bill.label}</span>
              {bill.sub && <span className="line-clamp-1 text-[13px] text-ink-soft">{bill.sub}</span>}
            </span>
            <button type="button" aria-label="Trocar projeto" onClick={() => choose(null)} className="flex size-9 shrink-0 items-center justify-center rounded-control text-ink-soft hover:bg-surface">
              <IconX className="size-[18px]" stroke={1.75} />
            </button>
          </div>
          {error && (
            <p role="alert" className="text-[13px] font-medium text-danger">
              {error}
            </p>
          )}
        </div>
      ) : (
        <SearchPicker
          label={label}
          placeholder="Número ou palavra da ementa"
          items={suggestions}
          suggestedIds={suggestions.map((s) => s.id)}
          selectedIds={[]}
          onAdd={(_id, item) => choose(item)}
          error={error}
          search={searchBills}
        />
      )}
    </>
  );
}
