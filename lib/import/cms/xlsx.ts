import { inflateRawSync } from "node:zlib";

/**
 * Lê a primeira planilha de um .xlsx exportado pelo CMS antigo, como linhas de texto.
 * Só o necessário para essas exportações: células com valor em <v> ou texto em <is><t>, sem
 * fórmulas nem estilos. O .xlsx é um zip; os arquivos internos vêm guardados ou comprimidos.
 */
export function readXlsxRows(buf: Buffer): string[][] {
  const xml = zipEntry(buf, "xl/worksheets/sheet1.xml");
  const sharedXml = zipEntryOrNull(buf, "xl/sharedStrings.xml");
  const shared = sharedXml ? [...sharedXml.matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textOf(m[1])) : [];
  const rows: string[][] = [];
  for (const rm of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const row: string[] = [];
    for (const cm of rm[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = cm[1];
      const body = cm[2] ?? "";
      const ref = /\br="([A-Z]+)\d+"/.exec(attrs)?.[1];
      const col = ref ? colIndex(ref) : row.length;
      while (row.length < col) row.push("");
      const type = /\bt="([^"]+)"/.exec(attrs)?.[1];
      const v = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1];
      row[col] = type === "s" ? (shared[Number(v)] ?? "") : type === "inlineStr" ? textOf(body) : decode(v ?? "");
    }
    rows.push(row);
  }
  // Linhas sem nenhum valor (a exportação vazia traz só <sheetData/>) não contam.
  return rows.filter((r) => r.some((c) => c !== ""));
}

const colIndex = (letters: string) => [...letters].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
const textOf = (xml: string) => [...xml.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((m) => decode(m[1])).join("");
const decode = (s: string) =>
  s.replace(/&(?:#(\d+)|#x([0-9a-f]+)|(amp|lt|gt|quot|apos));/gi, (_, dec, hex, name) =>
    dec ? String.fromCodePoint(Number(dec)) : hex ? String.fromCodePoint(parseInt(hex, 16)) : { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" }[name.toLowerCase() as "amp"],
  );

function zipEntry(buf: Buffer, name: string): string {
  const text = zipEntryOrNull(buf, name);
  if (text === null) throw new Error(`Planilha inválida: não achei ${name} dentro do arquivo.`);
  return text;
}

/** Procura o arquivo no diretório central do zip (fim do arquivo) e devolve o conteúdo como texto. */
function zipEntryOrNull(buf: Buffer, name: string): string | null {
  let end = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 0xffff); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      end = i;
      break;
    }
  }
  if (end < 0) throw new Error("O arquivo não é uma planilha .xlsx.");
  const count = buf.readUInt16LE(end + 10);
  let p = buf.readUInt32LE(end + 16);
  for (let k = 0; k < count; k++) {
    const method = buf.readUInt16LE(p + 10);
    const size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const entry = buf.toString("utf8", p + 46, p + 46 + nameLen);
    if (entry === name) {
      const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
      const data = buf.subarray(start, start + size);
      if (method === 0) return data.toString("utf8");
      if (method === 8) return inflateRawSync(data).toString("utf8");
      throw new Error(`Planilha com compressão não suportada (${method}).`);
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  return null;
}
