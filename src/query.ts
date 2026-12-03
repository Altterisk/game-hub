// A small search-query language, game-agnostic: the site supplies the fields.
//
//   word "two words"        free text (the site's fallback, usually the name)
//   field:value  field=value  field!=value  field>value  field>=value  field<value  field<=value
//   field:"quoted value"
//   -term  -(group)         not
//   a b                     and
//   a or b                  or
//   ( ... )                 grouping
//
// A value may hold a second comparison (`buff:atk>=50`, `buff:"crit rate">30`): it reaches the
// field as one string; `splitQueryComparison` takes it apart. A term the fields cannot read is
// reported and left out, so it neither hides nor keeps anything.

export type QueryOp = ":" | "=" | "!=" | ">" | ">=" | "<" | "<=";

export type QueryNode =
  | { kind: "and" | "or"; items: QueryNode[] }
  | { kind: "not"; item: QueryNode }
  | { kind: "term"; field: string | null; op: QueryOp; value: string; raw: string };

export interface QueryFieldResult<T> {
  test: (item: T) => boolean;
  /** how the field read the term, for a "searching for" line */
  label: string;
}
/** A field reads its operator and value once, and returns a test, or an error message. `msg` is the spec's wording. */
export type QueryFieldHandler<T> = (op: QueryOp, value: string, msg: QueryMessages) => QueryFieldResult<T> | string;

export interface QueryMessages {
  unclosedQuote: string;
  unclosedBracket: string;
  strayBracket: string;
  /** an unknown field; `raw` is the term as typed */
  unknownField: (field: string, raw: string) => string;
  /** a field's own error message for the term */
  fieldError: (raw: string, message: string) => string;
  and: string;
  or: string;
  not: string;
  /** field errors used by the field helpers (queryNumberField ...); `name` is the field's label */
  needsNumber: (name: string) => string;
  badDate: (name: string) => string;
  badYear: (name: string) => string;
  equalityOnly: string;
  /** `options` lists what the field knows when it is short enough to show */
  noMatch: (name: string, value: string, options: readonly string[]) => string;
  oneOf: (name: string, values: readonly string[]) => string;
}

export const QUERY_MESSAGES: QueryMessages = {
  unclosedQuote: "A quote is not closed.",
  unclosedBracket: "A bracket is not closed.",
  strayBracket: "A closing bracket has no opening one.",
  unknownField: (field, raw) => `Unknown field "${field}" in ${raw}.`,
  fieldError: (raw, message) => `${raw}: ${message}`,
  and: "and",
  or: "or",
  not: "not",
  needsNumber: (name) => `${name} needs a number.`,
  badDate: (name) => `${name} is a year or a date: 2024, 2024-06 or 2024-06-15.`,
  badYear: (name) => `${name} is four digits, such as 2024.`,
  equalityOnly: "use :, = or != here.",
  noMatch: (name, value, options) => `no ${name} matches "${value}"${options.length && options.length <= 12 ? ` (try one of: ${options.join(", ")})` : ""}.`,
  oneOf: (name, values) => `${name} takes ${values.join(", ")}.`,
};

/** The same wording in Japanese. */
export const QUERY_MESSAGES_JA: QueryMessages = {
  unclosedQuote: "引用符が閉じていません。",
  unclosedBracket: "括弧が閉じていません。",
  strayBracket: "閉じ括弧に対応する開き括弧がありません。",
  unknownField: (field, raw) => `不明なキーワード「${field}」(${raw})`,
  fieldError: (raw, message) => `${raw}: ${message}`,
  and: "かつ",
  or: "または",
  not: "以外",
  needsNumber: (name) => `${name}には数値が必要です。`,
  badDate: (name) => `${name}は 2024、2024-06、2024-06-15 の形で。`,
  badYear: (name) => `${name}は4桁の年で (例: 2024)。`,
  equalityOnly: ":、=、!= を使ってください。",
  noMatch: (name, value, options) => `「${value}」に一致する${name}がありません${options.length && options.length <= 12 ? ` (${options.join("、")})` : ""}。`,
  oneOf: (name, values) => `${name}は ${values.join("、")} のいずれか。`,
};

export interface QuerySpec<T> {
  fields: Record<string, QueryFieldHandler<T>>;
  /** other spellings: { rarity: "r" } reads rarity:x as r:x */
  aliases?: Record<string, string>;
  /** free text */
  text: (value: string) => QueryFieldResult<T>;
  /** error and label wording; defaults to QUERY_MESSAGES */
  messages?: Partial<QueryMessages>;
}

export interface CompiledQuery<T> {
  test: (item: T) => boolean;
  errors: string[];
  /** the query as the fields read it; empty for an empty query */
  label: string;
  /** field names used, lower case, as typed and as the alias they stand for */
  fields: Set<string>;
}

type Tok = { t: "(" | ")" | "or" | "-" } | { t: "term"; node: QueryNode & { kind: "term" } };

function tokenize(src: string, errors: string[], msg: QueryMessages): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  const readValue = (): string => {
    if (src[i] === '"') {
      const end = src.indexOf('"', i + 1);
      if (end < 0) errors.push(msg.unclosedQuote);
      const v = src.slice(i + 1, end < 0 ? src.length : end);
      i = end < 0 ? src.length : end + 1;
      // a trailing comparison after the quotes: "crit rate">=30
      const tail = /^(>=|<=|!=|=|>|<)[^\s()]*/.exec(src.slice(i));
      if (tail) { i += tail[0].length; return v + tail[0]; }
      return v;
    }
    const m = /^[^\s()]*/.exec(src.slice(i))![0];
    i += m.length;
    return m;
  };
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === "(" || c === ")") { out.push({ t: c }); i++; continue; }
    if (c === "-" && i + 1 < src.length && !/\s/.test(src[i + 1])) { out.push({ t: "-" }); i++; continue; }
    const start = i;
    const f = /^([a-zA-Z_]+)(>=|<=|!=|:|=|>|<)/.exec(src.slice(i));
    if (f) {
      i += f[0].length;
      const value = readValue();
      out.push({ t: "term", node: { kind: "term", field: f[1].toLowerCase(), op: f[2] as QueryOp, value, raw: src.slice(start, i) } });
      continue;
    }
    const value = readValue();
    if (value.toLowerCase() === "or" && src[start] !== '"') { out.push({ t: "or" }); continue; }
    if (value) out.push({ t: "term", node: { kind: "term", field: null, op: ":", value, raw: src.slice(start, i) } });
    else i++;
  }
  return out;
}

function parse(toks: Tok[], errors: string[], msg: QueryMessages): QueryNode | null {
  let p = 0;
  const or = (): QueryNode | null => {
    const items: QueryNode[] = [];
    const first = and();
    if (first) items.push(first);
    while (toks[p]?.t === "or") {
      p++;
      const next = and();
      if (next) items.push(next);
    }
    return items.length > 1 ? { kind: "or", items } : items[0] ?? null;
  };
  const and = (): QueryNode | null => {
    const items: QueryNode[] = [];
    while (p < toks.length && toks[p].t !== ")" && toks[p].t !== "or") {
      const u = unary();
      if (u) items.push(u);
    }
    return items.length > 1 ? { kind: "and", items } : items[0] ?? null;
  };
  const unary = (): QueryNode | null => {
    const tok = toks[p++];
    if (tok.t === "-") {
      const item = p < toks.length ? unary() : null;
      return item ? { kind: "not", item } : null;
    }
    if (tok.t === "(") {
      const inner = or();
      if (toks[p]?.t === ")") p++;
      else errors.push(msg.unclosedBracket);
      return inner;
    }
    if (tok.t === "term") return tok.node;
    return null;
  };
  let root = or();
  while (p < toks.length) {
    // a stray ")" or "or": skip it and keep reading
    if (toks[p].t === ")") errors.push(msg.strayBracket);
    p++;
    const rest = or();
    if (rest) root = root ? { kind: "and", items: [root, rest] } : rest;
  }
  return root;
}

/** Parses a query into its tree (no field reading). */
export function parseQuery(src: string, messages?: Partial<QueryMessages>): { node: QueryNode | null; errors: string[] } {
  const msg = { ...QUERY_MESSAGES, ...messages };
  const errors: string[] = [];
  return { node: parse(tokenize(src, errors, msg), errors, msg), errors };
}

const all = () => true;

/** Compiles a query against the site's fields into one test, with errors and a readable label. */
export function compileQuery<T>(src: string, spec: QuerySpec<T>): CompiledQuery<T> {
  const msg = { ...QUERY_MESSAGES, ...spec.messages };
  const fields = new Set<string>();
  const { node: root, errors } = parseQuery(src, msg);
  type Built = QueryFieldResult<T> | null;
  const build = (n: QueryNode): Built => {
    switch (n.kind) {
      case "and": case "or": {
        const parts = n.items.map(build).filter((q): q is NonNullable<Built> => !!q);
        if (parts.length < 2) return parts[0] ?? null;
        return n.kind === "and"
          ? { test: (x) => parts.every((q) => q.test(x)), label: parts.map((q) => q.label).join(` ${msg.and} `) }
          : { test: (x) => parts.some((q) => q.test(x)), label: `(${parts.map((q) => q.label).join(` ${msg.or} `)})` };
      }
      case "not": {
        const q = build(n.item);
        return q && { test: (x) => !q.test(x), label: `${msg.not} ${q.label}` };
      }
      case "term": {
        if (n.field === null) return spec.text(n.value);
        const name = spec.fields[n.field] ? n.field : spec.aliases?.[n.field];
        const h = name ? spec.fields[name] : undefined;
        if (!h || !name) { errors.push(msg.unknownField(n.field, n.raw)); return null; }
        fields.add(n.field).add(name);
        const r = h(n.op, n.value, msg);
        if (typeof r === "string") { errors.push(msg.fieldError(n.raw, r)); return null; }
        return r;
      }
    }
  };
  const q = root && build(root);
  if (!q) return { test: all, errors, label: "", fields };
  return { test: q.test, errors, label: q.label, fields };
}

/** Compare numbers with a query operator (":" and "=" mean equal). */
export function queryCompare(op: QueryOp, a: number, b: number): boolean {
  switch (op) {
    case ":": case "=": return a === b;
    case "!=": return a !== b;
    case ">": return a > b;
    case ">=": return a >= b;
    case "<": return a < b;
    case "<=": return a <= b;
  }
}
/** Same, for strings such as dates in YYYY-MM-DD form. */
export function queryCompareText(op: QueryOp, a: string, b: string): boolean {
  return queryCompare(op, a < b ? -1 : a > b ? 1 : 0, 0);
}
/** Operator prefix for labels: "≥ 20". */
export const QUERY_OP_LABEL: Record<QueryOp, string> = { ":": "", "=": "", "!=": "not ", ">": "> ", ">=": "≥ ", "<": "< ", "<=": "≤ " };
export const isQueryEquality = (op: QueryOp) => op === ":" || op === "=" || op === "!=";

/** Split "atk>=50" into the name and an optional comparison. */
export function splitQueryComparison(value: string): { name: string; op?: QueryOp; num?: number } {
  const m = /^(.*?)(>=|<=|!=|=|>|<)(-?\d+(?:\.\d+)?)%?$/.exec(value);
  if (!m) return { name: value };
  return { name: m[1], op: m[2] as QueryOp, num: Number(m[3]) };
}
