import { beforeEach, expect, test } from "vitest";
import { createTestDb } from "@/tests/helpers/db";
import type { Db } from "@/lib/db";
import { bills, legislators, users } from "@/db/schema";
import type { User } from "@/lib/auth/types";
import { saveContact } from "@/lib/data/contacts";
import { addManualAgendaItem } from "@/lib/data/agenda";
import { EXPORTS, exportCsv } from "@/lib/data/export";
import { addArgument, approveDraft, startDraft, updateDraftHeader } from "@/lib/data/notes";
import { allowedEmails } from "@/db/schema";
import { eq } from "drizzle-orm";

const TODAY = "2026-11-17";
let db: Db;
let ana: User;

beforeEach(async () => {
  db = await createTestDb();
  const [a] = await db.insert(users).values({ email: "ana@x.org", name: "Ana", role: "team" }).returning();
  ana = { id: a.id, email: a.email, name: a.name, role: "team", mustChangePassword: false };
  const [b1, b2] = await db
    .insert(bills)
    .values([
      { house: "alrs", type: "PL", number: 418, year: 2026, officialId: "of-418", summary: "Ementa; com ponto e vírgula", ownerId: a.id },
      { house: "camara", type: "PEC", number: 8, year: 2025, officialId: "2485341", summary: "Jornada" },
    ])
    .returning();
  const [l1] = await db.insert(legislators).values({ house: "alrs", officialId: "2144", name: "Dep. Fulano", party: "PX", state: "RS" }).returning();
  await saveContact(
    db,
    ana,
    {
      billIds: [b1.id, b2.id],
      parties: [
        { legislatorId: l1.id, viaAide: true, aideName: "Carlos" },
        { otherName: "Maria", otherRole: "Secretária" },
      ],
      date: "2026-11-15",
      content: "Conversa longa",
      status: "open",
      result: "Bom",
      nextAction: "Ligar",
      dueDate: "2026-11-20",
    },
    TODAY,
  );
  await addManualAgendaItem(db, ana, { billId: b1.id, body: "Comissão de Finanças", startsAt: "2026-11-19T09:00:00-03:00", rapporteur: "Dep. Relatora" }, TODAY);
});

const parse = (csv: string) =>
  csv
    .replace(/^﻿/, "")
    .trim()
    .split("\r\n")
    .map((l) => l.split(";"));

test("há oito arquivos de exportação", () => {
  expect(Object.keys(EXPORTS).sort()).toEqual(["argumentos", "notas", "parlamentares", "pauta", "projetos", "registros", "votacoes", "votos"]);
});

test("registros: uma linha por registro × interlocutor × projeto, com os identificadores oficiais", async () => {
  const rows = parse(await exportCsv(db, ana, "registros"));
  expect(rows[0]).toEqual([
    "data",
    "projeto",
    "casa",
    "projeto_id_oficial",
    "interlocutor",
    "interlocutor_tipo",
    "interlocutor_id_oficial",
    "interlocutor_cargo",
    "interlocutor_orgao",
    "via_assessor",
    "assessor",
    "pedido",
    "resultado_pedido",
    "conteudo",
    "status",
    "resultado",
    "proxima_acao",
    "prazo",
    "autor",
    "registro_id",
  ]);
  expect(rows).toHaveLength(1 + 4);
  const fulano418 = rows.find((r) => r[1] === "PL 418/2026" && r[4] === "Dep. Fulano")!;
  expect(fulano418.slice(0, 19)).toEqual([
    "2026-11-15",
    "PL 418/2026",
    "ALRS",
    "of-418",
    "Dep. Fulano",
    "parlamentar",
    "2144",
    "",
    "",
    "sim",
    "Carlos",
    "",
    "",
    "Conversa longa",
    "Aberto",
    "Bom",
    "Ligar",
    "2026-11-20",
    "ana@x.org",
  ]);
  const mariaPec = rows.find((r) => r[1] === "PEC 8/2025" && r[4] === "Maria")!;
  expect(mariaPec.slice(2, 11)).toEqual(["Câmara", "2485341", "Maria", "outro", "", "Secretária", "", "não", ""]);
  // todas as linhas do mesmo registro compartilham o id
  expect(new Set(rows.slice(1).map((r) => r[19])).size).toBe(1);
});

test("registros: pedido e resultado do pedido na linha de cada pessoa", async () => {
  const [b] = await db.insert(bills).values({ house: "alrs", type: "PL", number: 500, year: 2026 }).returning();
  const [l] = await db.insert(legislators).values({ house: "alrs", officialId: "9", name: "Dep. Beltrana", party: "PY", state: "RS" }).returning();
  await saveContact(
    db,
    ana,
    { billIds: [b.id], parties: [{ legislatorId: l.id, viaAide: false, result: "atendeu" }], date: "2026-11-16", content: "Pedido de voto", requestKind: "voto_comissao" },
    TODAY,
  );
  const rows = parse(await exportCsv(db, ana, "registros"));
  const row = rows.find((r) => r[1] === "PL 500/2026")!;
  expect(row.slice(11, 13)).toEqual(["Voto em comissão", "Atendeu"]);
});

test("projetos: com identificador oficial e responsável; valor com ; vai entre aspas", async () => {
  const csv = await exportCsv(db, ana, "projetos");
  expect(csv.split("\r\n")[0]).toBe("﻿casa;projeto;tipo;numero;ano;id_oficial;ementa;autoria;responsavel;acompanhado;categoria_manual;descricao;local");
  expect(csv).toContain('ALRS;PL 418/2026;PL;418;2026;of-418;"Ementa; com ponto e vírgula";;ana@x.org;sim');
  expect(csv).toContain("Câmara;PEC 8/2025;PEC;8;2025;2485341;Jornada;;;sim");
});

test("parlamentares e pauta", async () => {
  expect(await exportCsv(db, ana, "parlamentares")).toContain("ALRS;2144;Dep. Fulano;PX;RS;sim");
  const pauta = parse(await exportCsv(db, ana, "pauta"));
  expect(pauta[0]).toEqual(["casa", "projeto", "projeto_id_oficial", "colegiado", "inicio", "relator", "origem", "situacao"]);
  expect(pauta[1]).toEqual(["ALRS", "PL 418/2026", "of-418", "Comissão de Finanças", "2026-11-19T09:00:00-03:00", "Dep. Relatora", "manual", "agendado"]);
});

test("notas e argumentos: cada versão com situação, posição e quem aprovou; argumentos em ordem, com o nome do símbolo", async () => {
  const [bia] = await db.insert(users).values({ email: "bia@x.org", name: "Bia", role: "team" }).returning();
  await db.insert(allowedEmails).values({ email: "bia@x.org", role: "team", canApprove: true });
  const pec = (await db.select().from(bills).where(eq(bills.type, "PEC")))[0];
  const id = await startDraft(db, ana, pec.id);
  await updateDraftHeader(db, ana, id, { shortName: "Escala 6x1", summary: "Reduz a jornada.", position: "contra" });
  await addArgument(db, ana, id, { icon: "IconCoin", title: "Custo", body: "Aumenta o custo; e muito." });
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
  await addArgument(db, ana, id, { icon: "IconHourglass", title: "Prazo", body: "Prazo curto.", figure: { upload: png, caption: "Linha do tempo", position: "depois" } });
  await approveDraft(db, { id: bia.id, email: bia.email, name: bia.name, role: "team", mustChangePassword: false }, id);
  const v2 = await startDraft(db, ana, pec.id);

  const notas = parse(await exportCsv(db, ana, "notas"));
  expect(notas[0]).toEqual(["projeto", "casa", "projeto_id_oficial", "versao", "situacao", "nome_curto", "posicao", "resumo", "escrita_por", "aprovada_por", "aprovada_em", "nota_id"]);
  expect(notas.slice(1).map((r) => [r[0], r[1], r[2], r[3], r[4], r[5], r[6], r[7], r[8], r[9], r[11]])).toEqual([
    ["PEC 8/2025", "Câmara", "2485341", "2", "rascunho", "Escala 6x1", "Não favorável", "Reduz a jornada.", "Ana", "", v2],
    ["PEC 8/2025", "Câmara", "2485341", "1", "aprovada", "Escala 6x1", "Não favorável", "Reduz a jornada.", "Ana", "Bia", id],
  ]);
  expect(notas[2][10]).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}-03:00$/);

  const args = await exportCsv(db, ana, "argumentos");
  expect(parse(args)[0]).toEqual(["projeto", "versao", "situacao", "ordem", "simbolo", "simbolo_chave", "titulo", "texto", "figura_legenda", "nota_id"]);
  expect(args).toContain(`PEC 8/2025;1;aprovada;1;Moeda;IconCoin;Custo;"Aumenta o custo; e muito.";;${id}`);
  expect(args).toContain(`PEC 8/2025;1;aprovada;2;Prazo;IconHourglass;Prazo;Prazo curto.;Linha do tempo;${id}`);
  expect(args).toContain(`PEC 8/2025;2;rascunho;1;Moeda;IconCoin;Custo;`);
});
