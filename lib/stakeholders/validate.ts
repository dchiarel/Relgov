import { todayInSaoPaulo } from "@/lib/dates";
import { parseBirth } from "@/lib/stakeholders/birthdays";

export type Sphere = "municipal" | "estadual" | "federal";
export const SPHERES: Sphere[] = ["municipal", "estadual", "federal"];
export const SPHERE_LABEL: Record<Sphere, string> = { municipal: "Municipal", estadual: "Estadual", federal: "Federal" };

export type StakeholderInput = {
  name: string;
  role: string;
  organization?: string;
  sphere?: string | null;
  city?: string;
  email?: string;
  phone?: string;
  notes?: string;
  /** Texto do formulário: dia, mês e ano (o ano é opcional). */
  birthDay?: string;
  birthMonth?: string;
  birthYear?: string;
};

const LIMITS = { name: 120, role: 120, organization: 160, city: 80, phone: 40, notes: 2000, email: 160 } as const;

export function validateStakeholder(input: StakeholderInput, today: string = todayInSaoPaulo()): Record<string, string> {
  const errors: Record<string, string> = {};
  const name = input.name.trim();
  const role = input.role.trim();
  if (!name) errors.name = "Informe o nome.";
  else if (name.length > LIMITS.name) errors.name = "O nome passa de 120 caracteres.";
  if (!role) errors.role = "Informe o cargo.";
  else if (role.length > LIMITS.role) errors.role = "O cargo passa de 120 caracteres.";
  if ((input.organization ?? "").trim().length > LIMITS.organization) errors.organization = "O órgão passa de 160 caracteres.";
  if (input.sphere && !SPHERES.includes(input.sphere as Sphere)) errors.sphere = "Esfera inválida.";
  if ((input.city ?? "").trim().length > LIMITS.city) errors.city = "A cidade passa de 80 caracteres.";
  const email = (input.email ?? "").trim();
  if (email && (email.length > LIMITS.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) errors.email = "E-mail inválido.";
  if ((input.phone ?? "").trim().length > LIMITS.phone) errors.phone = "Telefone longo demais.";
  if ((input.notes ?? "").length > LIMITS.notes) errors.notes = "As observações passam de 2.000 caracteres.";
  const birth = parseBirth(input, today);
  if (!birth.ok) errors.birth = birth.error;
  return errors;
}
