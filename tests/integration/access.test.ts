import { beforeEach, expect, test } from "vitest";
import { createTestDb } from "@/tests/helpers/db";
import type { Db } from "@/lib/db";
import { allowedEmails, users } from "@/db/schema";
import type { User } from "@/lib/auth/types";
import { grantAccess, listAccess, revokeAccess } from "@/lib/data/access";

let db: Db;
let admin: User;

beforeEach(async () => {
  db = await createTestDb();
  await db.insert(allowedEmails).values({ email: "ana@x.org", role: "admin" });
  const [a] = await db.insert(users).values({ email: "ana@x.org", name: "Ana", role: "admin" }).returning();
  admin = { id: a.id, email: a.email, name: a.name, role: "admin" };
});

test("autoriza um e-mail, normalizado, e lista com quem já entrou", async () => {
  expect(await grantAccess(db, admin, "  Bia@X.org ", "team")).toEqual({ ok: true });
  const list = await listAccess(db, admin);
  expect(list).toEqual([
    { email: "ana@x.org", role: "admin", name: "Ana" },
    { email: "bia@x.org", role: "team", name: null },
  ]);
});

test("autorizar de novo muda o perfil", async () => {
  await grantAccess(db, admin, "bia@x.org", "team");
  await grantAccess(db, admin, "bia@x.org", "admin");
  expect((await listAccess(db, admin)).find((a) => a.email === "bia@x.org")?.role).toBe("admin");
});

test("e-mail ou perfil inválido é recusado", async () => {
  expect(await grantAccess(db, admin, "fulano", "team")).toEqual({ ok: false, error: "E-mail inválido." });
  expect(await grantAccess(db, admin, "bia@x.org", "dono" as never)).toEqual({ ok: false, error: "Perfil inválido." });
});

test("remove o acesso de outra pessoa", async () => {
  await grantAccess(db, admin, "bia@x.org", "team");
  expect(await revokeAccess(db, admin, "bia@x.org")).toEqual({ ok: true });
  expect((await listAccess(db, admin)).map((a) => a.email)).toEqual(["ana@x.org"]);
});

test("o administrador não remove o próprio acesso nem tira o próprio perfil de administrador", async () => {
  expect(await revokeAccess(db, admin, "ana@x.org")).toEqual({ ok: false, error: "Você não pode remover o próprio acesso." });
  expect(await grantAccess(db, admin, "ana@x.org", "team")).toEqual({ ok: false, error: "Você não pode tirar o próprio perfil de administrador." });
  expect((await listAccess(db, admin))[0].role).toBe("admin");
});
