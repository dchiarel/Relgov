export type Role = "team" | "admin";
export type User = { id: string; email: string; name: string; role: Role; mustChangePassword: boolean };
