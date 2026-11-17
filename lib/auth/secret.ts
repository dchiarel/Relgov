import { createHash, randomBytes } from 'node:crypto'

/** 32 bytes aleatórios em base64url (43 caracteres). */
export function newSecret(): string {
  return randomBytes(32).toString('base64url')
}

/** Só o hash vai para o banco; o valor original fica com quem o recebeu. */
export function hashSecret(secret: string): string {
  return createHash('sha256').update(secret).digest('hex')
}
