import { expect, test } from "vitest";
import { birthdayLabel, inDaysLabel, upcomingBirthdays } from "@/lib/stakeholders/birthdays";
import { validateStakeholder } from "@/lib/stakeholders/validate";

const p = (name: string, birthDay: number | null, birthMonth: number | null, birthYear: number | null = null) => ({ id: name, name, birthDay, birthMonth, birthYear });

test("próximos 30 dias, de hoje em diante, atravessando o ano; ordem por proximidade", () => {
  const people = [p("Dez", 25, 12), p("Hoje", 15, 12, 1970), p("Jan", 10, 1), p("Fora", 20, 1), p("Ontem", 14, 12), p("Sem data", null, null)];
  const r = upcomingBirthdays(people, "2026-12-15");
  expect(r.map((b) => [b.name, b.inDays, b.date])).toEqual([
    ["Hoje", 0, "2026-12-15"],
    ["Dez", 10, "2026-12-25"],
    ["Jan", 26, "2027-01-10"],
  ]);
  expect(r[0].turning).toBe(56);
  expect(r[1].turning).toBeNull();
});

test("30 dias depois ainda entra; 31 não", () => {
  const r = upcomingBirthdays([p("Trinta", 31, 12), p("Trinta e um", 1, 1)], "2026-12-01");
  expect(r.map((b) => b.name)).toEqual(["Trinta"]);
});

test("29 de fevereiro em ano comum cai em 28 de fevereiro", () => {
  const [b] = upcomingBirthdays([p("Bissexto", 29, 2, 1980)], "2027-02-20");
  expect(b).toMatchObject({ date: "2027-02-28", inDays: 8, turning: 47 });
});

test("rótulos", () => {
  expect(inDaysLabel(0)).toBe("hoje");
  expect(inDaysLabel(1)).toBe("amanhã");
  expect(inDaysLabel(9)).toBe("em 9 dias");
  expect(birthdayLabel({ birthDay: 5, birthMonth: 3, birthYear: null })).toBe("5 de março");
  expect(birthdayLabel({ birthDay: 5, birthMonth: 3, birthYear: 1971 })).toBe("5 de março de 1971");
  expect(birthdayLabel({ birthDay: null, birthMonth: null, birthYear: null })).toBe("");
});

test("validação da data de nascimento", () => {
  const base = { name: "A", role: "B" };
  const today = "2026-12-01";
  expect(validateStakeholder({ ...base }, today)).toEqual({});
  expect(validateStakeholder({ ...base, birthDay: "5", birthMonth: "3" }, today)).toEqual({});
  expect(validateStakeholder({ ...base, birthDay: "29", birthMonth: "2" }, today)).toEqual({});
  expect(validateStakeholder({ ...base, birthDay: "5", birthMonth: "3", birthYear: "1971" }, today)).toEqual({});
  expect(Object.keys(validateStakeholder({ ...base, birthDay: "5" }, today))).toEqual(["birth"]);
  expect(Object.keys(validateStakeholder({ ...base, birthMonth: "5" }, today))).toEqual(["birth"]);
  expect(Object.keys(validateStakeholder({ ...base, birthDay: "31", birthMonth: "4" }, today))).toEqual(["birth"]);
  expect(Object.keys(validateStakeholder({ ...base, birthDay: "29", birthMonth: "2", birthYear: "2023" }, today))).toEqual(["birth"]);
  expect(Object.keys(validateStakeholder({ ...base, birthYear: "1970" }, today))).toEqual(["birth"]);
  expect(Object.keys(validateStakeholder({ ...base, birthDay: "1", birthMonth: "1", birthYear: "1899" }, today))).toEqual(["birth"]);
  expect(Object.keys(validateStakeholder({ ...base, birthDay: "2", birthMonth: "12", birthYear: "2026" }, today))).toEqual(["birth"]); // no futuro
  expect(Object.keys(validateStakeholder({ ...base, birthDay: "x", birthMonth: "13" }, today))).toEqual(["birth"]);
});
