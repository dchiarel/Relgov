import { expect, test } from "vitest";
import { crc32, deflateRawSync } from "node:zlib";
import { readXlsxRows } from "@/lib/import/cms/xlsx";
import { parseActions } from "@/lib/import/cms/actions";

/** Monta um .xlsx mínimo como o do CMS (células t="str" com <v>), comprimido ou não. */
function xlsx(rows: (string | number | null)[][], deflate = true): Buffer {
  const esc = (s: string) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
  const col = (i: number) => String.fromCharCode(65 + i);
  const cells = rows
    .map(
      (r, ri) =>
        `<row r="${ri + 1}">${r
          .map((v, ci) =>
            v === null ? "" : typeof v === "number" ? `<c r="${col(ci)}${ri + 1}"><v>${v}</v></c>` : `<c r="${col(ci)}${ri + 1}" t="str"><v>${esc(v)}</v></c>`,
          )
          .join("")}</row>`,
    )
    .join("");
  const files: [string, string][] = [
    ["[Content_Types].xml", "<Types/>"],
    ["xl/worksheets/sheet1.xml", `<?xml version="1.0"?><worksheet><sheetData>${cells}</sheetData></worksheet>`],
  ];
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of files) {
    const raw = Buffer.from(text, "utf8");
    const data = deflate ? deflateRawSync(raw) : raw;
    const nameBuf = Buffer.from(name, "utf8");
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(deflate ? 8 : 0, 8);
    local.writeUInt32LE(crc32(raw), 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(deflate ? 8 : 0, 10);
    central.writeUInt32LE(crc32(raw), 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, nameBuf, data);
    centrals.push(central, nameBuf);
    offset += 30 + nameBuf.length + data.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

const HEADER = ["Casa", "Tipo", "Número", "Ano", "Data Ação", "Descrição", "Tipo Parlamentar", "Ação Parlamentar", "Ação Comissão", "Resultado Pendente", "Resultado Sim", "Resultado Não"];

test("lê a planilha do CMS: acentos, aspas, quebra de linha, números e células vazias", () => {
  const buf = xlsx([HEADER, ["\n", "PL", 290, 2023, "14/10/2023", 'Pedido de "voto" & apoio\nna comissão', "DEP E", "Fulano", null, 0, 0, 1]]);
  expect(readXlsxRows(buf)).toEqual([HEADER, ["\n", "PL", "290", "2023", "14/10/2023", 'Pedido de "voto" & apoio\nna comissão', "DEP E", "Fulano", "", "0", "0", "1"]]);
  expect(readXlsxRows(xlsx([HEADER], false))).toEqual([HEADER]);
});

test("planilha vazia (exportação que falhou) não tem linhas", () => {
  expect(readXlsxRows(xlsx([]))).toEqual([]);
});

test("ações: casa vem de fora (a coluna sai vazia), data vira ISO, resultados são contagens", () => {
  const rows = [HEADER, ["", " pl ", "290", "2023", "05/07/2023", "  Solicitação de voto  ", "DEP E", "Fulano", "CCJ", "1", "12", "0"]];
  expect(parseActions(rows, "CÂMARA DEPUTADOS")).toEqual({
    actions: [
      {
        houseText: "CÂMARA DEPUTADOS",
        type: "PL",
        number: 290,
        year: 2023,
        date: "2023-07-05",
        description: "Solicitação de voto",
        officialKind: "DEP E",
        officialName: "Fulano",
        committee: "CCJ",
        pending: 1,
        yes: 12,
        no: 0,
      },
    ],
    problems: [],
  });
});

test("ações: data inválida, número ausente e cabeçalho diferente vão para os problemas", () => {
  const r = parseActions(
    [HEADER, ["", "PL", "10", "2023", "31/02/2023", "a", "", "", "", "0", "0", "0"], ["", "PL", "x", "2023", "01/02/2023", "b", "", "", "", "0", "0", "0"]],
    "SENADO",
  );
  expect(r.actions).toEqual([]);
  expect(r.problems).toEqual(["linha 2: data inválida (31/02/2023)", "linha 3: número ou ano inválido (PL x/2023)"]);
  expect(() => parseActions([["Casa", "Tipo"]], "SENADO")).toThrow(/cabeçalho/i);
});
