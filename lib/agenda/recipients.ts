/**
 * Quem recebe o alerta: o responsável pelo projeto.
 * Sem responsável, ou se ele já não faz parte da equipe autorizada, toda a equipe.
 */
export function recipientsFor(bill: { ownerEmail: string | null }, teamEmails: string[]): string[] {
  return bill.ownerEmail && teamEmails.includes(bill.ownerEmail) ? [bill.ownerEmail] : teamEmails;
}
