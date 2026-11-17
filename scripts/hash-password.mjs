// Mesmo formato de lib/auth/password.ts (scrypt$N$r$p$sal$hash), para os scripts sem TypeScript.
import { randomBytes, scryptSync } from "node:crypto";

export function hashPassword(password) {
  const salt = randomBytes(16);
  const key = scryptSync(password.normalize("NFC"), salt, 64, { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return `scrypt$16384$8$1$${salt.toString("base64")}$${key.toString("base64")}`;
}

/** Senha provisória fácil de ditar: três palavras e dois dígitos. */
export function suggestPassword() {
  const words = ["pauta", "plenario", "relator", "emenda", "comissao", "sessao", "parecer", "votacao", "tribuna", "projeto", "mandato", "bancada"];
  const pick = () => words[randomBytes(4).readUInt32BE() % words.length];
  return `${pick()}-${pick()}-${pick()}-${10 + (randomBytes(4).readUInt32BE() % 90)}`;
}
