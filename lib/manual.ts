import { houseLabel } from "@/lib/labels";

/**
 * Projetos manuais (MAN n/ano): obras de infraestrutura, pleitos junto ao Poder Executivo e
 * projetos pontuais de câmaras de vereadores. Entram à mão, sem fonte oficial nem avisos automáticos.
 */
export const MANUAL_HOUSE = "manual";
export const MANUAL_TYPE = "MAN";

export type ManualKind = "infraestrutura" | "executivo" | "camara_municipal";
export type Sphere = "municipal" | "estadual" | "federal";
export const MANUAL_KINDS: ManualKind[] = ["infraestrutura", "executivo", "camara_municipal"];
export const SPHERES: Sphere[] = ["municipal", "estadual", "federal"];
export const MANUAL_KIND_LABEL: Record<ManualKind, string> = {
  infraestrutura: "Infraestrutura",
  executivo: "Poder Executivo",
  camara_municipal: "Câmara de Vereadores",
};
export const SPHERE_LABEL: Record<Sphere, string> = { municipal: "municipal", estadual: "estadual", federal: "federal" };

export type ManualInput = { kind: string; sphere: string; title: string; description: string; place: string; ownerId?: string | null };
export type ManualValues = { manualKind: ManualKind; manualSphere: Sphere | null; summary: string; description: string; place: string };

const MAX_TITLE = 200;
const MAX_TEXT = 4000;

export function validateManual(input: ManualInput): { ok: true; values: ManualValues } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const kind = input.kind as ManualKind;
  const title = input.title.trim();
  const description = input.description.trim();
  const place = input.place.trim();
  if (!title) errors.title = "Dê um título ao projeto.";
  else if (title.length > MAX_TITLE) errors.title = "O título passa de 200 caracteres.";
  if (!MANUAL_KINDS.includes(kind)) errors.kind = "Escolha o tipo.";
  const sphere = kind === "executivo" ? (input.sphere as Sphere) : null;
  if (kind === "executivo" && !SPHERES.includes(sphere!)) errors.sphere = "Escolha a esfera: municipal, estadual ou federal.";
  if (description.length > MAX_TEXT) errors.description = "A descrição passa de 4.000 caracteres.";
  if (place.length > MAX_TITLE) errors.place = "O local passa de 200 caracteres.";
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, values: { manualKind: kind, manualSphere: sphere, summary: title, description, place } };
}

/** "Infraestrutura", "Poder Executivo estadual", "Câmara de Vereadores"; para os outros, a Casa. */
export function originLabel(b: { house: string; manualKind?: string | null; manualSphere?: string | null }): string {
  if (b.house !== MANUAL_HOUSE) return houseLabel(b.house);
  const kind = MANUAL_KIND_LABEL[b.manualKind as ManualKind] ?? "Manual";
  return b.manualSphere ? `${kind} ${SPHERE_LABEL[b.manualSphere as Sphere] ?? ""}`.trim() : kind;
}

export const isManual = (b: { house: string }) => b.house === MANUAL_HOUSE;
