import { beforeEach, expect, test, vi } from "vitest";
import { createTestDb } from "@/tests/helpers/db";
import type { Db } from "@/lib/db";
import { allowedEmails, bills, legislators, users } from "@/db/schema";
import type { User } from "@/lib/auth/types";
import { addManualAgendaItem } from "@/lib/data/agenda";
import { remindUnrecordedVotes } from "@/lib/data/notify";
import { exportCsv } from "@/lib/data/export";
import { saveVoting } from "@/lib/data/votes";
import type { Mail } from "@/lib/mail";

const MONDAY = "2026-11-23";
const TUESDAY = "2026-11-24";
let db: Db;
let ana: User;
let billBia: string;
let billNobody: string;

beforeEach(async () => {
  db = await createTestDb();
  await db.insert(allowedEmails).values([
    { email: "ana@x.org", role: "admin" },
    { email: "bia@x.org", role: "team" },
  ]);
  const [a, b] = await db
    .insert(users)
    .values([
      { email: "ana@x.org", name: "Ana", role: "admin" },
      { email: "bia@x.org", name: "Bia", role: "team" },
    ])
    .returning();
  ana = { id: a.id, email: a.email, name: a.name, role: "admin", mustChangePassword: false };
  const bs = await db
    .insert(bills)
    .values([
      { house: "alrs", type: "PL", number: 418, year: 2026, ownerId: b.id, officialId: "of-418" },
      { house: "alrs", type: "PL", number: 99, year: 2026 },
    ])
    .returning();
  [billBia, billNobody] = bs.map((x) => x.id);
});

const outbox = () => {
  const sent: { to: string[]; mail: Mail }[] = [];
  return { sent, send: vi.fn(async (to: string[], mail: Mail) => void sent.push({ to, mail })) };
};
const pastItem = (billId: string, startsAt = "2026-11-19T09:00:00-03:00") => addManualAgendaItem(db, ana, { billId, body: "CCJ", startsAt }, "2026-11-01");

test("na segunda: um e-mail por destinatário, cada um com a sua lista", async () => {
  await pastItem(billBia);
  await pastItem(billNobody);
  const { sent, send } = outbox();
  expect(await remindUnrecordedVotes(db, { sendMail: send, today: MONDAY, appUrl: "https://app" })).toEqual({ sent: 2, failed: 0 });
  const bia = sent.find((m) => m.to.length === 1 && m.to[0] === "bia@x.org")!;
  expect(bia.mail.subject).toBe("Votos não registrados: 1 projeto");
  expect(bia.mail.text).toContain("PL 418/2026");
  expect(bia.mail.text).not.toContain("PL 99/2026");
  // sem responsável: vai para a equipe toda, num e-mail só
  const team = sent.find((m) => m.to.length === 2)!;
  expect(team.to.sort()).toEqual(["ana@x.org", "bia@x.org"]);
  expect(team.mail.text).toContain("PL 99/2026");
  expect(team.mail.text).toContain("https://app/votacoes/nova?projeto=");
});

test("rodar duas vezes na segunda não repete o lembrete", async () => {
  await pastItem(billBia);
  const { send } = outbox();
  const deps = { sendMail: send, today: MONDAY, appUrl: "https://app" };
  expect(await remindUnrecordedVotes(db, deps)).toEqual({ sent: 1, failed: 0 });
  expect(await remindUnrecordedVotes(db, deps)).toEqual({ sent: 0, failed: 0 });
  expect(await remindUnrecordedVotes(db, { ...deps, today: TUESDAY })).toEqual({ sent: 0, failed: 0 });
  expect(send).toHaveBeenCalledTimes(1);
});

test("se a segunda falhou, sai no dia seguinte; na semana seguinte, sai de novo", async () => {
  await pastItem(billBia);
  const { send } = outbox();
  expect(await remindUnrecordedVotes(db, { sendMail: send, today: TUESDAY, appUrl: "https://app" })).toEqual({ sent: 1, failed: 0 });
  expect(await remindUnrecordedVotes(db, { sendMail: send, today: "2026-11-30", appUrl: "https://app" })).toEqual({ sent: 1, failed: 0 });
});

test("domingo ainda é a semana anterior: não manda antes da segunda", async () => {
  await pastItem(billBia, "2026-11-19T09:00:00-03:00");
  const { send } = outbox();
  await remindUnrecordedVotes(db, { sendMail: send, today: MONDAY, appUrl: "https://app" });
  expect(await remindUnrecordedVotes(db, { sendMail: send, today: "2026-11-29", appUrl: "https://app" })).toEqual({ sent: 0, failed: 0 });
});

test("se todos os envios falham, a semana não é dada como lembrada", async () => {
  await pastItem(billBia);
  const failing = vi.fn(async () => {
    throw new Error("SMTP");
  });
  expect(await remindUnrecordedVotes(db, { sendMail: failing, today: MONDAY, appUrl: "https://app" })).toEqual({ sent: 0, failed: 1 });
  const { send } = outbox();
  expect(await remindUnrecordedVotes(db, { sendMail: send, today: MONDAY, appUrl: "https://app" })).toEqual({ sent: 1, failed: 0 });
});

test("sem pendências, nada sai", async () => {
  const { send } = outbox();
  expect(await remindUnrecordedVotes(db, { sendMail: send, today: MONDAY, appUrl: "https://app" })).toEqual({ sent: 0, failed: 0 });
});

test("falha no envio é contada e não interrompe os outros", async () => {
  await pastItem(billBia);
  await pastItem(billNobody);
  let n = 0;
  const send = vi.fn(async () => {
    if (n++ === 0) throw new Error("SMTP");
  });
  expect(await remindUnrecordedVotes(db, { sendMail: send, today: MONDAY, appUrl: "https://app" })).toEqual({ sent: 1, failed: 1 });
});

test("exporta votações e votos com os identificadores oficiais", async () => {
  const [leg] = await db.insert(legislators).values({ house: "alrs", officialId: "2144", name: "Dep. Fulano", party: "PX", state: "RS" }).returning();
  await saveVoting(
    db,
    ana,
    { billId: billBia, votedOn: "2026-11-16", body: "CCJ", subject: "Parecer", orientation: "sim", result: "aprovado", symbolic: false, votes: [{ legislatorId: leg.id, vote: "nao" }] },
    MONDAY,
  );
  const votacoes = await exportCsv(db, ana, "votacoes");
  expect(votacoes.split("\r\n")[0]).toBe("﻿data;projeto;casa;projeto_id_oficial;colegiado;o_que_foi_votado;orientacao;resultado;simbolica;votacao_id");
  expect(votacoes).toContain("2026-11-16;PL 418/2026;ALRS;of-418;CCJ;Parecer;Sim;Aprovado;não;");
  const votos = await exportCsv(db, ana, "votos");
  expect(votos.split("\r\n")[0]).toBe("﻿data;projeto;casa;parlamentar;parlamentar_id_oficial;partido;voto;orientacao;com_a_fecomercio;votacao_id");
  expect(votos).toContain("2026-11-16;PL 418/2026;ALRS;Dep. Fulano;2144;PX;Não;Sim;não;");
});
