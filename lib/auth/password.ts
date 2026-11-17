import { randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCb) as (password: string, salt: Buffer, keylen: number, opts: { N: number; r: number; p: number; maxmem: number }) => Promise<Buffer>;

// Parâmetros do scrypt (custo, bloco, paralelismo) e tamanho da chave.
const N = 16384;
const R = 8;
const P = 1;
const KEYLEN = 64;
const MAXMEM = 64 * 1024 * 1024;

export const MIN_PASSWORD = 10;
export const MAX_PASSWORD = 200;

/** Formato: scrypt$N$r$p$sal(base64)$hash(base64). Só isto vai para o banco. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(password.normalize("NFC"), salt, KEYLEN, { N, r: R, p: P, maxmem: MAXMEM });
  return `scrypt$${N}$${R}$${P}$${salt.toString("base64")}$${key.toString("base64")}`;
}

export async function verifyPassword(password: string, stored: string | null | undefined): Promise<boolean> {
  const parts = stored?.split("$") ?? [];
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const [n, r, p] = parts.slice(1, 4).map(Number);
  if (![n, r, p].every((x) => Number.isInteger(x) && x > 0)) return false;
  try {
    const salt = Buffer.from(parts[4], "base64");
    const expected = Buffer.from(parts[5], "base64");
    if (salt.length === 0 || expected.length === 0) return false;
    const key = await scrypt(password.normalize("NFC"), salt, expected.length, { N: n, r, p, maxmem: MAXMEM });
    return timingSafeEqual(key, expected);
  } catch {
    return false;
  }
}

/** Devolve a mensagem do problema, ou null se a senha serve. */
export function validateNewPassword(password: string, email: string): string | null {
  if (password.trim().length < MIN_PASSWORD) return `A senha precisa ter pelo menos ${MIN_PASSWORD} caracteres.`;
  if (password.length > MAX_PASSWORD) return `A senha pode ter no máximo ${MAX_PASSWORD} caracteres.`;
  if (password.trim().toLowerCase() === email.trim().toLowerCase()) return "A senha não pode ser o seu e-mail.";
  return null;
}

/** Um hash válido de uma senha qualquer, para gastar o mesmo tempo quando o e-mail não existe. */
let dummyHash: Promise<string> | undefined;
export function getDummyHash(): Promise<string> {
  dummyHash ??= hashPassword(randomBytes(16).toString("hex"));
  return dummyHash;
}
