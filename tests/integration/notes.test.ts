import { beforeEach, expect, test } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb } from "@/tests/helpers/db";
import type { Db } from "@/lib/db";
import { allowedEmails, bills, noteArguments, noteVersions, users } from "@/db/schema";
import type { User } from "@/lib/auth/types";
import {
  addArgument,
  approveDraft,
  copyArgument,
  discardDraft,
  getNoteState,
  getVersion,
  moveArgument,
  removeArgument,
  searchArguments,
  startDraft,
  updateArgument,
  updateDraftHeader,
} from "@/lib/data/notes";

let db: Db;
let autor: User;
let aprovador: User;
let semPermissao: User;
let bill: string;
let bill2: string;

const mk = (id: string, email: string, name: string, canApprove: boolean): User => ({ id, email, name, role: "team", mustChangePassword: false, canApprove });

beforeEach(async () => {
  db = await createTestDb();
  await db.insert(allowedEmails).values([
    { email: "autor@x.org", role: "team", canApprove: true },
    { email: "aprova@x.org", role: "team", canApprove: true },
    { email: "outro@x.org", role: "team" },
  ]);
  const us = await db
    .insert(users)
    .values([
      { email: "autor@x.org", name: "Autor", role: "team" },
      { email: "aprova@x.org", name: "Aprovadora", role: "team" },
      { email: "outro@x.org", name: "Outro", role: "team" },
    ])
    .returning();
  autor = mk(us[0].id, us[0].email, us[0].name, true);
  aprovador = mk(us[1].id, us[1].email, us[1].name, true);
  semPermissao = mk(us[2].id, us[2].email, us[2].name, false);
  const bs = await db
    .insert(bills)
    .values([
      { house: "camara", type: "PEC", number: 8, year: 2025, summary: "Reduz a jornada." },
      { house: "alrs", type: "PL", number: 418, year: 2026 },
    ])
    .returning();
  [bill, bill2] = bs.map((b) => b.id);
});

const arg = (title: string, body = `Texto de ${title}.`, icon = "IconScale") => ({ icon, title, body });

async function readyDraft(user = autor) {
  const id = await startDraft(db, user, bill);
  await updateDraftHeader(db, user, id, { shortName: "Escala 6x1", summary: "O projeto reduz a jornada.", position: "contra" });
  await addArgument(db, user, id, arg("Inviabilidade prática"));
  await addArgument(db, user, id, arg("Impacto sobre os preços"));
  return id;
}

test("começar um rascunho vazio, com a posição atual do projeto", async () => {
  await db.update(bills).set({ position: "favor" }).where(eq(bills.id, bill));
  const id = await startDraft(db, autor, bill);
  const state = await getNoteState(db, autor, bill);
  expect(state.approved).toBeNull();
  expect(state.draft).toMatchObject({ id, status: "draft", version: 1, shortName: "", position: "favor", createdBy: autor.id, arguments: [] });
});

test("começar de novo devolve o mesmo rascunho: nunca dois por projeto", async () => {
  const a = await startDraft(db, autor, bill);
  const b = await startDraft(db, aprovador, bill);
  expect(b).toBe(a);
  expect(await db.select().from(noteVersions)).toHaveLength(1);
});

test("o banco também impede dois rascunhos do mesmo projeto", async () => {
  await startDraft(db, autor, bill);
  await expect(db.insert(noteVersions).values({ billId: bill, version: 2, status: "draft", createdBy: autor.id, updatedBy: autor.id })).rejects.toThrow();
});

test("argumentos entram em ordem, são editados e removidos", async () => {
  const id = await readyDraft();
  const [a1, a2] = (await getNoteState(db, autor, bill)).draft!.arguments;
  expect([a1.title, a2.title]).toEqual(["Inviabilidade prática", "Impacto sobre os preços"]);
  expect(await updateArgument(db, autor, a1.id, arg("Inviável", "Novo texto.", "IconAlertTriangle"))).toEqual({ ok: true });
  expect(await removeArgument(db, autor, a2.id)).toEqual({ ok: true });
  const after = (await getNoteState(db, autor, bill)).draft!;
  expect(after.arguments.map((a) => [a.title, a.icon, a.body])).toEqual([["Inviável", "IconAlertTriangle", "Novo texto."]]);
  expect(after.id).toBe(id);
});

test("argumento inválido não entra", async () => {
  const id = await startDraft(db, autor, bill);
  expect(await addArgument(db, autor, id, arg(""))).toEqual({ ok: false, errors: { title: "Dê um título ao argumento." } });
  expect(await db.select().from(noteArguments)).toHaveLength(0);
});

test("subir e descer, inclusive nos limites", async () => {
  const id = await readyDraft();
  await addArgument(db, autor, id, arg("Terceiro"));
  const titles = async () => (await getNoteState(db, autor, bill)).draft!.arguments.map((a) => a.title);
  const byTitle = async (t: string) => (await getNoteState(db, autor, bill)).draft!.arguments.find((a) => a.title === t)!.id;
  await moveArgument(db, autor, await byTitle("Terceiro"), "up");
  expect(await titles()).toEqual(["Inviabilidade prática", "Terceiro", "Impacto sobre os preços"]);
  await moveArgument(db, autor, await byTitle("Inviabilidade prática"), "up"); // já é o primeiro
  await moveArgument(db, autor, await byTitle("Impacto sobre os preços"), "down"); // já é o último
  expect(await titles()).toEqual(["Inviabilidade prática", "Terceiro", "Impacto sobre os preços"]);
  await moveArgument(db, autor, await byTitle("Inviabilidade prática"), "down");
  expect(await titles()).toEqual(["Terceiro", "Inviabilidade prática", "Impacto sobre os preços"]);
});

test("aprovar: quem não pode aprovar, ou é autor, é recusado", async () => {
  const id = await readyDraft();
  expect(await approveDraft(db, semPermissao, id)).toEqual({ ok: false, errors: ["Você não tem permissão para aprovar notas."] });
  expect(await approveDraft(db, autor, id)).toEqual({ ok: false, errors: ["Quem escreveu ou editou a nota não pode aprová-la."] });
  expect((await getNoteState(db, autor, bill)).approved).toBeNull();
});

test("quem editou por último também não aprova", async () => {
  const id = await readyDraft();
  await updateDraftHeader(db, aprovador, id, { shortName: "Escala 6x1", summary: "Ajuste.", position: "contra" });
  expect(await approveDraft(db, aprovador, id)).toEqual({ ok: false, errors: ["Quem escreveu ou editou a nota não pode aprová-la."] });
});

test("aprovar exige a nota completa", async () => {
  const id = await startDraft(db, autor, bill);
  const r = await approveDraft(db, aprovador, id);
  expect(r.ok).toBe(false);
  if (!r.ok) expect(r.errors).toContain("Inclua ao menos um argumento.");
});

test("aprovar grava a posição no projeto e quem aprovou", async () => {
  const id = await readyDraft();
  expect(await approveDraft(db, aprovador, id)).toEqual({ ok: true });
  const state = await getNoteState(db, autor, bill);
  expect(state.draft).toBeNull();
  expect(state.approved).toMatchObject({ id, status: "approved", approvedBy: aprovador.id, approvedByName: "Aprovadora" });
  expect((await db.select().from(bills).where(eq(bills.id, bill)))[0]).toMatchObject({ position: "contra", positionUpdatedBy: aprovador.id });
});

test("editar a nota aprovada cria um rascunho copiado; a aprovada continua valendo até a nova aprovação", async () => {
  const v1 = await readyDraft();
  await approveDraft(db, aprovador, v1);
  const v2 = await startDraft(db, autor, bill);
  expect(v2).not.toBe(v1);
  const state = await getNoteState(db, autor, bill);
  expect(state.approved!.id).toBe(v1);
  expect(state.draft).toMatchObject({ version: 2, shortName: "Escala 6x1", position: "contra" });
  expect(state.draft!.arguments.map((a) => a.title)).toEqual(["Inviabilidade prática", "Impacto sobre os preços"]);
  // mudar o rascunho não mexe na aprovada
  await removeArgument(db, autor, state.draft!.arguments[0].id);
  expect((await getNoteState(db, autor, bill)).approved!.arguments).toHaveLength(2);
  // aprovar a nova substitui a antiga
  await approveDraft(db, aprovador, v2);
  const final = await getNoteState(db, autor, bill);
  expect(final.approved!.id).toBe(v2);
  expect((await db.select().from(noteVersions).where(eq(noteVersions.id, v1)))[0].status).toBe("superseded");
});

test("versão aprovada não aceita edição direta", async () => {
  const id = await readyDraft();
  await approveDraft(db, aprovador, id);
  const argId = (await getNoteState(db, autor, bill)).approved!.arguments[0].id;
  expect(await updateArgument(db, autor, argId, arg("Mudou"))).toEqual({ ok: false, errors: { _: "Só o rascunho pode ser alterado." } });
  expect(await addArgument(db, autor, id, arg("Novo"))).toEqual({ ok: false, errors: { _: "Só o rascunho pode ser alterado." } });
  expect(await updateDraftHeader(db, autor, id, { shortName: "x", summary: "y", position: "favor" })).toEqual({ ok: false, error: "Só o rascunho pode ser alterado." });
});

test("descartar o rascunho mantém a aprovada", async () => {
  const v1 = await readyDraft();
  await approveDraft(db, aprovador, v1);
  const v2 = await startDraft(db, autor, bill);
  expect(await discardDraft(db, autor, v2)).toEqual({ ok: true });
  const s = await getNoteState(db, autor, bill);
  expect(s.draft).toBeNull();
  expect(s.approved!.id).toBe(v1);
  expect(await discardDraft(db, autor, v1)).toEqual({ ok: false, error: "Só o rascunho pode ser descartado." });
});

test("busca e cópia de argumentos de outras notas aprovadas", async () => {
  const v1 = await readyDraft();
  await approveDraft(db, aprovador, v1);
  const other = await startDraft(db, autor, bill2);
  const found = await searchArguments(db, autor, "preços");
  expect(found.map((f) => [f.title, f.billLabel])).toEqual([["Impacto sobre os preços", "PEC 8/2025"]]);
  expect(await searchArguments(db, autor, "inexistente")).toEqual([]);
  expect(await copyArgument(db, autor, other, found[0].id)).toEqual({ ok: true });
  const copied = (await getNoteState(db, autor, bill2)).draft!.arguments;
  expect(copied.map((a) => [a.title, a.icon])).toEqual([["Impacto sobre os preços", "IconScale"]]);
  expect(copied[0].id).not.toBe(found[0].id);
});

test("versão para impressão traz o projeto", async () => {
  const id = await readyDraft();
  const v = await getVersion(db, autor, id);
  expect(v).toMatchObject({ id, status: "draft", bill: { type: "PEC", number: 8, year: 2025, house: "camara" } });
  expect(v!.arguments).toHaveLength(2);
});

test("aprovar o que mudou depois de a página abrir é recusado", async () => {
  const id = await readyDraft();
  const seen = (await getNoteState(db, aprovador, bill)).draft!.updatedAt.getTime();
  await new Promise((r) => setTimeout(r, 5));
  await updateDraftHeader(db, autor, id, { shortName: "Escala 6x1", summary: "Outro resumo.", position: "favor" });
  expect(await approveDraft(db, aprovador, id, seen)).toEqual({ ok: false, errors: ["O rascunho mudou depois que você abriu a página. Revise antes de aprovar."] });
  const fresh = (await getNoteState(db, aprovador, bill)).draft!.updatedAt.getTime();
  expect(await approveDraft(db, aprovador, id, fresh)).toEqual({ ok: true });
});

test("descartar não apaga versão aprovada", async () => {
  const id = await readyDraft();
  await approveDraft(db, aprovador, id);
  expect(await discardDraft(db, autor, id)).toEqual({ ok: false, error: "Só o rascunho pode ser descartado." });
  expect((await getNoteState(db, autor, bill)).approved!.id).toBe(id);
});

test("remover, mover e copiar para a versão aprovada são recusados", async () => {
  const id = await readyDraft();
  await approveDraft(db, aprovador, id);
  const [a1, a2] = (await getNoteState(db, autor, bill)).approved!.arguments;
  const notDraft = { ok: false, errors: { _: "Só o rascunho pode ser alterado." } };
  expect(await removeArgument(db, autor, a1.id)).toEqual(notDraft);
  expect(await moveArgument(db, autor, a2.id, "up")).toEqual(notDraft);
  expect((await copyArgument(db, autor, id, a1.id)).ok).toBe(false);
  expect((await getNoteState(db, autor, bill)).approved!.arguments.map((a) => a.title)).toEqual(["Inviabilidade prática", "Impacto sobre os preços"]);
});

test("só se copia argumento de nota aprovada de outro projeto ou versão", async () => {
  const other = await startDraft(db, autor, bill2);
  await addArgument(db, autor, other, arg("Rascunho alheio"));
  const draftArg = (await getNoteState(db, autor, bill2)).draft!.arguments[0];
  const mine = await startDraft(db, autor, bill);
  const refused = { ok: false, errors: { _: "Só dá para copiar argumentos de notas aprovadas." } };
  expect(await copyArgument(db, autor, mine, draftArg.id)).toEqual(refused);
  expect(await copyArgument(db, autor, other, draftArg.id)).toEqual(refused);
});

test("resumo longo demais é recusado", async () => {
  const id = await startDraft(db, autor, bill);
  expect(await updateDraftHeader(db, autor, id, { shortName: "x", summary: "a".repeat(4001), position: "favor" })).toEqual({
    ok: false,
    error: "O resumo passa de 4.000 caracteres.",
  });
});

test("um id malformado não derruba a aplicação", async () => {
  const id = await startDraft(db, autor, bill);
  expect(await removeArgument(db, autor, "nao-e-uuid")).toEqual({ ok: false, errors: { _: "Só o rascunho pode ser alterado." } });
  expect(await copyArgument(db, autor, id, "nao-e-uuid")).toEqual({ ok: false, errors: { _: "Só dá para copiar argumentos de notas aprovadas." } });
  expect(await approveDraft(db, aprovador, "nao-e-uuid")).toEqual({ ok: false, errors: ["Rascunho não encontrado."] });
});

test("o banco impede duas versões aprovadas do mesmo projeto", async () => {
  const id = await readyDraft();
  await approveDraft(db, aprovador, id);
  await expect(db.insert(noteVersions).values({ billId: bill, version: 9, status: "approved", createdBy: autor.id, updatedBy: autor.id })).rejects.toThrow();
});
