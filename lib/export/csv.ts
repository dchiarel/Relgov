export type CsvColumn = { key: string; header: string };

/**
 * Planilha que o Excel em português abre direto: separador `;`, BOM UTF-8 e CRLF.
 * Texto que o Excel interpretaria como fórmula (=, +, -, @) ganha um apóstrofo na frente,
 * porque o conteúdo dos registros é digitado livremente.
 */
export function toCsv(rows: Record<string, unknown>[], columns: CsvColumn[]): string {
  const cell = (value: unknown): string => {
    if (value === null || value === undefined) return "";
    let text = String(value);
    if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return /[";\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  const lines = [columns.map((c) => cell(c.header)).join(";"), ...rows.map((row) => columns.map((c) => cell(row[c.key])).join(";"))];
  return `﻿${lines.join("\r\n")}\r\n`;
}
