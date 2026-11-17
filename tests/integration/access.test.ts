import { beforeEach, expect, test } from "vitest";
import { createTestDb } from "@/tests/helpers/db";
import type { Db } from "@/lib/db";
import { allowedEmails, users } from "@/db/schema";
import type { User } from "@/lib/auth/types";
import { createSession, getSessionUser } from "@/lib/auth/session";
import { loginWithPassword } from "@/lib/auth/login";
import { createAccess, listAccess, resetAccessPassword, revokeAccess, setAccessApprover, setAccessRole } from "@/lib/data/access";

const T0 = new Date("2026-11-17T12:00:00Z");
let db: Db;
let admin: User;

beforeEach(async () => {
  db = await createTestDb();
  await db.insert(allowedEmails).values({ email: "ana@x.org", role: "admin" });
  const [a] = await db.insert(users).values({ email: "ana@x.org", name: "Ana", role: "admin" }).returning();
  admin = { id: a.id, email: a.email, name: a.name, role: "admin", mustChangePassword: false };
});

test("cadastra a pessoa com senha provisória e troca obrigatória no primeiro acesso", async () => {
  expect(await createAccess(db, admin, { email: "  Bia@X.org ", name: " Bia ", role: "team", tempPassword: "provisoria-123" })).toEqual({ ok: true });
  expect(await listAccess(db, admin)).toEqual([
    { email: "ana@x.org", role: "admin", name: "Ana", hasPassword: false, mustChangePassword: false, canApprove: false },
    { email: "bia@x.org", role: "team", name: "Bia", hasPassword: true, mustChangePassword: true, canApprove: false },
  ]);
  const r = await loginWithPassword(db, "bia@x.org", "provisoria-123", T0);
  expect(r.ok && r.user).toMatchObject({ name: "Bia", role: "team", mustChangePassword: true });
});

test("cadastro inválido é recusado", async () => {
  const base = { email: "bia@x.org", name: "Bia", role: "team" as const, tempPassword: "provisoria-123" };
  expect(await createAccess(db, admin, { ...base, email: "fulano" })).toEqual({ ok: false, error: "E-mail inválido." });
  expect(await createAccess(db, admin, { ...base, name: "  " })).toEqual({ ok: false, error: "Informe o nome." });
  expect(await createAccess(db, admin, { ...base, role: "dono" as never })).toEqual({ ok: false, error: "Perfil inválido." });
  expect(await createAccess(db, admin, { ...base, tempPassword: "123" })).toEqual({ ok: false, error: "A senha precisa ter pelo menos 10 caracteres." });
  expect(await createAccess(db, admin, { ...base, email: "ana@x.org" })).toEqual({ ok: false, error: "Este e-mail já tem acesso." });
});

test("quem já entrou antes e teve o acesso removido pode ser cadastrado de novo", async () => {
  await createAccess(db, admin, { email: "bia@x.org", name: "Bia", role: "team", tempPassword: "provisoria-123" });
  await revokeAccess(db, admin, "bia@x.org");
  expect(await createAccess(db, admin, { email: "bia@x.org", name: "Beatriz", role: "admin", tempPassword: "outra-provisoria" })).toEqual({ ok: true });
  const r = await loginWithPassword(db, "bia@x.org", "outra-provisoria", T0);
  expect(r.ok && r.user).toMatchObject({ name: "Beatriz", role: "admin" });
});

test("muda o perfil", async () => {
  await createAccess(db, admin, { email: "bia@x.org", name: "Bia", role: "team", tempPassword: "provisoria-123" });
  expect(await setAccessRole(db, admin, "bia@x.org", "admin")).toEqual({ ok: true });
  expect((await listAccess(db, admin)).find((a) => a.email === "bia@x.org")?.role).toBe("admin");
});

test("redefine a senha de outra pessoa e encerra as sessões dela", async () => {
  await createAccess(db, admin, { email: "bia@x.org", name: "Bia", role: "team", tempPassword: "provisoria-123" });
  const ok = await loginWithPassword(db, "bia@x.org", "provisoria-123", T0);
  if (!ok.ok) throw new Error("falhou");
  const s = await createSession(db, ok.user.id, T0);
  expect(await resetAccessPassword(db, admin, "bia@x.org", "nova-provisoria")).toEqual({ ok: true });
  expect(await getSessionUser(db, s, T0)).toBeNull();
  expect((await loginWithPassword(db, "bia@x.org", "nova-provisoria", T0)).ok).toBe(true);
});

test("remove o acesso de outra pessoa", async () => {
  await createAccess(db, admin, { email: "bia@x.org", name: "Bia", role: "team", tempPassword: "provisoria-123" });
  expect(await revokeAccess(db, admin, "bia@x.org")).toEqual({ ok: true });
  expect((await listAccess(db, admin)).map((a) => a.email)).toEqual(["ana@x.org"]);
});

test("o administrador não remove o próprio acesso, não tira o próprio perfil e não redefine a própria senha aqui", async () => {
  expect(await revokeAccess(db, admin, "ana@x.org")).toEqual({ ok: false, error: "Você não pode remover o próprio acesso." });
  expect(await setAccessRole(db, admin, "ana@x.org", "team")).toEqual({ ok: false, error: "Você não pode tirar o próprio perfil de administrador." });
  expect(await resetAccessPassword(db, admin, "ana@x.org", "provisoria-123")).toEqual({
    ok: false,
    error: "Para trocar a sua própria senha, use \"Trocar senha\".",
  });
});

test("liga e desliga a marcação de aprovador, que vale na sessão", async () => {
  await createAccess(db, admin, { email: "bia@x.org", name: "Bia", role: "team", tempPassword: "provisoria-123" });
  expect(await setAccessApprover(db, admin, "bia@x.org", true)).toEqual({ ok: true });
  expect((await listAccess(db, admin)).find((a) => a.email === "bia@x.org")?.canApprove).toBe(true);
  const r = await loginWithPassword(db, "bia@x.org", "provisoria-123", T0);
  expect(r.ok && r.user.canApprove).toBe(true);
  await setAccessApprover(db, admin, "bia@x.org", false);
  if (!r.ok) throw new Error("falhou");
  const s = await createSession(db, r.user.id, T0);
  expect((await getSessionUser(db, s, T0))?.canApprove).toBe(false);
});
