// @ts-check
// The Realtime Database security rules, evaluated by our own server (plans/dual-deploy-plan.md, 2.):
// the Cloudflare build stores the same data tree as Firebase and checks every read and write against the same
// database.rules.json, so the two backends cannot drift apart. Covers the part of the rules language the file uses:
//   .read / .write (cascade: a grant on a node or an ancestor allows everything below; a write with no grant on its
//   path is allowed only if every changed child is granted), .validate (every node whose new value exists, the
//   written node, its ancestors and its descendants; $other-style wildcards), variables auth, now, root, data,
//   newData and $wildcards; snapshot methods child, parent, val, exists, hasChild, hasChildren, isString, isNumber,
//   isBoolean; string length, contains, beginsWith, endsWith, matches, toLowerCase; the JavaScript operators.
// A rule that raises an error (a type error, a call on null) counts as false, as in Firebase.
// Pure functions without I/O: the server (server/world.js) and the Node tests (scripts/rtdbRulesTest.mjs) share it.

import { getAt, splitPath, joinPath, normalize, parsePath, checkValue, validKey } from './tree.js';

// ---------- expressions ----------

/** @typedef {{ t: string, v?: any }} Token */

const PUNCT = ['===', '!==', '==', '!=', '<=', '>=', '&&', '||', '(', ')', '[', ']', ',', '.', '!', '<', '>', '+', '-', '*', '/', '%', '?', ':'];

/** @param {string} src @returns {Token[]} */
function tokenize(src) {
  /** @type {Token[]} */
  const out = [];
  let i = 0;
  const regexAllowed = () => {
    const prev = out[out.length - 1];
    return !prev || (prev.t === 'p' && ['(', ',', '!', '&&', '||', '?', ':', '==', '===', '!=', '!=='].includes(prev.v));
  };
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '"' || c === "'") {
      let j = i + 1, s = '';
      while (j < src.length && src[j] !== c) {
        if (src[j] === '\\') { s += src[j + 1]; j += 2; } else { s += src[j]; j++; }
      }
      out.push({ t: 's', v: s });
      i = j + 1;
      continue;
    }
    if (c === '/' && regexAllowed()) {
      let j = i + 1, body = '', inClass = false;
      while (j < src.length && (src[j] !== '/' || inClass)) {
        if (src[j] === '\\') { body += src[j] + src[j + 1]; j += 2; continue; }
        if (src[j] === '[') inClass = true;
        if (src[j] === ']') inClass = false;
        body += src[j];
        j++;
      }
      j++;
      let flags = '';
      while (j < src.length && /[a-z]/.test(src[j])) flags += src[j++];
      out.push({ t: 'r', v: new RegExp(body, flags) });
      i = j;
      continue;
    }
    if (/[0-9]/.test(c)) {
      const m = /^[0-9]+(\.[0-9]+)?/.exec(src.slice(i));
      out.push({ t: 'n', v: Number(m[0]) });
      i += m[0].length;
      continue;
    }
    if (/[A-Za-z_$]/.test(c)) {
      const m = /^[A-Za-z_$][A-Za-z0-9_$]*/.exec(src.slice(i));
      out.push({ t: 'id', v: m[0] });
      i += m[0].length;
      continue;
    }
    const p = PUNCT.find((x) => src.startsWith(x, i));
    if (!p) throw new Error(`rules: unexpected "${c}" in ${src}`);
    out.push({ t: 'p', v: p });
    i += p.length;
  }
  return out;
}

const BINARY = {
  '||': 1, '&&': 2, '==': 3, '!=': 3, '===': 3, '!==': 3, '<': 4, '<=': 4, '>': 4, '>=': 4, '+': 5, '-': 5, '*': 6, '/': 6, '%': 6,
};

/** Parses a rule expression into a tree of nodes. @param {string} src */
export function parse(src) {
  const tokens = tokenize(src);
  let k = 0;
  const peek = () => tokens[k];
  const isP = (v) => peek()?.t === 'p' && peek().v === v;
  const expect = (v) => {
    if (!isP(v)) throw new Error(`rules: expected "${v}" in ${src}`);
    k++;
  };
  /** @returns {any} */
  const primary = () => {
    const tok = tokens[k++];
    if (!tok) throw new Error(`rules: unexpected end of ${src}`);
    if (tok.t === 'n' || tok.t === 's' || tok.t === 'r') return { k: 'lit', v: tok.v };
    if (tok.t === 'id') {
      if (tok.v === 'true') return { k: 'lit', v: true };
      if (tok.v === 'false') return { k: 'lit', v: false };
      if (tok.v === 'null') return { k: 'lit', v: null };
      return { k: 'var', name: tok.v };
    }
    if (tok.v === '(') {
      const e = expr(0);
      expect(')');
      return e;
    }
    if (tok.v === '[') {
      const items = [];
      while (!isP(']')) {
        items.push(expr(0));
        if (isP(',')) k++;
      }
      k++;
      return { k: 'arr', items };
    }
    if (tok.v === '!') return { k: 'not', e: unary() };
    if (tok.v === '-') return { k: 'neg', e: unary() };
    throw new Error(`rules: unexpected "${tok.v}" in ${src}`);
  };
  const postfix = (e) => {
    for (;;) {
      if (isP('.')) {
        k++;
        const name = tokens[k++].v;
        if (isP('(')) {
          k++;
          const args = [];
          while (!isP(')')) {
            args.push(expr(0));
            if (isP(',')) k++;
          }
          k++;
          e = { k: 'call', obj: e, name, args };
        } else {
          e = { k: 'prop', obj: e, name };
        }
      } else {
        return e;
      }
    }
  };
  const unary = () => {
    if (isP('!')) { k++; return { k: 'not', e: unary() }; }
    if (isP('-')) { k++; return { k: 'neg', e: unary() }; }
    return postfix(primary());
  };
  /** @param {number} min */
  const expr = (min) => {
    let left = unary();
    for (;;) {
      const tok = peek();
      if (tok?.t === 'p' && tok.v === '?' && min === 0) {
        k++;
        const yes = expr(0);
        expect(':');
        const no = expr(0);
        left = { k: 'cond', test: left, yes, no };
        continue;
      }
      const prec = tok?.t === 'p' ? BINARY[tok.v] : undefined;
      if (!prec || prec < min || (min > 0 && prec === min && false)) return left;
      if (prec < min) return left;
      k++;
      const right = expr(prec + 1);
      left = { k: 'bin', op: tok.v, l: left, r: right };
    }
  };
  const tree = expr(0);
  if (k !== tokens.length) throw new Error(`rules: trailing input in ${src}`);
  return tree;
}

class RuleError extends Error {}

/** A data snapshot as the rules see it: a location in a tree. */
class Snap {
  /** @param {any} tree @param {string[]} path */
  constructor(tree, path) { this.tree = tree; this.path = path; }
  get value() { return getAt(this.tree, this.path); }
}

const isSnap = (x) => x instanceof Snap;

/** @param {any} node @param {Record<string, any>} env */
function evaluate(node, env) {
  switch (node.k) {
    case 'lit': return node.v;
    case 'arr': return node.items.map((x) => evaluate(x, env));
    case 'var': {
      if (!(node.name in env)) throw new RuleError(`unknown variable ${node.name}`);
      return env[node.name];
    }
    case 'not': return !truthy(evaluate(node.e, env));
    case 'neg': return -num(evaluate(node.e, env));
    case 'cond': return truthy(evaluate(node.test, env)) ? evaluate(node.yes, env) : evaluate(node.no, env);
    case 'prop': {
      const obj = evaluate(node.obj, env);
      if (typeof obj === 'string' && node.name === 'length') return obj.length;
      // own properties only (an inherited name such as constructor is no claim)
      if (obj && typeof obj === 'object' && !isSnap(obj) && Object.hasOwn(obj, node.name)) return obj[node.name];
      if (obj && typeof obj === 'object' && !isSnap(obj)) return null; // a missing auth.token claim is null
      throw new RuleError(`no property ${node.name}`);
    }
    case 'call': return call(evaluate(node.obj, env), node.name, node.args.map((a) => evaluate(a, env)));
    case 'bin': {
      if (node.op === '&&') return truthy(evaluate(node.l, env)) && truthy(evaluate(node.r, env));
      if (node.op === '||') return truthy(evaluate(node.l, env)) || truthy(evaluate(node.r, env));
      const l = evaluate(node.l, env), r = evaluate(node.r, env);
      switch (node.op) {
        case '===': case '==': return l === r;
        case '!==': case '!=': return l !== r;
        case '<': return cmp(l, r) < 0;
        case '<=': return cmp(l, r) <= 0;
        case '>': return cmp(l, r) > 0;
        case '>=': return cmp(l, r) >= 0;
        case '+':
          if (typeof l === 'string' || typeof r === 'string') return str(l) + str(r);
          return num(l) + num(r);
        case '-': return num(l) - num(r);
        case '*': return num(l) * num(r);
        case '/': return num(l) / num(r);
        case '%': return num(l) % num(r);
        default: throw new RuleError(`operator ${node.op}`);
      }
    }
    default: throw new RuleError(`node ${node.k}`);
  }
}

function truthy(v) {
  if (typeof v !== 'boolean') throw new RuleError('not a boolean');
  return v;
}
function num(v) {
  if (typeof v !== 'number') throw new RuleError('not a number');
  return v;
}
function str(v) {
  if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') return String(v);
  throw new RuleError('not a string');
}
function cmp(l, r) {
  if (typeof l === 'number' && typeof r === 'number') return l - r;
  if (typeof l === 'string' && typeof r === 'string') return l < r ? -1 : l > r ? 1 : 0;
  throw new RuleError('compare');
}

/** @param {any} obj @param {string} name @param {any[]} args */
function call(obj, name, args) {
  if (isSnap(obj)) {
    const v = obj.value;
    switch (name) {
      case 'child': {
        const p = args[0];
        if (typeof p !== 'string') throw new RuleError('child() needs a string');
        return new Snap(obj.tree, [...obj.path, ...splitPath(p)]);
      }
      case 'parent':
        if (!obj.path.length) throw new RuleError('parent of root');
        return new Snap(obj.tree, obj.path.slice(0, -1));
      case 'val': return v === undefined ? null : v;
      case 'exists': return v !== null && v !== undefined;
      case 'hasChild': {
        if (typeof args[0] !== 'string') throw new RuleError('hasChild() needs a string');
        const c = getAt(obj.tree, [...obj.path, ...splitPath(args[0])]);
        return c !== null && c !== undefined;
      }
      case 'hasChildren': {
        if (!v || typeof v !== 'object') return false;
        if (!args.length) return Object.keys(v).length > 0;
        const want = args[0];
        if (!Array.isArray(want)) throw new RuleError('hasChildren() needs a list');
        return want.every((key) => typeof key === 'string' && Object.hasOwn(v, key) && v[key] !== null && v[key] !== undefined);
      }
      case 'isString': return typeof v === 'string';
      case 'isNumber': return typeof v === 'number';
      case 'isBoolean': return typeof v === 'boolean';
      default: throw new RuleError(`snapshot.${name}`);
    }
  }
  if (typeof obj === 'string') {
    switch (name) {
      case 'contains': return obj.includes(str(args[0]));
      case 'beginsWith': return obj.startsWith(str(args[0]));
      case 'endsWith': return obj.endsWith(str(args[0]));
      case 'matches':
        if (!(args[0] instanceof RegExp)) throw new RuleError('matches() needs a regex');
        return args[0].test(obj);
      case 'toLowerCase': return obj.toLowerCase();
      case 'toUpperCase': return obj.toUpperCase();
      default: throw new RuleError(`string.${name}`);
    }
  }
  throw new RuleError(`${name}() on ${obj === null ? 'null' : typeof obj}`);
}

// ---------- the rules tree ----------

/**
 * @typedef {{ read?: any, write?: any, validate?: any, children: Record<string, RuleNode>, wildcard?: { name: string, node: RuleNode } }} RuleNode
 */

/** Compiles the "rules" object of database.rules.json. @param {any} json @returns {RuleNode} */
export function compileRules(json) {
  const rules = json.rules ?? json;
  /** @returns {RuleNode} */
  const build = (obj) => {
    /** @type {RuleNode} */
    const node = { children: Object.create(null) };
    for (const [key, v] of Object.entries(obj ?? {})) {
      if (key === '.read' || key === '.write' || key === '.validate') {
        const name = key.slice(1);
        node[name] = typeof v === 'boolean' ? { k: 'lit', v } : parse(String(v));
      } else if (key.startsWith('.')) {
        // .indexOn: the server keeps everything in memory, queries need no index
      } else if (key.startsWith('$')) {
        node.wildcard = { name: key, node: build(v) };
      } else {
        node.children[key] = build(v);
      }
    }
    return node;
  };
  return build(rules);
}

/**
 * The rule nodes along a path, with the wildcard values. @param {RuleNode} root @param {string[]} path
 * @returns {{ nodes: (RuleNode | null)[], vars: Record<string, string>[] }} nodes[i]: the rule node at depth i (null:
 *   no rules that deep); vars[i]: the wildcards bound down to depth i
 */
function rulePath(root, path) {
  const nodes = [root];
  const vars = [{}];
  let node = root;
  let bound = {};
  for (const seg of path) {
    if (node && Object.hasOwn(node.children, seg)) node = node.children[seg];
    else if (node?.wildcard) {
      bound = { ...bound, [node.wildcard.name]: seg };
      node = node.wildcard.node;
    } else node = null;
    nodes.push(node);
    vars.push(bound);
  }
  return { nodes, vars };
}

/** @param {any} expr @param {Record<string, any>} env */
function allows(expr, env) {
  try {
    return evaluate(expr, env) === true;
  } catch (e) {
    if (e instanceof RuleError) return false;
    throw e;
  }
}

/**
 * @typedef {{ uid: string, token: Record<string, any> } | null} Auth
 */

/**
 * May `auth` read the location? (A grant on it or on any ancestor.)
 * @param {RuleNode} rules @param {any} tree @param {string[]} path @param {Auth} auth @param {number} now
 */
export function canRead(rules, tree, path, auth, now) {
  const { nodes, vars } = rulePath(rules, path);
  for (let d = 0; d < nodes.length; d++) {
    const n = nodes[d];
    if (!n) break;
    if (n.read && allows(n.read, { auth, now, root: new Snap(tree, []), data: new Snap(tree, path.slice(0, d)), ...vars[d] })) return true;
  }
  return false;
}

/**
 * The tree with `value` at `path` (null deletes; parents left empty are removed), copying only the nodes on the path.
 * The value must be normalized. @param {any} node @param {string[]} path @param {number} i @param {any} value
 * @returns {any} the new node (null: nothing left)
 */
export function cowSet(node, path, i, value) {
  if (i === path.length) return value ?? null;
  const seg = path[i];
  const base = node && typeof node === 'object' ? node : null;
  const child = base && Object.hasOwn(base, seg) ? base[seg] : undefined;
  const next = cowSet(child, path, i + 1, value);
  if (next === null) {
    if (!base || !Object.hasOwn(base, seg)) return base;
    const copy = { ...base };
    delete copy[seg];
    return Object.keys(copy).length ? copy : null;
  }
  if (next === child) return base;
  return { ...(base ?? {}), [seg]: next };
}

/** The value a server timestamp placeholder stands for. */
export const SERVER_TIMESTAMP = { '.sv': 'timestamp' };

/** Replaces the { '.sv': 'timestamp' } placeholders with `now`. @param {any} v @param {number} now */
export function resolveServerValues(v, now) {
  if (v && typeof v === 'object') {
    if (v['.sv'] === 'timestamp' && Object.keys(v).length === 1) return now;
    const out = Array.isArray(v) ? [] : {};
    for (const [k, x] of Object.entries(v)) {
      // a key that would reach the prototype (`out.__proto__ = …`) or that the database forbids: refused here
      if (!Array.isArray(v) && !validKey(k)) throw Object.assign(new Error('invalid key'), { code: 'invalid_key' });
      out[k] = resolveServerValues(x, now);
    }
    return out;
  }
  return v;
}

/**
 * Checks a multi-location write as Firebase would. Returns the new tree (the old one is not changed), or the reason
 * it is refused. @param {RuleNode} rules @param {any} tree @param {Record<string, any>} changes path → value (null
 * deletes), as update() at the root takes them @param {Auth} auth @param {number} now
 * @returns {{ ok: true, tree: any, changed: string[][] } | { ok: false, path: string, why: 'permission' | 'validate' | 'invalid' }}
 */
export function checkWrite(rules, tree, changes, auth, now) {
  if (!changes || typeof changes !== 'object' || Array.isArray(changes)) return { ok: false, path: '', why: 'invalid' };
  /** @type {[string[], any][]} */
  let list;
  // every path and every key of the values checked before anything is built (plans/backend-security-fix-plan.md 1.)
  try {
    list = Object.entries(changes).map(([p, v]) => {
      const path = parsePath(p), value = resolveServerValues(v, now);
      checkValue(value, path.length);
      return [path, normalize(value)];
    });
  } catch (e) {
    return { ok: false, path: '', why: 'invalid' };
  }
  // copy-on-write: only the nodes along the written paths are new, the rest is shared with the old tree (which is
  // never changed in place): a write costs the size of what it touches, not of the whole database (plan 3.)
  let next = tree;
  for (const [path, value] of list) next = cowSet(next, path, 0, value);
  const env = (path) => ({ auth, now, root: new Snap(tree, []), data: new Snap(tree, path), newData: new Snap(next, path) });

  // .write: a grant on the path or above; otherwise every changed child below must be granted.
  /** @param {string[]} path */
  const writable = (path) => {
    const { nodes, vars } = rulePath(rules, path);
    for (let d = 0; d < nodes.length; d++) {
      const n = nodes[d];
      if (!n) break;
      if (n.write && allows(n.write, { ...env(path.slice(0, d)), ...vars[d] })) return true;
    }
    const before = getAt(tree, path), after = getAt(next, path);
    const keys = new Set([
      ...(before && typeof before === 'object' ? Object.keys(before) : []),
      ...(after && typeof after === 'object' ? Object.keys(after) : []),
    ]);
    if (!keys.size) return false;
    for (const key of keys) {
      const b = before?.[key] ?? null, a = after?.[key] ?? null;
      if (b === a || JSON.stringify(b) === JSON.stringify(a)) continue;   // (a shared, untouched child: the same object)
      if (!Object.hasOwn(before ?? {}, key) && !Object.hasOwn(after ?? {}, key)) continue;
      if (!writable([...path, key])) return false;
    }
    return true;
  };
  // Every written path is checked, even when its value does not change: Firebase does (a slot in use stays refused
  // when its own value is written again).
  for (const [path] of list) {
    if (!writable(path)) return { ok: false, path: joinPath(path), why: 'permission' };
  }

  // .validate: every node whose new value exists, on the paths written, above them and below them.
  /** @type {Set<string>} */
  const seen = new Set();
  /** @param {string[]} path @returns {boolean} */
  const validAt = (path) => {
    const key = joinPath(path);
    if (seen.has(key)) return true;
    seen.add(key);
    const value = getAt(next, path);
    if (value === null || value === undefined) return true;
    const { nodes, vars } = rulePath(rules, path);
    const n = nodes[nodes.length - 1];
    if (n?.validate && !allows(n.validate, { ...env(path), ...vars[vars.length - 1] })) return false;
    return true;
  };
  /** @param {string[]} path @returns {string | null} the first invalid path below */
  const validBelow = (path) => {
    if (!validAt(path)) return joinPath(path);
    const value = getAt(next, path);
    if (!value || typeof value !== 'object') return null;
    // Only nodes with rules: below the rules tree nothing is validated.
    const { nodes } = rulePath(rules, path);
    if (!nodes[nodes.length - 1]) return null;
    for (const key of Object.keys(value)) {
      const bad = validBelow([...path, key]);
      if (bad) return bad;
    }
    return null;
  };
  for (const [path] of list) {
    for (let d = 0; d < path.length; d++) if (!validAt(path.slice(0, d))) return { ok: false, path: joinPath(path.slice(0, d)), why: 'validate' };
    const bad = validBelow(path);
    if (bad !== null) return { ok: false, path: bad, why: 'validate' };
  }
  return { ok: true, tree: next, changed: list.map(([p]) => p) };
}
