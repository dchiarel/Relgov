export type PendingRow = { id: string; nextAction: string | null; dueDate: string | null; status: string };
export type PendingItem = { id: string; nextAction: string; dueDate: string | null; overdue: boolean };

/**
 * Pendências: registros abertos com próxima ação.
 * Ordem: por prazo crescente (as vencidas vêm primeiro por serem as mais antigas), sem prazo por último.
 */
export function sortPending(rows: PendingRow[], today: string): PendingItem[] {
  return rows
    .filter((r) => r.status === "open" && !!r.nextAction?.trim())
    .map((r) => ({
      id: r.id,
      nextAction: r.nextAction!.trim(),
      dueDate: r.dueDate,
      overdue: r.dueDate !== null && r.dueDate < today,
    }))
    .sort((a, b) => {
      if (a.dueDate === b.dueDate) return 0;
      if (a.dueDate === null) return 1;
      if (b.dueDate === null) return -1;
      return a.dueDate < b.dueDate ? -1 : 1;
    });
}
