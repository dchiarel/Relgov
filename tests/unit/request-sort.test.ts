import { expect, test } from "vitest";
import { sortPeople } from "@/lib/requests/kinds";

const p = (name: string, yes: number, no: number) => ({ name, yes, no });

test("ordena por taxa, com poucos dados no fim", () => {
  const list = [p("A", 1, 0), p("B", 3, 1), p("C", 1, 3), p("D", 5, 0)];
  expect(sortPeople(list, "taxa").map((x) => x.name)).toEqual(["D", "B", "C", "A"]);
  expect(sortPeople(list, "respondidos").map((x) => x.name)).toEqual(["D", "B", "C", "A"]);
  expect(sortPeople(list, "nome").map((x) => x.name)).toEqual(["A", "B", "C", "D"]);
  expect(sortPeople([p("X", 1, 3), p("Y", 2, 2)], "taxa-menor").map((x) => x.name)).toEqual(["X", "Y"]);
});
