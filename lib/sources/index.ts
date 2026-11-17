import { formatBillRef } from "@/lib/billref";
import { alrsSource } from "./alrs";
import { camaraSource } from "./camara";
import { senadoSource } from "./senado";
import type { House, Source } from "./types";

export * from "./types";

/** Fonte simulada para o teste de ponta a ponta: responde sem rede. Nunca vale em produção. */
function fixtureSource(house: House): Source {
  return {
    fetchBill: async (ref) => ({
      ok: true,
      data: {
        house,
        ...ref,
        officialId: `fixture-${house}-${ref.type}-${ref.number}-${ref.year}`,
        summary: `Ementa de teste do ${formatBillRef(ref)}.`,
        author: "Autor de teste",
      },
    }),
    fetchLegislators: async () => ({ ok: true, data: [] }),
    fetchAgenda: async () => ({ ok: true, data: [] }),
  };
}

export function sourceFor(house: House, fetchImpl: typeof fetch = fetch): Source {
  if (process.env.SOURCES_FIXTURE === "1" && process.env.NODE_ENV !== "production") return fixtureSource(house);
  switch (house) {
    case "alrs":
      return alrsSource(fetchImpl);
    case "camara":
      return camaraSource(fetchImpl);
    case "senado":
      return senadoSource(fetchImpl);
  }
}
