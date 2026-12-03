import { describe, expect, it } from "vitest";
import { compileQuery, parseQuery, queryCompare, queryCompareText, splitQueryComparison, type QuerySpec } from "../src/query";

type Item = { name: string; rarity: string; year: number; buffs: Record<string, number> };
const items: Item[] = [
  { name: "Alice", rarity: "black", year: 2026, buffs: { atk: 20, cost: 2 } },
  { name: "Bob", rarity: "gold", year: 2025, buffs: { atk: 10 } },
  { name: "Carol Dragon", rarity: "black", year: 2024, buffs: { "crit rate": 40 } },
];
const spec: QuerySpec<Item> = {
  text: (v) => ({ test: (x) => x.name.toLowerCase().includes(v.toLowerCase()), label: `"${v}"` }),
  fields: {
    r: (_op, v) => ({ test: (x) => x.rarity === v, label: `rarity ${v}` }),
    year: (op, v) => (Number.isFinite(Number(v)) ? { test: (x) => queryCompare(op, x.year, Number(v)), label: `year ${op} ${v}` } : "not a year"),
    buff: (_op, v) => {
      const { name, op, num } = splitQueryComparison(v);
      return { test: (x) => name in x.buffs && (op == null || queryCompare(op, x.buffs[name], num!)), label: `buff ${v}` };
    },
  },
};
const names = (q: string) => items.filter(compileQuery(q, spec).test).map((x) => x.name);

describe("compileQuery", () => {
  it("joins terms with and, or, not and brackets", () => {
    expect(names("r:black year>=2025")).toEqual(["Alice"]);
    expect(names("year:2024 or year:2025")).toEqual(["Bob", "Carol Dragon"]);
    expect(names("-r:black")).toEqual(["Bob"]);
    expect(names("(r:gold or dragon) -year:2025")).toEqual(["Carol Dragon"]);
  });
  it("reads comparisons inside values, also after quotes", () => {
    expect(names("buff:atk>=15")).toEqual(["Alice"]);
    expect(names('buff:"crit rate">30')).toEqual(["Carol Dragon"]);
  });
  it("reports unknown fields and field errors and leaves them out", () => {
    const c = compileQuery("zz:1 r:gold year:abc", spec);
    expect(c.errors).toHaveLength(2);
    expect(items.filter(c.test).map((x) => x.name)).toEqual(["Bob"]);
    expect(items.filter(compileQuery("-zz:1", spec).test)).toHaveLength(3);
  });
  it("gives a readable label and the fields used", () => {
    const c = compileQuery("r:black -year:2026", spec);
    expect(c.label).toBe("rarity black and not year : 2026");
    expect([...c.fields]).toEqual(["r", "year"]);
  });
  it("reports unclosed quotes and brackets, and uses custom messages", () => {
    expect(compileQuery('"abc', spec).errors).toEqual(["A quote is not closed."]);
    expect(compileQuery("(r:black", spec).errors).toEqual(["A bracket is not closed."]);
    expect(compileQuery("r:black)", { ...spec, messages: { strayBracket: "stray" } }).errors).toEqual(["stray"]);
  });
  it("an empty query matches everything", () => {
    const c = compileQuery("   ", spec);
    expect(c.label).toBe("");
    expect(items.filter(c.test)).toHaveLength(3);
  });
});

describe("helpers", () => {
  it("parseQuery returns the tree", () => {
    expect(parseQuery("a or b").node).toMatchObject({ kind: "or" });
  });
  it("compares numbers and text", () => {
    expect(queryCompare(">=", 3, 3)).toBe(true);
    expect(queryCompareText("<", "2026-01", "2026-11")).toBe(true);
    expect(splitQueryComparison("atk>=50%")).toEqual({ name: "atk", op: ">=", num: 50 });
    expect(splitQueryComparison("cost")).toEqual({ name: "cost" });
  });
});
