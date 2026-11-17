export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export const isValidEmail = (email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
