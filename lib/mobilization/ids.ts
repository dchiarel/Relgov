// Normalização de CNPJ e telefone (Brasil) para a mobilização.

/** Dígito verificador do CNPJ sobre os `len` primeiros dígitos. */
function cnpjDigit(digits: string, len: number): number {
  let sum = 0;
  let weight = len - 7; // 5 para len 12, 6 para len 13
  for (let i = 0; i < len; i++) {
    sum += Number(digits[i]) * weight;
    weight = weight === 2 ? 9 : weight - 1;
  }
  const rest = sum % 11;
  return rest < 2 ? 0 : 11 - rest;
}

/** Só dígitos; 14 dígitos com DV válido, senão null. Recusa sequências iguais. */
export function normalizeCnpj(input: string): string | null {
  const d = input.replace(/\D/g, "");
  if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return null;
  if (cnpjDigit(d, 12) !== Number(d[12])) return null;
  if (cnpjDigit(d, 13) !== Number(d[13])) return null;
  return d;
}

/** 11222333000181 -> 11.222.333/0001-81 (espera CNPJ já normalizado). */
export function formatCnpj(cnpj: string): string {
  return cnpj.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
}

/**
 * Celular brasileiro -> 55DDNNNNNNNNN (13 dígitos). Aceita com/sem +55 e com/sem
 * o 9º dígito (8 dígitos começando em 6-9 ganham o 9). Fixo ou inválido -> null.
 */
export function normalizePhone(input: string): string | null {
  let d = input.replace(/\D/g, "");
  if (d.length >= 12 && d.startsWith("55")) d = d.slice(2);
  if (d.length !== 10 && d.length !== 11) return null;
  const ddd = d.slice(0, 2);
  let num = d.slice(2);
  if (ddd[0] === "0") return null;
  if (num.length === 8) {
    if (!/^[6-9]/.test(num)) return null; // fixo não recebe WhatsApp
    num = "9" + num;
  } else if (num[0] !== "9") {
    return null;
  }
  return `55${ddd}${num}`;
}
