export type Role = "team" | "admin";
/** canApprove: pode aprovar notas técnicas. Opcional para os usos que não envolvem nota. */
export type User = { id: string; email: string; name: string; role: Role; mustChangePassword: boolean; canApprove?: boolean };
