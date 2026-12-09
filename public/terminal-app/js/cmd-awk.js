/* awk: a compact interpreter for the commonly used part of the language — BEGIN/END, patterns, fields,
   NR/NF/FS/OFS, variables, arrays, printf, control flow and the usual string functions. */
'use strict';

const Awk = (function () {
  /* ---------------- lexer ---------------- */
  const KW = new Set(['BEGIN', 'END', 'if', 'else', 'while', 'for', 'do', 'in', 'next', 'exit', 'delete', 'print', 'printf', 'function', 'return', 'break', 'continue', 'getline']);
  function lex(src) {
    const toks = []; let i = 0; let prevSig = null;
    const regexAllowed = () => !prevSig || (prevSig.t === 'op' && !/^(\)|\]|\+\+|--)$/.test(prevSig.v)) || (prevSig.t === 'kw' && !/^(getline)$/.test(prevSig.v)) || prevSig.t === 'nl';
    while (i < src.length) {
      const c = src[i];
      if (c === ' ' || c === '\t' || c === '\r') { i++; continue; }
      if (c === '\\' && src[i + 1] === '\n') { i += 2; continue; }
      if (c === '#') { while (i < src.length && src[i] !== '\n') i++; continue; }
      if (c === '\n') { toks.push(prevSig = { t: 'nl' }); i++; continue; }
      if (/[0-9.]/.test(c) && (c !== '.' || /[0-9]/.test(src[i + 1] || ''))) { let j = i; while (j < src.length && /[0-9.]/.test(src[j])) j++; if (/[eE]/.test(src[j] || '') && /[0-9+-]/.test(src[j + 1] || '')) { j += 2; while (/[0-9]/.test(src[j] || '')) j++; } toks.push(prevSig = { t: 'num', v: parseFloat(src.slice(i, j)) }); i = j; continue; }
      if (c === '"') { let j = i + 1, s = ''; while (j < src.length && src[j] !== '"') { if (src[j] === '\\') { const n = src[j + 1]; s += { n: '\n', t: '\t', '"': '"', '\\': '\\', '/': '/', r: '\r', a: '\x07', b: '\b', f: '\f', v: '\v' }[n] ?? ('\\' + n); j += 2; } else s += src[j++]; } toks.push(prevSig = { t: 'str', v: s }); i = j + 1; continue; }
      if (c === '/' && regexAllowed()) { let j = i + 1, s = ''; while (j < src.length && src[j] !== '/') { if (src[j] === '\\' && src[j + 1] === '/') { s += '/'; j += 2; } else if (src[j] === '\\') { s += src[j] + (src[j + 1] || ''); j += 2; } else if (src[j] === '[') { while (j < src.length && src[j] !== ']') { s += src[j++]; } s += src[j++] || ''; } else s += src[j++]; } toks.push(prevSig = { t: 'regex', v: s }); i = j + 1; continue; }
      if (/[A-Za-z_]/.test(c)) { let j = i; while (/[A-Za-z0-9_]/.test(src[j] || '')) j++; const w = src.slice(i, j); toks.push(prevSig = KW.has(w) ? { t: 'kw', v: w } : (src[j] === '(' ? { t: 'fn', v: w } : { t: 'id', v: w })); i = j; continue; }
      const three = src.slice(i, i + 3), two = src.slice(i, i + 2);
      if (['**=', '...'].includes(three)) { toks.push(prevSig = { t: 'op', v: three }); i += 3; continue; }
      if (['&&', '||', '==', '!=', '<=', '>=', '++', '--', '+=', '-=', '*=', '/=', '%=', '^=', '!~', '>>', '**'].includes(two)) { toks.push(prevSig = { t: 'op', v: two }); i += 2; continue; }
      toks.push(prevSig = { t: 'op', v: c }); i++;
    }
    toks.push({ t: 'eof' });
    return toks;
  }

  /* ---------------- parser ---------------- */
  function parse(src) {
    const toks = lex(src); let p = 0;
    const peek = () => toks[p], next = () => toks[p++];
    const isOp = (v) => toks[p].t === 'op' && toks[p].v === v;
    const isKw = (v) => toks[p].t === 'kw' && toks[p].v === v;
    const eat = (v) => { if (isOp(v)) { p++; return true; } return false; };
    const need = (v) => { if (!eat(v)) throw new Error(`syntax error at source line: expected ${v}`); };
    const skipNl = () => { while (toks[p].t === 'nl' || isOp(';')) p++; };
    const skipNlOnly = () => { while (toks[p].t === 'nl') p++; };

    function parseProgram() {
      const items = []; const funcs = {};
      skipNl();
      while (toks[p].t !== 'eof') {
        if (isKw('function')) { p++; const name = next().v; need('('); const params = []; while (!isOp(')')) { params.push(next().v); eat(','); } need(')'); skipNlOnly(); funcs[name] = { params, body: block() }; skipNl(); continue; }
        let pattern = null, action = null, kind = 'main';
        if (isKw('BEGIN')) { p++; kind = 'begin'; }
        else if (isKw('END')) { p++; kind = 'end'; }
        else if (!isOp('{')) { pattern = expr(); if (eat(',')) { skipNlOnly(); kind = 'range'; pattern = { a: pattern, b: expr() }; } }
        if (isOp('{')) action = block();
        items.push({ kind, pattern, action });
        skipNl();
      }
      return { items, funcs };
    }
    function block() { need('{'); const body = []; skipNl(); while (!isOp('}')) { body.push(stmt()); skipNl(); } need('}'); return { t: 'block', body }; }
    function simpleEnd() { if (isOp(';') || toks[p].t === 'nl') { while (isOp(';') || toks[p].t === 'nl') p++; } else if (!isOp('}') && toks[p].t !== 'eof') throw new Error('syntax error: unexpected token'); }
    function stmt() {
      if (isOp('{')) return block();
      if (isOp(';')) { p++; return { t: 'block', body: [] }; }
      if (isKw('if')) { p++; need('('); const c = expr(); need(')'); skipNlOnly(); const th = stmt(); skipNl(); let el = null; if (isKw('else')) { p++; skipNlOnly(); el = stmt(); } return { t: 'if', c, th, el }; }
      if (isKw('while')) { p++; need('('); const c = expr(); need(')'); skipNlOnly(); return { t: 'while', c, body: stmt() }; }
      if (isKw('do')) { p++; skipNlOnly(); const body = stmt(); skipNl(); p++; need('('); const c = expr(); need(')'); simpleEnd(); return { t: 'dowhile', c, body }; }
      if (isKw('for')) {
        p++; need('(');
        if (toks[p].t === 'id' && toks[p + 1].t === 'kw' && toks[p + 1].v === 'in' && toks[p + 3] && toks[p + 3].v === ')') { const v = next().v; p++; const arr = next().v; need(')'); skipNlOnly(); return { t: 'forin', v, arr, body: stmt() }; }
        const init = isOp(';') ? null : simple(); need(';'); const c = isOp(';') ? null : expr(); need(';'); const inc = isOp(')') ? null : simple(); need(')'); skipNlOnly();
        return { t: 'for', init, c, inc, body: stmt() };
      }
      const s = simple(); simpleEnd(); return s;
    }
    function simple() {
      if (isKw('print') || isKw('printf')) {
        const isF = next().v === 'printf'; const args = [];
        if (!(isOp(';') || isOp('}') || toks[p].t === 'nl' || isOp('>') || isOp('>>') || isOp('|'))) { noGt++; do { args.push(expr()); } while (eat(',')); noGt--; }
        let redir = null; if (isOp('>') || isOp('>>') || isOp('|')) { const m = next().v; redir = { m, target: concat() }; }
        return { t: isF ? 'printf' : 'print', args, redir };
      }
      if (isKw('next')) { p++; return { t: 'next' }; }
      if (isKw('break')) { p++; return { t: 'break' }; }
      if (isKw('continue')) { p++; return { t: 'continue' }; }
      if (isKw('exit')) { p++; const e = (isOp(';') || isOp('}') || toks[p].t === 'nl') ? null : expr(); return { t: 'exit', e }; }
      if (isKw('return')) { p++; const e = (isOp(';') || isOp('}') || toks[p].t === 'nl') ? null : expr(); return { t: 'return', e }; }
      if (isKw('delete')) { p++; const name = next().v; if (eat('[')) { const idx = exprList(); need(']'); return { t: 'delete', name, idx }; } return { t: 'delete', name, idx: null }; }
      return { t: 'expr', e: expr() };
    }
    let noGt = 0, noIn = 0;
    const exprList = () => { const l = [expr()]; while (eat(',')) l.push(expr()); return l; };
    function expr() { return ternary(); }
    function ternary() { const c = orx(); if (eat('?')) { skipNlOnly(); const a = ternary(); skipNlOnly(); need(':'); skipNlOnly(); const b = ternary(); return { t: 'cond', c, a, b }; } if (isAssign()) return c; return c; }
    function isAssign() { return false; }
    function assignment() { return orx(); }
    function orx() { let l = andx(); while (isOp('||')) { p++; skipNlOnly(); l = { t: 'or', l, r: andx() }; } return l; }
    function andx() { let l = inx(); while (isOp('&&')) { p++; skipNlOnly(); l = { t: 'and', l, r: inx() }; } return l; }
    function inx() { let l = matchx(); while (isKw('in') && !noIn) { p++; const arr = next().v; l = { t: 'in', k: l, arr }; } return l; }
    function matchx() { let l = cmp(); while (isOp('~') || isOp('!~')) { const op = next().v; l = { t: 'match', neg: op === '!~', l, r: cmp() }; } return l; }
    function cmp() {
      let l = concat();
      for (;;) {
        if (isOp('<') || isOp('<=') || isOp('==') || isOp('!=') || isOp('>=') || (isOp('>') && !noGt)) { const op = next().v; l = { t: 'cmp', op, l, r: concat() }; } else break;
      }
      return l;
    }
    function startsOperand() { const k = toks[p]; return k.t === 'num' || k.t === 'str' || k.t === 'id' || k.t === 'fn' || k.t === 'regex' || (k.t === 'op' && /^(\$|\(|!|-|\+|\+\+|--)$/.test(k.v)) || (k.t === 'kw' && k.v === 'getline'); }
    function concat() { let l = add(); while (startsOperand() && !(isKw('in')) && !(toks[p].t === 'op' && (toks[p].v === '+' || toks[p].v === '-'))) { l = { t: 'cat', l, r: add() }; } return l; }
    function add() { let l = mul(); while (isOp('+') || isOp('-')) { const op = next().v; l = { t: 'bin', op, l, r: mul() }; } return l; }
    function mul() { let l = unary(); while (isOp('*') || isOp('/') || isOp('%')) { const op = next().v; l = { t: 'bin', op, l, r: unary() }; } return l; }
    function unary() { if (isOp('!')) { p++; return { t: 'not', e: unary() }; } if (isOp('-')) { p++; return { t: 'neg', e: unary() }; } if (isOp('+')) { p++; return { t: 'plus', e: unary() }; } return power(); }
    function power() { const l = postfix(); if (isOp('^') || isOp('**')) { p++; return { t: 'bin', op: '^', l, r: unary() }; } return l; }
    function postfix() {
      const e = primary();
      if (isOp('++') || isOp('--')) { const op = next().v; return { t: 'post', op, e }; }
      if (isOp('=') || /^(\+=|-=|\*=|\/=|%=|\^=)$/.test(toks[p].v || '') && toks[p].t === 'op') { if (!['var', 'idx', 'field'].includes(e.t)) return e; const op = next().v; skipNlOnly(); const r = ternary(); return { t: 'assign', op, target: e, r }; }
      return e;
    }
    function primary() {
      const k = next();
      if (k.t === 'num') return { t: 'num', v: k.v };
      if (k.t === 'str') return { t: 'str', v: k.v };
      if (k.t === 'regex') return { t: 'regex', v: k.v };
      if (k.t === 'op' && k.v === '(') { const sg = noGt; noGt = 0; const e = expr(); if (eat(',')) { const l = [e]; do { l.push(expr()); } while (eat(',')); noGt = sg; need(')'); if (isKw('in')) { p++; return { t: 'in', k: { t: 'cat', l: l[0], r: l[1] }, arr: next().v, multi: l }; } return { t: 'grp', e: l[0] }; } noGt = sg; need(')'); return { t: 'grp', e }; }
      if (k.t === 'op' && k.v === '$') { const e = incdec(); return { t: 'field', e }; }
      if (k.t === 'op' && (k.v === '++' || k.v === '--')) { const e = primary(); return { t: 'pre', op: k.v, e }; }
      if (k.t === 'kw' && k.v === 'getline') { let target = null; if (toks[p].t === 'id') target = primary(); let file = null; if (isOp('<')) { p++; file = concat(); } return { t: 'getline', target, file }; }
      if (k.t === 'fn') { need('('); const args = []; const sg = noGt; noGt = 0; while (!isOp(')')) { args.push(expr()); if (!eat(',')) break; skipNlOnly(); } noGt = sg; need(')'); return { t: 'call', name: k.v, args }; }
      if (k.t === 'id') { if (isOp('[')) { p++; const idx = exprList(); need(']'); return { t: 'idx', name: k.v, idx }; } return { t: 'var', name: k.v }; }
      throw new Error('syntax error');
    }
    function incdec() { if (isOp('++') || isOp('--')) { const op = next().v; return { t: 'pre', op, e: primary() }; } return primary(); }
    return parseProgram();
  }

  /* ---------------- runtime ---------------- */
  const numLike = (s) => typeof s === 'string' && /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/.test(s);
  const toNum = (v) => { if (typeof v === 'number') return v; if (v === undefined || v === null || v === '') return 0; const m = /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?/.exec(String(v)); return m ? parseFloat(m[0]) : 0; };
  const numStr = (n) => { if (Number.isInteger(n)) return String(n); if (!isFinite(n)) return n > 0 ? 'inf' : n < 0 ? '-inf' : 'nan'; let s = Number(n.toPrecision(6)).toString(); if (/e/.test(s)) s = Number(n.toPrecision(6)).toExponential().replace(/e\+?(-?)(\d)$/, 'e$10$2').replace(/e(-?)(\d\d)$/, 'e$1$2'); return s; };
  const toStr = (v) => (typeof v === 'number' ? numStr(v) : v === undefined || v === null ? '' : String(v));
  const truthy = (v) => (typeof v === 'number' ? v !== 0 : v !== '' && v !== undefined && v !== null && !(numLike(v) && toNum(v) === 0 && false));
  function sprintf(fmt, args) {
    let ai = 0;
    return String(fmt).replace(/%([-+ 0#]*)(\*|\d+)?(?:\.(\*|\d+))?([diouxXeEfFgGcs%])/g, (m, flags, w, pr, conv) => {
      if (conv === '%') return '%';
      let width = w === '*' ? toNum(args[ai++]) : (w ? parseInt(w, 10) : 0); const prec = pr === '*' ? toNum(args[ai++]) : (pr !== undefined ? parseInt(pr, 10) : null);
      let left = flags.includes('-'); if (width < 0) { left = true; width = -width; }
      const arg = args[ai++]; let s;
      switch (conv) {
        case 'd': case 'i': { const n = Math.trunc(toNum(arg)); s = String(Math.abs(n)); if (prec !== null) s = s.padStart(prec, '0'); s = (n < 0 ? '-' : flags.includes('+') ? '+' : flags.includes(' ') ? ' ' : '') + s; break; }
        case 'o': s = (Math.trunc(toNum(arg)) >>> 0).toString(8); break;
        case 'u': s = String(Math.trunc(toNum(arg)) >>> 0); break;
        case 'x': s = (Math.trunc(toNum(arg)) >>> 0).toString(16); if (flags.includes('#')) s = '0x' + s; break;
        case 'X': s = (Math.trunc(toNum(arg)) >>> 0).toString(16).toUpperCase(); break;
        case 'f': case 'F': { const n = toNum(arg); s = Math.abs(n).toFixed(prec === null ? 6 : prec); s = (n < 0 || Object.is(n, -0) && false ? '-' : flags.includes('+') ? '+' : flags.includes(' ') ? ' ' : '') + s; break; }
        case 'e': case 'E': { const n = toNum(arg); s = n.toExponential(prec === null ? 6 : prec).replace(/e([+-])(\d)$/, 'e$10$2'); if (flags.includes('+') && n >= 0) s = '+' + s; if (conv === 'E') s = s.toUpperCase(); break; }
        case 'g': case 'G': { const n = toNum(arg); s = Number(n.toPrecision(prec === null ? 6 : (prec || 1))).toString(); if (flags.includes('+') && n >= 0) s = '+' + s; break; }
        case 'c': { const n = typeof arg === 'number' ? arg : (numLike(arg) ? toNum(arg) : null); s = n !== null ? String.fromCharCode(n) : String(arg || '').charAt(0); break; }
        default: s = toStr(arg); if (prec !== null) s = s.slice(0, prec);
      }
      if (s.length < width) s = left ? s.padEnd(width) : (flags.includes('0') && !/[sc]/.test(conv) ? (/^[-+ ]/.test(s) ? s[0] + s.slice(1).padStart(width - 1, '0') : s.padStart(width, '0')) : s.padStart(width));
      return s;
    });
  }
  const reCache = new Map();
  const toRe = (src, flags = '') => { const k = src + '/' + flags; if (!reCache.has(k)) { let s = src.replace(/\[:alpha:\]/g, 'A-Za-z').replace(/\[:digit:\]/g, '0-9').replace(/\[:alnum:\]/g, 'A-Za-z0-9').replace(/\[:upper:\]/g, 'A-Z').replace(/\[:lower:\]/g, 'a-z').replace(/\[:space:\]/g, ' \\t\\n\\r\\f\\v').replace(/\[:punct:\]/g, '!-\\/:-@\\[-`{-~').replace(/\[:blank:\]/g, ' \\t'); try { reCache.set(k, new RegExp(s, flags)); } catch (e) { throw new Error(`awk: illegal regular expression ${src}`); } } return reCache.get(k); };

  class ExitSig { constructor(c) { this.code = c; } }
  class NextSig {} class BreakSig {} class ContSig {} class RetSig { constructor(v) { this.v = v; } }

  function run(prog, o) {
    const { vars: initVars, files, readFile, writeFile, stdinText, out, err } = o;
    const G = Object.create(null); const arrays = Object.create(null);
    Object.assign(G, { FS: ' ', OFS: ' ', ORS: '\n', RS: '\n', NR: 0, NF: 0, FNR: 0, FILENAME: '', SUBSEP: '\x1c', RSTART: 0, RLENGTH: -1, ENVIRON: undefined });
    for (const [k, v] of Object.entries(initVars || {})) G[k] = numLike(v) ? toNum(v) : v;
    let rec = '', fields = [''], rangeOn = {}, exited = null;
    const outFiles = {};
    const setRecord = (line) => { rec = line; splitRec(); };
    const splitRec = () => {
      const fs = toStr(G.FS); let f;
      if (fs === ' ') f = rec.trim() === '' ? [] : rec.trim().split(/[ \t\n]+/);
      else if (fs.length === 1 && !/[\\^$.|?*+()[\]{}]/.test(fs)) f = rec === '' ? [] : rec.split(fs);
      else if (fs === '\t') f = rec === '' ? [] : rec.split('\t');
      else f = rec === '' ? [] : rec.split(toRe(fs.length === 1 ? '\\' + fs : fs));
      fields = ['', ...f]; G.NF = f.length;
    };
    const rebuild = () => { rec = fields.slice(1, G.NF + 1).join(toStr(G.OFS)); };
    const getField = (n) => { n = Math.trunc(toNum(n)); if (n === 0) return rec; if (n < 0) throw new Error('awk: trying to access out of range field ' + n); const v = fields[n]; return v === undefined ? '' : (numLike(v) ? v : v); };
    const setField = (n, v) => { n = Math.trunc(toNum(n)); if (n === 0) { setRecord(toStr(v)); return; } while (fields.length <= n) fields.push(''); fields[n] = toStr(v); if (n > G.NF) G.NF = n; rebuild(); };
    const arr = (name, local) => { if (local && name in local && local[name] && typeof local[name] === 'object' && !Array.isArray(local[name]) === false) {} return (arrays[name] = arrays[name] || Object.create(null)); };
    const subsep = (idx, ev) => idx.map(e => toStr(ev(e))).join(toStr(G.SUBSEP));

    function exec(s, loc) {
      switch (s.t) {
        case 'block': for (const x of s.body) exec(x, loc); return;
        case 'expr': ev(s.e, loc); return;
        case 'print': { const vals = s.args.length ? s.args.map(a => ev(a, loc)) : [rec]; const text = vals.map(v => (typeof v === 'number' ? numStr(v) : toStr(v))).join(toStr(G.OFS)) + toStr(G.ORS); emit(text, s.redir, loc); return; }
        case 'printf': { const vals = s.args.map(a => ev(a, loc)); emit(sprintf(toStr(vals[0]), vals.slice(1)), s.redir, loc); return; }
        case 'if': if (truthy(ev(s.c, loc))) exec(s.th, loc); else if (s.el) exec(s.el, loc); return;
        case 'while': while (truthy(ev(s.c, loc))) { try { exec(s.body, loc); } catch (e) { if (e instanceof BreakSig) break; if (e instanceof ContSig) continue; throw e; } } return;
        case 'dowhile': do { try { exec(s.body, loc); } catch (e) { if (e instanceof BreakSig) break; if (e instanceof ContSig) continue; throw e; } } while (truthy(ev(s.c, loc))); return;
        case 'for': if (s.init) exec(s.init, loc); while (!s.c || truthy(ev(s.c, loc))) { try { exec(s.body, loc); } catch (e) { if (e instanceof BreakSig) break; if (!(e instanceof ContSig)) throw e; } if (s.inc) exec(s.inc, loc); } return;
        case 'forin': { const a = arr(s.arr, loc); for (const k of Object.keys(a)) { setVar(s.v, numLike(k) ? toNum(k) : k, loc); try { exec(s.body, loc); } catch (e) { if (e instanceof BreakSig) break; if (!(e instanceof ContSig)) throw e; } } return; }
        case 'next': throw new NextSig();
        case 'break': throw new BreakSig();
        case 'continue': throw new ContSig();
        case 'exit': throw new ExitSig(s.e ? toNum(ev(s.e, loc)) : null);
        case 'return': throw new RetSig(s.e ? ev(s.e, loc) : '');
        case 'delete': { const a = arr(s.name, loc); if (s.idx) delete a[subsep(s.idx, (e) => ev(e, loc))]; else for (const k of Object.keys(a)) delete a[k]; return; }
        default: throw new Error('awk: bad statement ' + s.t);
      }
    }
    function emit(text, redir, loc) {
      if (!redir) { out(text); return; }
      const target = toStr(ev(redir.target, loc));
      if (redir.m === '|') { (outFiles['|' + target] = outFiles['|' + target] || { pipe: true, buf: '' }).buf += text; return; }
      if (target === '/dev/stdout') { out(text); return; } if (target === '/dev/stderr') { err(text); return; }
      const f = outFiles[target] || (outFiles[target] = { buf: '', append: redir.m === '>>' });
      f.buf += text;
    }
    const setVar = (name, v, loc) => { if (loc && Object.prototype.hasOwnProperty.call(loc, name)) loc[name] = v; else { G[name] = v; if (name === 'FS' || name === 'NF') { if (name === 'NF') { const n = toNum(v); G.NF = n; while (fields.length <= n) fields.push(''); fields.length = n + 1; rebuild(); } } } };
    function ev(e, loc) {
      switch (e.t) {
        case 'num': return e.v;
        case 'str': return e.v;
        case 'regex': return toRe(e.v).test(rec) ? 1 : 0;
        case 'grp': return ev(e.e, loc);
        case 'var': { if (loc && Object.prototype.hasOwnProperty.call(loc, e.name)) return loc[e.name] === undefined ? '' : loc[e.name]; if (e.name === 'ENVIRON') return ''; const v = G[e.name]; return v === undefined ? '' : v; }
        case 'idx': { const a = arr(e.name, loc); const k = subsep(e.idx, (x) => ev(x, loc)); if (!(k in a)) a[k] = ''; return a[k]; }
        case 'field': return getField(ev(e.e, loc));
        case 'assign': {
          let v = ev(e.r, loc);
          if (e.op !== '=') { const cur = toNum(ev(e.target, loc)); const r = toNum(v); v = { '+=': cur + r, '-=': cur - r, '*=': cur * r, '/=': r === 0 ? (() => { throw new Error('awk: division by zero in /='); })() : cur / r, '%=': cur % r, '^=': Math.pow(cur, r) }[e.op]; }
          store(e.target, v, loc); return v;
        }
        case 'cond': return truthy(ev(e.c, loc)) ? ev(e.a, loc) : ev(e.b, loc);
        case 'or': return truthy(ev(e.l, loc)) || truthy(ev(e.r, loc)) ? 1 : 0;
        case 'and': return truthy(ev(e.l, loc)) && truthy(ev(e.r, loc)) ? 1 : 0;
        case 'not': return truthy(ev(e.e, loc)) ? 0 : 1;
        case 'neg': return -toNum(ev(e.e, loc));
        case 'plus': return toNum(ev(e.e, loc));
        case 'in': { const k = e.multi ? e.multi.map(x => toStr(ev(x, loc))).join(toStr(G.SUBSEP)) : toStr(ev(e.k, loc)); return k in arr(e.arr, loc) ? 1 : 0; }
        case 'match': { const l = toStr(ev(e.l, loc)); const re = e.r.t === 'regex' ? toRe(e.r.v) : toRe(toStr(ev(e.r, loc))); const m = re.test(l); return (m !== e.neg) ? 1 : 0; }
        case 'cmp': {
          const a = ev(e.l, loc), b = ev(e.r, loc);
          const an = typeof a === 'number' || (numLike(a) && (e.l.t === 'field' || e.l.t === 'var' || e.l.t === 'idx')), bn = typeof b === 'number' || (numLike(b) && (e.r.t === 'field' || e.r.t === 'var' || e.r.t === 'idx'));
          let x, y; if (an && bn) { x = toNum(a); y = toNum(b); } else { x = toStr(a); y = toStr(b); }
          const r = { '<': x < y, '<=': x <= y, '==': x === y, '!=': x !== y, '>': x > y, '>=': x >= y }[e.op]; return r ? 1 : 0;
        }
        case 'cat': return toStr(ev(e.l, loc)) + toStr(ev(e.r, loc));
        case 'bin': {
          const a = toNum(ev(e.l, loc)), b = toNum(ev(e.r, loc));
          switch (e.op) { case '+': return a + b; case '-': return a - b; case '*': return a * b; case '/': if (b === 0) throw new Error('awk: division by zero'); return a / b; case '%': if (b === 0) throw new Error('awk: division by zero in %'); return a % b; case '^': return Math.pow(a, b); }
          return 0;
        }
        case 'pre': { const n = toNum(ev(e.e, loc)) + (e.op === '++' ? 1 : -1); store(e.e, n, loc); return n; }
        case 'post': { const old = toNum(ev(e.e, loc)); store(e.e, old + (e.op === '++' ? 1 : -1), loc); return old; }
        case 'getline': { if (e.file) { const name = toStr(ev(e.file, loc)); const text = readFile(name); if (text === null) return -1; const st = (getlineFiles[name] = getlineFiles[name] || { lines: text.split('\n').slice(0, text.endsWith('\n') ? -1 : undefined), i: 0 }); if (st.i >= st.lines.length) return 0; const line = st.lines[st.i++]; if (e.target) store(e.target, line, loc); else { setRecord(line); G.NR++; } return 1; } return 0; }
        case 'call': return call(e, loc);
        default: throw new Error('awk: bad expression ' + e.t);
      }
    }
    const getlineFiles = {};
    function store(t, v, loc) {
      if (t.t === 'var') setVar(t.name, v, loc);
      else if (t.t === 'idx') arr(t.name, loc)[subsep(t.idx, (x) => ev(x, loc))] = v;
      else if (t.t === 'field') setField(ev(t.e, loc), v);
      else if (t.t === 'grp') store(t.e, v, loc);
    }
    function call(e, loc) {
      const A = e.args; const a = (i) => (A[i] !== undefined ? ev(A[i], loc) : undefined);
      const rx = (i) => (A[i].t === 'regex' ? toRe(A[i].v) : toRe(toStr(ev(A[i], loc))));
      switch (e.name) {
        case 'length': { if (!A.length) return rec.length; if (A[0].t === 'var' && (arrays[A[0].name] && !(loc && A[0].name in loc))) return Object.keys(arrays[A[0].name]).length; return toStr(a(0)).length; }
        case 'substr': { const s = toStr(a(0)); let m = Math.round(toNum(a(1))); let n = A[2] !== undefined ? Math.round(toNum(a(2))) : Infinity; if (m < 1) { n += m - 1; m = 1; } if (n <= 0) return ''; return s.substr(m - 1, n === Infinity ? undefined : n); }
        case 'index': return toStr(a(0)).indexOf(toStr(a(1))) + 1;
        case 'split': {
          const s = toStr(a(0)); const name = A[1].name; const sep = A[2] !== undefined ? (A[2].t === 'regex' ? A[2].v : toStr(a(2))) : toStr(G.FS);
          const dst = arr(name, loc); for (const k of Object.keys(dst)) delete dst[k];
          let parts; if (s === '') parts = []; else if (sep === ' ') parts = s.trim().split(/[ \t\n]+/); else if (sep.length === 1 && !/[\\^$.|?*+()[\]{}]/.test(sep)) parts = s.split(sep); else parts = s.split(toRe(sep));
          parts.forEach((p, i) => { dst[i + 1] = p; }); return parts.length;
        }
        case 'sub': case 'gsub': {
          const re = A[0].t === 'regex' ? toRe(A[0].v, e.name === 'gsub' ? 'g' : '') : toRe(toStr(a(0)), e.name === 'gsub' ? 'g' : '');
          const repl = toStr(a(1)).replace(/\\&/g, '\u0001').replace(/&/g, '$&').replace(/\u0001/g, '&'); const target = A[2] || { t: 'field', e: { t: 'num', v: 0 } };
          const cur = toStr(ev(target, loc)); let n = 0; const res = cur.replace(re, (...m) => { n++; const mm = m[0]; return repl.replace(/\$&/g, mm); });
          if (n) store(target, res, loc); return n;
        }
        case 'match': { const s = toStr(a(0)); const m = rx(1).exec(s); if (!m) { G.RSTART = 0; G.RLENGTH = -1; return 0; } G.RSTART = m.index + 1; G.RLENGTH = m[0].length; return m.index + 1; }
        case 'sprintf': { const vals = A.map((x) => ev(x, loc)); return sprintf(toStr(vals[0]), vals.slice(1)); }
        case 'tolower': return toStr(a(0)).toLowerCase();
        case 'toupper': return toStr(a(0)).toUpperCase();
        case 'int': return Math.trunc(toNum(a(0)));
        case 'sqrt': return Math.sqrt(toNum(a(0)));
        case 'exp': return Math.exp(toNum(a(0)));
        case 'log': return Math.log(toNum(a(0)));
        case 'sin': return Math.sin(toNum(a(0)));
        case 'cos': return Math.cos(toNum(a(0)));
        case 'atan2': return Math.atan2(toNum(a(0)), toNum(a(1)));
        case 'rand': return Math.random();
        case 'srand': return 0;
        case 'system': return 0;
        case 'close': return 0;
        case 'fflush': return 0;
        default: {
          const fn = prog.funcs[e.name]; if (!fn) throw new Error(`awk: calling undefined function ${e.name}`);
          const l = Object.create(null); fn.params.forEach((p, i) => { const arg = A[i]; if (arg && arg.t === 'var' && (arrays[arg.name] && !(loc && arg.name in loc))) { l[p] = undefined; arrays[p + '@' + e.name] = arrays[arg.name]; } else l[p] = arg !== undefined ? ev(arg, loc) : undefined; });
          try { exec(fn.body, l); } catch (x) { if (x instanceof RetSig) return x.v; throw x; } return '';
        }
      }
    }

    const begins = prog.items.filter(i => i.kind === 'begin'), ends = prog.items.filter(i => i.kind === 'end'), mains = prog.items.filter(i => i.kind === 'main' || i.kind === 'range');
    let code = 0;
    const flush = () => { for (const [name, f] of Object.entries(outFiles)) { if (f.pipe) o.pipe(name.slice(1), f.buf); else writeFile(name, f.buf, f.append || f.written); f.written = true; f.buf = ''; } };
    try {
      try { for (const b of begins) exec(b.action, null); } catch (x) { if (!(x instanceof ExitSig)) throw x; exited = x; }
      if (!exited && (mains.length || ends.length)) {
        const sources = files.length ? files : [null];
        outer: for (const f of sources) {
          let text;
          if (f === null || f === '-') text = stdinText; else { text = readFile(f); if (text === null) { err(`awk: cannot open "${f}" (No such file or directory)\n`); code = 2; continue; } }
          G.FILENAME = f === null ? '' : f; G.FNR = 0;
          const rs = toStr(G.RS);
          const recs = rs === '\n' ? text.split('\n') : rs === '' ? text.split(/\n\n+/) : text.split(rs);
          if (recs.length && recs[recs.length - 1] === '') recs.pop();
          for (const line of recs) {
            G.NR++; G.FNR++; setRecord(line);
            try {
              mains.forEach((it, idx) => {
                let hit;
                if (it.kind === 'range') { const key = idx; if (!rangeOn[key]) { if (truthy(ev(it.pattern.a, null))) { rangeOn[key] = true; hit = true; if (truthy(ev(it.pattern.b, null))) rangeOn[key] = false; } else hit = false; } else { hit = true; if (truthy(ev(it.pattern.b, null))) rangeOn[key] = false; } }
                else hit = it.pattern === null ? true : truthy(ev(it.pattern, null));
                if (hit) { if (it.action) exec(it.action, null); else { out(rec + toStr(G.ORS)); } }
              });
            } catch (x) { if (x instanceof NextSig) continue; if (x instanceof ExitSig) { exited = x; break outer; } throw x; }
          }
        }
      }
      try { if (!(exited && exited.code === null && false)) for (const en of ends) exec(en.action, null); } catch (x) { if (!(x instanceof ExitSig)) throw x; exited = x; }
    } finally { flush(); }
    if (exited && exited.code !== null) code = exited.code;
    return code;
  }
  return { parse, run };
})();
window.Awk = Awk;

register('awk', async (ctx, args) => {
  const P = (f) => ctx.fs.norm(f, ctx.cwd, ctx.env.HOME);
  let fsep = null, progText = null, progFile = null; const vars = {}; const rest = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '-F') fsep = args[++i]; else if (a.startsWith('-F') && a.length > 2) fsep = a.slice(2);
    else if (a === '-v') { const kv = args[++i] || ''; const eq = kv.indexOf('='); vars[kv.slice(0, eq)] = kv.slice(eq + 1).replace(/\\t/g, '\t').replace(/\\n/g, '\n'); }
    else if (a.startsWith('-v') && a.length > 2) { const kv = a.slice(2); const eq = kv.indexOf('='); vars[kv.slice(0, eq)] = kv.slice(eq + 1); }
    else if (a === '-f') progFile = args[++i];
    else if (a === '--version' || a === '-V') { ctx.out('GNU Awk 5.1.0, API: 3.0\n'); return 0; }
    else if (a === '--') { rest.push(...args.slice(i + 1)); break; }
    else if (/^-[a-zA-Z-]/.test(a) && progText === null && !rest.length) continue;
    else rest.push(a);
  }
  if (progFile) {
    const nd = ctx.fs.lookup(P(progFile));
    if (!nd || nd.type !== 'file') { ctx.err(`awk: fatal: can't open source file \`${progFile}' for reading: No such file or directory\n`); return 2; }
    progText = nd.content;
  } else {
    if (!rest.length) { ctx.err("Usage: awk [POSIX or GNU style options] -f progfile [--] file ...\nUsage: awk [POSIX or GNU style options] [--] 'program' file ...\n"); return 2; }
    progText = rest.shift();
  }
  let prog;
  try { prog = Awk.parse(progText); } catch (e) { ctx.err(`awk: ${progText.length > 40 ? progText.slice(0, 40) + '...' : progText}\nawk: ^ ${e.message}\n`); return 2; }
  if (fsep !== null) vars.FS = fsep === 't' ? '\t' : fsep.replace(/\\t/g, '\t');
  const files = rest.filter(f => !/^[A-Za-z_]\w*=/.test(f));
  for (const f of rest) { const m = /^([A-Za-z_]\w*)=(.*)$/.exec(f); if (m) vars[m[1]] = m[2]; }
  let ferr = 0;
  const readFile = (name) => {
    if (name === '/dev/stdin') return ctx.stdin;
    const abs = P(name); const nd = ctx.fs.lookup(abs);
    if (!nd) return null;
    if (nd.type === 'dir') { ctx.err(`awk: warning: command line argument \`${name}' is a directory: skipped\n`); return ''; }
    if (!ctx.fs.canTraverse(abs.split('/').slice(0, -1).join('/') || '/', ctx.user) || !ctx.fs.can(nd, 'r', ctx.user)) { ctx.err(`awk: fatal: cannot open file \`${name}' for reading: Permission denied\n`); ferr = 2; return ''; }
    return nd.content || '';
  };
  const writeFile = (name, text, append) => {
    const abs = P(name); const nd = ctx.fs.lookup(abs); const info = ctx.fs.parentOf(abs);
    if (!info || (nd ? !ctx.fs.can(nd, 'w', ctx.user) : !ctx.fs.can(info.parent, 'w', ctx.user))) { ctx.err(`awk: fatal: can't redirect to \`${name}' (Permission denied)\n`); ferr = 2; return; }
    if (nd) { nd.content = (append ? nd.content : '') + text; nd.mtime = Date.now(); } else ctx.fs.writeFile(abs, text, { owner: ctx.user, group: ctx.fs.primaryGroupOf(ctx.user) });
  };
  let stdinText = ctx.stdin || '';
  if (!stdinText && !files.length && ctx.shell.stdinFrames.length === 0 && ctx.term && ctx.term.readAllInput && !ctx.noTerminalStdin && (prog.items.some(i => i.kind !== 'begin'))) stdinText = await ctx.term.readAllInput();
  try {
    const code = Awk.run(prog, { vars, files, readFile, writeFile, stdinText, out: (s) => ctx.out(s), err: (s) => ctx.err(s), pipe: (cmd, text) => { ctx.out(text); } });
    return ferr || code;
  } catch (e) { ctx.err(`awk: ${String(e.message).replace(/^awk: /, '')}\n`); return 2; }
}, "awk - pattern scanning and text processing\n\nUsage: awk 'PATTERN { ACTION }' [FILE...]\n  awk '{ print $1, $3 }' file            print columns 1 and 3 ($0 = whole line, NF = number of fields, NR = line number)\n  awk -F: '{ print $1 }' /etc/passwd     -F sets the field separator\n  awk '/error/' file                     only lines matching a pattern\n  awk '$3 > 100 { n++ } END { print n }' file     count, then report at the end\n  awk 'BEGIN { print \"start\" }'          runs before any input\n  awk -v name=Lily 'BEGIN { print \"Hi \" name }'\n");
