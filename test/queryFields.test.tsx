import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { compileQuery, QUERY_MESSAGES_JA, type QuerySpec } from "../src/query";
import {
  pickQueryOptions, queryDateField, queryFlagField, queryNumberField, queryOptionField, queryOptions, queryTextField, quoteQueryValue,
} from "../src/queryFields";
import { QueryStatus, querySuggest } from "../src/queryHelp";

type U = { name: string; el: string; atk: number | null; date: string; limited: boolean };
const us: U[] = [
  { name: "Asagi", el: "Science", atk: 1500, date: "2024-06-15", limited: false },
  { name: "Sakura", el: "Devilish", atk: 900, date: "2025-01-02", limited: true },
  { name: "Murasaki", el: "Sciencey", atk: null, date: "2023-12-31", limited: false },
];
const spec: QuerySpec<U> = {
  text: (v) => ({ test: (u) => u.name.toLowerCase().includes(v.toLowerCase()), label: `"${v}"` }),
  fields: {
    e: queryOptionField("element", () => queryOptions(["Science", "Sciencey", "Devilish"]), (u) => [u.el]),
    atk: queryNumberField("ATK", (u) => u.atk),
    date: queryDateField("released", (u) => u.date),
    year: queryDateField("year", (u) => u.date, { year: true }),
    name: queryTextField("name", (u) => [u.name]),
    is: queryFlagField({ limited: { label: "limited", test: (u) => u.limited } }, { lim: "limited" }),
  },
  aliases: { element: "e" },
};
const names = (q: string, s = spec) => us.filter(compileQuery(q, s).test).map((u) => u.name);

describe("query fields", () => {
  it("picks options exactly, then by start, then by part; = is exact only", () => {
    expect(names("e:science")).toEqual(["Asagi"]);
    expect(names("e:sci")).toEqual(["Asagi", "Murasaki"]);
    expect(names("e:evil")).toEqual(["Sakura"]);
    expect(compileQuery("e=sci", spec).errors).toHaveLength(1);
    expect(names("e!=devilish")).toEqual(["Asagi", "Murasaki"]);
    expect(compileQuery("e:zzz", spec).errors[0]).toContain("try one of: Science, Sciencey, Devilish");
  });
  it("compares numbers and date prefixes", () => {
    expect(names("atk>=1000")).toEqual(["Asagi"]);
    expect(names("date:2024-06")).toEqual(["Asagi"]);
    expect(names("date>=2024")).toEqual(["Asagi", "Sakura"]);
    expect(names("year<2024")).toEqual(["Murasaki"]);
    expect(compileQuery("year:2024-06", spec).errors).toHaveLength(1);
    expect(compileQuery("atk:x", spec).errors[0]).toBe("atk:x: ATK needs a number.");
  });
  it("reads flags with aliases, and field aliases", () => {
    expect(names("is:lim")).toEqual(["Sakura"]);
    expect(names("-is:limited element:sci")).toEqual(["Asagi", "Murasaki"]);
    const c = compileQuery("element:science", spec);
    expect([...c.fields]).toEqual(["element", "e"]);
    expect(c.label).toBe("element Science");
    expect(compileQuery("is:zz", spec).errors[0]).toContain("is: takes limited");
  });
  it("uses the spec's messages", () => {
    const c = compileQuery("atk:x -e:devilish", { ...spec, messages: QUERY_MESSAGES_JA });
    expect(c.errors).toEqual(["atk:x: ATKには数値が必要です。"]);
    expect(c.label).toBe("以外 element Devilish");
  });
  it("text and option helpers", () => {
    expect(names('name:"asag"')).toEqual(["Asagi"]);
    expect(quoteQueryValue("crit rate")).toBe('"crit rate"');
    expect(quoteQueryValue("atk")).toBe("atk");
    expect(pickQueryOptions([{ names: ["Crit_Rate"] }], "crit r")).toHaveLength(1);
  });
});

describe("querySuggest", () => {
  const o = {
    items: () => us,
    compile: (t: string) => compileQuery(t, spec),
    load: async () => "loaded",
    sort: (a: U, b: U) => b.date.localeCompare(a.date),
    list: (n: number, label: string) => ({ name: `${n}: ${label}`, href: "/units" }),
    entry: (u: U) => ({ name: u.name, href: `/u/${u.name}` }),
  };
  it("lists nothing for plain words, else the list entry then the matches", async () => {
    expect(await querySuggest("asagi", o)).toEqual([]);
    const r = await querySuggest("atk>0 zz:1", o);
    expect(r.map((e) => e.name)).toEqual(["2: ATK > 0", "Sakura", "Asagi"]);
    expect(r[0].alt?.[0]).toContain("zz");
  });
});

describe("QueryStatus", () => {
  it("shows the label for a query with fields, errors, and nothing for plain words", () => {
    expect(renderToStaticMarkup(<QueryStatus query={compileQuery("asagi", spec)} />)).toBe("");
    const html = renderToStaticMarkup(<QueryStatus query={compileQuery("atk>1 zz:1", spec)} />);
    expect(html).toContain("Searching for: ATK &gt; 1");
    expect(html).toContain("(ignored)");
  });
});
