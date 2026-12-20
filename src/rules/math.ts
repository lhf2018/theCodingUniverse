import { clamp, type Rules } from "../core";
const ops: Record<string, [(...xs: number[]) => number, number]> = {
  sin: [Math.sin, 1],
  cos: [Math.cos, 1],
  tan: [Math.tan, 1],
  abs: [Math.abs, 1],
  sqrt: [Math.sqrt, 1],
  exp: [Math.exp, 1],
  log: [Math.log, 1],
  pow: [Math.pow, 2],
  min: [Math.min, 2],
  max: [Math.max, 2],
  clamp: [clamp, 3],
  "+": [(a, b) => a + b, 2],
  "-": [(a, b) => a - b, 2],
  "*": [(a, b) => a * b, 2],
  "/": [(a, b) => a / b, 2],
  "^": [Math.pow, 2],
  negative: [(a) => -a, 1],
};
export const vars =
  "r dx dy dz m1 m2 q1 q2 time speed type1 type2 G epsilon A B".split(" ");
type Node = { name: string; children: Node[] };
type Expr = (v: Float64Array) => number;
const codes: Record<string, number> = {
  VAR: 0,
  CONST: 1,
  "+": 2,
  "-": 3,
  "*": 4,
  "/": 5,
  "^": 6,
  negative: 7,
  sin: 8,
  cos: 9,
  tan: 10,
  abs: 11,
  sqrt: 12,
  exp: 13,
  log: 14,
  pow: 15,
  min: 16,
  max: 17,
  clamp: 18,
};
function parse(input: string): Node {
  if (input.length > 512) throw Error("超过 512 字符");
  let tokens = Array.from(
    input.matchAll(/\d*\.?\d+(?:[eE][-+]?\d+)?|[a-zA-Z]\w*|[^\s]/g),
  );
  let i = tokens[0]?.[0] === "F" && tokens[1]?.[0] === "=" ? 2 : 0,
    size = 0;
  const peek = () => tokens[i]?.[0] ?? "";
  function fail(msg: string): never {
    throw Error(
      "第 " + ((tokens[i]?.index ?? input.length) + 1) + " 列 · " + msg,
    );
  }
  function take(k: string) {
    if (peek() !== k) fail("需要 " + k);
    i++;
  }
  function expr(level = 0): Node {
    if (++size > 80) fail("表达式过于复杂");
    let name = peek(),
      node: Node = { name, children: [] };
    if (name === "(") {
      i++;
      node = expr();
      take(")");
    } else if (name === "-" || name === "+") {
      i++;
      node = expr(3);
      if (name === "-") node = { name: "negative", children: [node] };
    } else if (name && (vars.includes(name) || Number.isFinite(+name))) i++;
    else if (Object.hasOwn(ops, name) && /^[a-z]/.test(name)) {
      i++;
      take("(");
      for (let j = 0; j < ops[name][1]; j++) {
        if (j) take(",");
        node.children.push(expr());
      }
      take(")");
    } else fail("未知变量或缺少数值 " + name);
    for (;;) {
      let op = peek(),
        rank =
          op === "^"
            ? 3
            : op === "*" || op === "/"
              ? 2
              : op === "+" || op === "-"
                ? 1
                : 0;
      if (rank <= level) break;
      i++;
      node = { name: op, children: [node, expr(rank - (op === "^" ? 1 : 0))] };
    }
    return node;
  }
  const ast = expr();
  if (peek()) fail("出现多余输入");
  return ast;
}
export function compile(input: string): Expr {
  function build(n: Node): Expr {
    let k = vars.indexOf(n.name);
    if (k >= 0) return (v) => v[k];
    if (!n.children.length) {
      let x = +n.name;
      return () => x;
    }
    const fn = ops[n.name][0],
      [a, b, c] = n.children.map(build);
    return c
      ? (v) => fn(a(v), b(v), c(v))
      : b
        ? (v) => fn(a(v), b(v))
        : (v) => fn(a(v));
  }
  return build(parse(input));
}
export function encode(input: string) {
  const out: number[] = [];
  function emit(n: Node) {
    let k = vars.indexOf(n.name);
    if (k >= 0) {
      out.push(codes.VAR, k);
      return;
    }
    if (!n.children.length) {
      out.push(codes.CONST, +n.name);
      return;
    }
    for (let c of n.children) emit(c);
    out.push(n.name === "^" ? codes["^"] : codes[n.name], 0);
  }
  emit(parse(input));
  return new Float32Array(out);
}
export function preview(r: Rules, formula: string) {
  const fn = formula ? compile(formula) : null;
  return Array.from({ length: 100 }, (_, i) => {
    let d = 0.1 + i * 0.2;
    let v = fn
      ? fn(
          new Float64Array([
            d,
            d,
            0,
            0,
            1,
            1,
            1,
            1,
            0,
            1,
            0,
            0,
            r.G,
            r.soft,
            r.A,
            r.B,
          ]),
        )
      : (r.G * d) / (d * d + r.soft * r.soft) ** ((r.power + 1) / 2);
    if (!Number.isFinite(v)) throw Error("非有限结果，r = " + d.toFixed(1));
    return v;
  });
}
