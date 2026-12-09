import { beforeEach, expect, test } from "vitest";
import sharp from "sharp";
import { createTestDb } from "@/tests/helpers/db";
import type { Db } from "@/lib/db";
import { allowedEmails, bills, users } from "@/db/schema";
import type { User } from "@/lib/auth/types";
import { addArgument, approveDraft, copyArgument, getNoteFigure, getNoteState, getVersion, startDraft, updateArgument, updateDraftHeader } from "@/lib/data/notes";

let db: Db;
let autor: User;
let aprovador: User;
let bill: string;
let bill2: string;
let png: Uint8Array;
let png2: Uint8Array;

const mk = (id: string, email: string, name: string): User => ({ id, email, name, role: "team", mustChangePassword: false, canApprove: true });
const image = async (r: number) =>
  new Uint8Array(await sharp({ create: { width: 20, height: 10, channels: 3, background: { r, g: 80, b: 160 } } }).png().toBuffer());

beforeEach(async () => {
  db = await createTestDb();
  await db.insert(allowedEmails).values([
    { email: "autor@x.org", role: "team", canApprove: true },
    { email: "aprova@x.org", role: "team", canApprove: true },
  ]);
  const us = await db
    .insert(users)
    .values([
      { email: "autor@x.org", name: "Autor", role: "team" },
      { email: "aprova@x.org", name: "Aprovadora", role: "team" },
    ])
    .returning();
  autor = mk(us[0].id, us[0].email, us[0].name);
  aprovador = mk(us[1].id, us[1].email, us[1].name);
  [{ id: bill }, { id: bill2 }] = await db
    .insert(bills)
    .values([
      { house: "camara", type: "PEC", number: 8, year: 2025 },
      { house: "alrs", type: "PL", number: 418, year: 2026 },
    ])
    .returning();
  png = await image(10);
  png2 = await image(200);
});

const base = { icon: "IconScale", title: "Vendas", body: "O varejo vende mais." };

async function draftWithFigure(billId = bill) {
  const v = await startDraft(db, autor, billId);
  const r = await addArgument(db, autor, v, { ...base, figure: { upload: png, caption: "Evolução das vendas", position: "antes" } });
  expect(r).toEqual({ ok: true });
  const arg = (await getVersion(db, autor, v))!.arguments[0];
  return { v, arg };
}

test("inclui argumento com figura e lê de volta", async () => {
  const { arg } = await draftWithFigure();
  expect(arg.figure).toEqual({ id: expect.any(String), caption: "Evolução das vendas", position: "antes" });
  const f = await getNoteFigure(db, autor, arg.figure!.id);
  expect(f?.contentType).toBe("image/png");
  expect(new Uint8Array(f!.data)).toEqual(png);
  expect(await getNoteFigure(db, autor, "nao-e-uuid")).toBeNull();
});

test("editar sem arquivo novo mantém a figura", async () => {
  const { v, arg } = await draftWithFigure();
  expect(await updateArgument(db, autor, arg.id, { ...base, title: "Outro título", figure: { caption: "Nova legenda", position: "depois" } })).toEqual({ ok: true });
  const after = (await getVersion(db, autor, v))!.arguments[0];
  expect(after.title).toBe("Outro título");
  expect(after.figure).toEqual({ id: arg.figure!.id, caption: "Nova legenda", position: "depois" });
});

test("trocar a imagem cria outra figura; a antiga continua servida", async () => {
  const { v, arg } = await draftWithFigure();
  await updateArgument(db, autor, arg.id, { ...base, figure: { upload: png2, caption: "Nova", position: "antes" } });
  const after = (await getVersion(db, autor, v))!.arguments[0];
  expect(after.figure!.id).not.toBe(arg.figure!.id);
  expect(new Uint8Array((await getNoteFigure(db, autor, after.figure!.id))!.data)).toEqual(png2);
  expect(await getNoteFigure(db, autor, arg.figure!.id)).not.toBeNull();
});

test("remover tira a figura do argumento", async () => {
  const { v, arg } = await draftWithFigure();
  await updateArgument(db, autor, arg.id, { ...base, figure: { caption: "", position: "depois", remove: true } });
  expect((await getVersion(db, autor, v))!.arguments[0].figure).toBeNull();
});

test("nova versão e reaproveitar mantêm a figura", async () => {
  const { v, arg } = await draftWithFigure();
  await updateDraftHeader(db, autor, v, { shortName: "Escala", summary: "Resumo.", position: "contra" });
  expect(await approveDraft(db, aprovador, v)).toEqual({ ok: true });
  const v2 = await startDraft(db, autor, bill);
  expect((await getVersion(db, autor, v2))!.arguments[0].figure).toEqual(arg.figure);
  // A versão antiga continua com a sua figura.
  expect((await getVersion(db, autor, v))!.arguments[0].figure).toEqual(arg.figure);
  const other = await startDraft(db, autor, bill2);
  expect(await copyArgument(db, autor, other, arg.id)).toEqual({ ok: true });
  expect((await getNoteState(db, autor, bill2)).draft!.arguments[0].figure).toEqual(arg.figure);
});

test("legenda sem imagem é ignorada", async () => {
  const v = await startDraft(db, autor, bill);
  expect(await addArgument(db, autor, v, { ...base, figure: { caption: "Sobra", position: "depois", upload: new Uint8Array() } })).toEqual({ ok: true });
  expect((await getVersion(db, autor, v))!.arguments[0].figure).toBeNull();
});

test("arquivo que não é imagem é recusado", async () => {
  const v = await startDraft(db, autor, bill);
  const r = await addArgument(db, autor, v, { ...base, figure: { upload: new TextEncoder().encode("%PDF-1.4 ..."), caption: "x", position: "depois" } });
  expect(r).toEqual({ ok: false, errors: { figure: "A figura precisa ser uma imagem PNG, JPG ou WebP." } });
  expect((await getVersion(db, autor, v))!.arguments).toEqual([]);
});

test("editar figura existente sem legenda é recusado", async () => {
  const { arg } = await draftWithFigure();
  expect(await updateArgument(db, autor, arg.id, { ...base, figure: { caption: "", position: "depois" } })).toEqual({ ok: false, errors: { figureCaption: "Escreva a legenda da figura." } });
});
