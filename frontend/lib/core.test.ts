import { expect, it } from "vitest";
import { areaLabel, litres, net, stats, csv, Item, units } from "./core";
it("converts metric areas", () => {
  expect(areaLabel(5000, "acres")).toBe("1.2355 acres");
  expect(areaLabel(5000, "ha")).toBe("0.5 ha");
  expect(units.cents * 100).toBeCloseTo(units.acres);
});
it("computes water depth and clips excess rain", () => {
  expect(litres(1000, 5, 0)).toBe(5000);
  expect(litres(1000, 5, 6)).toBe(0);
});
it("accounts for transport", () => expect(net(2500, 400, 800)).toBe(9200));
const a: Item = {
  id: "a",
  version: 1,
  stamp: 0,
  parent: null,
  kind: "finance",
  data: { name: "=SUM(1)", amount: 240, type: "Expense" },
};
it("exports safely quoted values", () =>
  expect(csv([a])).toContain("'=SUM(1)"));
it("keeps sales distinct from harvest estimates", () => {
  const r = stats([
    a,
    { ...a, kind: "harvest" },
    { ...a, data: { name: "Rice", type: "Income", amount: 500 } },
  ]);
  expect(r.income - r.expense).toBe(260);
});
import { nextDue, seasonData } from "./core";
it("clamps a recurring Jan 31 task to February and handles leap years", () => {
  expect(nextDue("2026-01-31", "Monthly")).toBe("2026-02-28");
  expect(nextDue("2028-01-31", "Monthly")).toBe("2028-02-29");
});
it("reports separate seasons and ignores projected yield", () => {
  const data = seasonData([
    { ...a, data: { ...a.data, cycle: "Rabi" } },
    {
      ...a,
      kind: "harvest",
      data: { name: "Rice", cycle: "Kharif", quantity: 900, expected: 990 },
    },
  ]);
  expect(data.map((r) => [r.name, r.net, r.actual])).toEqual([
    ["Kharif", 0, 900],
    ["Rabi", -240, 0],
  ]);
});
