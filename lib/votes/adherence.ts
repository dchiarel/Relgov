import type { Orientation, Vote } from "./position";

/**
 * Aderência à orientação da Fecomércio-RS. Entram só votos Sim ou Não em votações nominais
 * com orientação Sim ou Não. Abstenção, ausência, orientação Liberado e votação simbólica ficam fora.
 */
export function adherence(rows: { orientation: Orientation; vote: Vote; symbolic: boolean }[]): { aligned: number; counted: number } {
  let aligned = 0;
  let counted = 0;
  for (const r of rows) {
    if (r.symbolic || r.orientation === "liberado") continue;
    if (r.vote !== "sim" && r.vote !== "nao") continue;
    counted++;
    if (r.vote === r.orientation) aligned++;
  }
  return { aligned, counted };
}
