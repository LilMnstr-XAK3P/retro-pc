/* A compact Python 3 interpreter — enough of the language for a beginner scripting lab: variables,
   arithmetic/strings, lists/dicts, if/while/for, def/return, try/except/finally, with-open, a handful of
   builtins and string/list/dict methods, and two simulated networking modules (socket, ftplib) that talk
   to the lab's own simulated hosts (Net.portOpen / REMOTE_HOSTS) instead of the real network. */
'use strict';

const Py = (function () {
  /* ---------------- tokenizing into logical (indent, tokens) lines ---------------- */
  const KEYWORDS = new Set(['False', 'None', 'True', 'and', 'as', 'assert', 'break', 'class', 'continue',
    'def', 'del', 'elif', 'else', 'except', 'finally', 'for', 'from', 'global', 'if', 'import', 'in', 'is',
    'lambda', 'nonlocal', 'not', 'or', 'pass', 'raise', 'return', 'try', 'while', 'with', 'yield']);

  function splitLogicalLines(src) {
    src = src.replace(/\r\n/g, '\n');
    const lines = []; // { indent, text, lineno }
    let i = 0, n = src.length, lineno = 1;
    while (i < n) {
      const lineStart = i, startLineno = lineno;
      let j = i; while (j < n && (src[j] === ' ' || src[j] === '\t')) j++;
      const indent = j - i;
      let buf = ''; let depth = 0; let started = false; let blank = true;
      for (;;) {
        if (j >= n) { i = j; break; }
        const c = src[j];
        if (c === '\n') {
          lineno++;
          if (depth > 0) { buf += ' '; j++; i = j; continue; }
          i = j + 1; break;
        }
        if (c === '#' ) { // comment to end of physical line
          while (j < n && src[j] !== '\n') j++;
          continue;
        }
        if (c === '\\' && src[j + 1] === '\n') { lineno++; j += 2; buf += ' '; continue; }
        if (c === "'" || c === '"') {
          const triple = src.slice(j, j + 3) === c + c + c;
          const quote = triple ? c + c + c : c;
          const start = j; j += quote.length;
          while (j < n && src.slice(j, j + quote.length) !== quote) {
            if (src[j] === '\\') j += 2; else { if (src[j] === '\n') lineno++; j++; }
          }
          j = Math.min(j + quote.length, n);
          buf += src.slice(start, j); blank = false; started = true; continue;
        }
        if ('([{'.includes(c)) depth++; else if (')]}'.includes(c)) depth = Math.max(0, depth - 1);
        if (c !== ' ' && c !== '\t') { blank = false; started = true; }
        buf += c; j++;
      }
      if (started && !blank) lines.push({ indent, text: buf, lineno: startLineno });
    }
    return lines;
  }

  function lexExpr(text, lineno) {
    const toks = []; let i = 0; const n = text.length;
    const peek2 = () => text.slice(i, i + 2), peek3 = () => text.slice(i, i + 3);
    while (i < n) {
      const c = text[i];
      if (c === ' ' || c === '\t') { i++; continue; }
      if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(text[i + 1] || ''))) {
        const m = /^(\d+\.\d*|\.\d+|\d+)([eE][-+]?\d+)?[jJ]?/.exec(text.slice(i));
        toks.push({ t: 'num', v: parseFloat(m[0]) }); i += m[0].length; continue;
      }
      if (/[A-Za-z_]/.test(c)) {
        const m = /^[A-Za-z_]\w*/.exec(text.slice(i));
        const prefix = m[0].toLowerCase();
        if (/^(f|r|rb|br|b|fr|rf)$/.test(prefix) && (text[i + m[0].length] === '"' || text[i + m[0].length] === "'")) { i += m[0].length; const s = readString(); toks.push({ t: 'str', v: s.v, f: /f/.test(prefix), raw: /r/.test(prefix), bytes: /b/.test(prefix) }); continue; }
        toks.push(KEYWORDS.has(m[0]) ? { t: 'kw', v: m[0] } : { t: 'id', v: m[0] });
        i += m[0].length; continue;
      }
      if (c === "'" || c === '"') { const s = readString(); toks.push({ t: 'str', v: s.v }); continue; }
      const three = peek3();
      if (['**=', '//=', '<<=', '>>=', '...'].includes(three)) { toks.push({ t: 'op', v: three }); i += 3; continue; }
      const two = peek2();
      if (['**', '//', '==', '!=', '<=', '>=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '->', ':='].includes(two)) { toks.push({ t: 'op', v: two }); i += 2; continue; }
      if ('()[]{}:,.+-*/%<>=!&|^~;@'.includes(c)) { toks.push({ t: 'op', v: c }); i++; continue; }
      throw new PyError('SyntaxError', `invalid character ${JSON.stringify(c)} (line ${lineno})`);
      function readString() {
        const c0 = text[i];
        const triple = text.slice(i, i + 3) === c0 + c0 + c0;
        const quote = triple ? c0 + c0 + c0 : c0;
        i += quote.length; let s = '';
        while (i < n && text.slice(i, i + quote.length) !== quote) {
          if (text[i] === '\\') {
            const esc = text[i + 1];
            const map = { n: '\n', t: '\t', r: '\r', '\\': '\\', "'": "'", '"': '"', '0': '\0', a: '\x07', b: '\b', f: '\f', v: '\v' };
            if (map[esc] !== undefined) { s += map[esc]; i += 2; } else if (esc === 'x') { s += String.fromCharCode(parseInt(text.slice(i + 2, i + 4), 16) || 0); i += 4; } else { s += text[i] + esc; i += 2; }
          } else s += text[i++];
        }
        i += quote.length;
        return { v: s };
      }
    }
    toks.push({ t: 'eof' });
    return toks;
  }

  class PyError extends Error {
    constructor(type, message, args) { super(message); this.pyType = type; this.pyArgs = args === undefined ? [message] : args; }
  }
  const EXC_PARENTS = {
    OSError: 'Exception', IOError: 'OSError', ConnectionError: 'OSError', ConnectionRefusedError: 'ConnectionError',
    ConnectionResetError: 'ConnectionError', TimeoutError: 'OSError', FileNotFoundError: 'OSError',
    ValueError: 'Exception', TypeError: 'Exception', KeyError: 'Exception', IndexError: 'Exception',
    ZeroDivisionError: 'ArithmeticError', ArithmeticError: 'Exception', AttributeError: 'Exception',
    NameError: 'Exception', StopIteration: 'Exception', RuntimeError: 'Exception', NotImplementedError: 'RuntimeError',
    SyntaxError: 'Exception', IndentationError: 'SyntaxError', AssertionError: 'Exception', EOFError: 'Exception',
    ImportError: 'Exception', ModuleNotFoundError: 'ImportError',
    KeyboardInterrupt: 'BaseException', SystemExit: 'BaseException', Exception: 'BaseException', BaseException: null,
    'ftplib.error_perm': 'ftplib.Error', 'ftplib.error_temp': 'ftplib.Error', 'ftplib.Error': 'Exception',
    'socket.timeout': 'OSError', 'socket.error': 'OSError', 'socket.gaierror': 'OSError',
  };
  function isInstance(type, want) {
    if (want === 'BaseException') return true;
    let t = type;
    while (t) { if (t === want) return true; t = EXC_PARENTS[t]; }
    return false;
  }

  /* -------- expression parser (operates on one logical line's token array) -------- */
  class ExprP {
    constructor(toks) { this.toks = toks; this.pos = 0; }
    cur() { return this.toks[this.pos]; }
    next() { const t = this.toks[this.pos]; this.pos++; return t; }
    atEof() { return this.cur().t === 'eof' || (this.cur().t === 'op' && this.cur().v === ';'); }
    isOp(v) { return this.cur().t === 'op' && this.cur().v === v; }
    isKw(v) { return this.cur().t === 'kw' && this.cur().v === v; }
    expectOp(v) { if (!this.isOp(v)) throw new PyError('SyntaxError', `expected '${v}', got ${JSON.stringify(this.cur())}`); this.next(); }
    id() { if (this.cur().t !== 'id') throw new PyError('SyntaxError', `expected a name, got ${JSON.stringify(this.cur())}`); return this.next().v; }
    dotted() { let s = this.id(); while (this.isOp('.')) { this.next(); s += '.' + this.id(); } return s; }
    exprList(opts) {
      const first = this.expr(opts);
      if (!this.isOp(',')) return first;
      const items = [first];
      while (this.isOp(',')) { this.next(); if (this.atEof() || this.isOp('=') || this.isOp(')') || this.isOp(']') || this.isOp('}') || this.isKw('in')) break; items.push(this.expr(opts)); }
      return { t: 'tuple', items };
    }
    expr(opts) { return this.ternary(opts); }
    ternary(opts) {
      const v = this.orx(opts);
      if (this.isKw('if')) { this.next(); const cond = this.orx(opts); if (!this.isKw('else')) throw new PyError('SyntaxError', "expected 'else'"); this.next(); const elseV = this.ternary(opts); return { t: 'ifexp', cond, a: v, b: elseV }; }
      return v;
    }
    orx(opts) { let l = this.andx(opts); while (this.isKw('or')) { this.next(); l = { t: 'or', l, r: this.andx(opts) }; } return l; }
    andx(opts) { let l = this.notx(opts); while (this.isKw('and')) { this.next(); l = { t: 'and', l, r: this.notx(opts) }; } return l; }
    notx(opts) { if (this.isKw('not')) { this.next(); return { t: 'not', e: this.notx(opts) }; } return this.cmp(opts); }
    cmp(opts) {
      const base = this.addx(opts);
      if (opts && opts.forTarget) return base;   // an assignment/for target is a plain name/attr/index chain, never a comparison
      const ops = [];
      for (;;) {
        let op = null;
        if (this.cur().t === 'op' && ['==', '!=', '<', '>', '<=', '>='].includes(this.cur().v)) op = this.next().v;
        else if (this.isKw('in')) { this.next(); op = 'in'; }
        else if (this.isKw('not') && this.toks[this.pos + 1] && this.toks[this.pos + 1].t === 'kw' && this.toks[this.pos + 1].v === 'in') { this.next(); this.next(); op = 'not in'; }
        else if (this.isKw('is')) { this.next(); if (this.isKw('not')) { this.next(); op = 'is not'; } else op = 'is'; }
        else break;
        const r = this.addx(opts); ops.push({ op, r });
      }
      if (!ops.length) return base;
      return { t: 'cmpchain', first: { base, ops } };
    }
    addx(opts) { let l = this.mulx(opts); while (this.cur().t === 'op' && (this.cur().v === '+' || this.cur().v === '-')) { const op = this.next().v; l = { t: 'bin', op, l, r: this.mulx(opts) }; } return l; }
    mulx(opts) { let l = this.unary(opts); while (this.cur().t === 'op' && ['*', '/', '//', '%'].includes(this.cur().v)) { const op = this.next().v; l = { t: 'bin', op, l, r: this.unary(opts) }; } return l; }
    unary(opts) { if (this.isOp('-')) { this.next(); return { t: 'neg', e: this.unary(opts) }; } if (this.isOp('+')) { this.next(); return this.unary(opts); } if (this.isOp('~')) { this.next(); return { t: 'bnot', e: this.unary(opts) }; } return this.powx(opts); }
    powx(opts) { const b = this.postfix(opts); if (this.isOp('**')) { this.next(); return { t: 'bin', op: '**', l: b, r: this.unary(opts) }; } return b; }
    postfix(opts) {
      let e = this.primary(opts);
      for (;;) {
        if (this.isOp('.')) { this.next(); const name = this.id(); e = { t: 'attr', obj: e, name }; continue; }
        if (this.isOp('(')) { this.next(); const args = [], kwargs = {}; while (!this.isOp(')')) { if (this.cur().t === 'id' && this.toks[this.pos + 1] && this.toks[this.pos + 1].t === 'op' && this.toks[this.pos + 1].v === '=' && !(this.toks[this.pos + 2] && this.toks[this.pos + 2].v === '=')) { const kn = this.id(); this.next(); kwargs[kn] = this.expr(); } else args.push(this.expr()); if (this.isOp(',')) { this.next(); continue; } break; } this.expectOp(')'); e = { t: 'call', fn: e, args, kwargs }; continue; }
        if (this.isOp('[')) { this.next(); let lo = null, hi = null, step = null, slice = false; if (!this.isOp(':')) lo = this.expr(); if (this.isOp(':')) { slice = true; this.next(); if (!this.isOp(':') && !this.isOp(']')) hi = this.expr(); if (this.isOp(':')) { this.next(); if (!this.isOp(']')) step = this.expr(); } } this.expectOp(']'); e = slice ? { t: 'slice', obj: e, lo, hi, step } : { t: 'index', obj: e, idx: lo }; continue; }
        break;
      }
      return e;
    }
    primary(opts) {
      const t = this.cur();
      if (t.t === 'num') { this.next(); return { t: 'num', v: t.v }; }
      if (t.t === 'str') { this.next(); let node = { t: 'str', v: t.v, f: !!t.f }; while (this.cur().t === 'str') { const n2 = this.next(); node = { t: 'strcat', l: node, r: { t: 'str', v: n2.v, f: !!n2.f } }; } return node; }
      if (t.t === 'kw' && t.v === 'True') { this.next(); return { t: 'bool', v: true }; }
      if (t.t === 'kw' && t.v === 'False') { this.next(); return { t: 'bool', v: false }; }
      if (t.t === 'kw' && t.v === 'None') { this.next(); return { t: 'none' }; }
      if (t.t === 'kw' && t.v === 'lambda') { this.next(); const params = []; while (!this.isOp(':')) { params.push({ name: this.id() }); if (this.isOp(',')) { this.next(); continue; } break; } this.expectOp(':'); const body = this.expr(); return { t: 'lambda', params, body }; }
      if (this.isOp('(')) { this.next(); if (this.isOp(')')) { this.next(); return { t: 'tuple', items: [] }; } const first = this.expr(); if (this.isOp(',')) { const items = [first]; while (this.isOp(',')) { this.next(); if (this.isOp(')')) break; items.push(this.expr()); } this.expectOp(')'); return { t: 'tuple', items }; } this.expectOp(')'); return { t: 'paren', e: first }; }
      if (this.isOp('[')) { this.next(); const items = []; while (!this.isOp(']')) { items.push(this.expr()); if (this.isOp(',')) { this.next(); continue; } break; } this.expectOp(']'); return { t: 'list', items }; }
      if (this.isOp('{')) { this.next(); const pairs = []; let isSet = false; while (!this.isOp('}')) { const k = this.expr(); if (this.isOp(':')) { this.next(); const v = this.expr(); pairs.push({ k, v }); } else { isSet = true; pairs.push({ k }); } if (this.isOp(',')) { this.next(); continue; } break; } this.expectOp('}'); return { t: isSet ? 'set' : 'dict', pairs }; }
      if (t.t === 'id') { this.next(); return { t: 'name', name: t.v }; }
      if (t.t === 'kw' && t.v === 'yield') { this.next(); return this.atEof() ? { t: 'none' } : this.expr(); }
      throw new PyError('SyntaxError', `invalid syntax: unexpected ${JSON.stringify(t)}`);
    }
  }

  /* ---------------- statement parser ---------------- */
  function parseProgram(src) {
    const logical = splitLogicalLines(src);
    const lexed = logical.map(l => ({ indent: l.indent, toks: lexExpr(l.text, l.lineno), lineno: l.lineno, text: l.text }));
    let p = 0;
    const atEnd = () => p >= lexed.length;
    const curIndent = () => (atEnd() ? -1 : lexed[p].indent);

    function parseBlock(indent) {
      const stmts = [];
      while (!atEnd() && lexed[p].indent === indent) stmts.push(...parseLogicalLine(indent));
      return { t: 'block', body: stmts };
    }
    function expectDeeper(indent, kw) {
      if (atEnd() || lexed[p].indent <= indent) throw new PyError('IndentationError', `expected an indented block after '${kw}' (line ${lexed[p - 1] ? lexed[p - 1].lineno : '?'})`);
    }
    function parseSuite(indent, kw) {
      // suite on the same logical line after ':' -> parseInlineStmts already consumed; else nested block
      expectDeeper(indent, kw);
      return parseBlock(lexed[p].indent);
    }

    // returns an array of statements (a simple line may hold several ';'-separated statements)
    function parseLogicalLine(indent) {
      const toks = lexed[p].toks; const lineno = lexed[p].lineno;
      const e = new ExprP(toks, lineno);
      if (e.isKw('if')) return [parseIf(indent)];
      if (e.isKw('while')) return [parseWhile(indent)];
      if (e.isKw('for')) return [parseFor(indent)];
      if (e.isKw('def')) return [parseDef(indent)];
      if (e.isKw('try')) return [parseTry(indent)];
      if (e.isKw('with')) return [parseWith(indent)];
      if (e.isKw('class')) { p++; while (!atEnd() && lexed[p].indent > indent) p++; return [{ t: 'pass' }]; }
      p++;
      return parseSimpleStmts(e, lineno);
    }
    function parseSimpleStmts(e, lineno) {
      const out = [];
      for (;;) {
        out.push(parseSimpleStmt(e, lineno));
        if (e.isOp(';')) { e.next(); if (e.atEof()) break; continue; }
        break;
      }
      return out;
    }
    function parseSimpleStmt(e, lineno) {
      if (e.isKw('pass')) { e.next(); return { t: 'pass' }; }
      if (e.isKw('break')) { e.next(); return { t: 'break' }; }
      if (e.isKw('continue')) { e.next(); return { t: 'continue' }; }
      if (e.isKw('return')) { e.next(); const val = e.atEof() || e.isOp(';') ? null : e.exprList(); return { t: 'return', val }; }
      if (e.isKw('raise')) { e.next(); const val = e.atEof() || e.isOp(';') ? null : e.expr(); return { t: 'raise', val, lineno }; }
      if (e.isKw('global') || e.isKw('nonlocal')) { e.next(); while (!e.atEof() && !e.isOp(';')) e.next(); return { t: 'pass' }; }
      if (e.isKw('import')) { e.next(); const names = []; for (;;) { const name = e.dotted(); let alias = name.split('.')[0]; if (e.isKw('as')) { e.next(); alias = e.id(); } names.push({ name, alias }); if (e.isOp(',')) { e.next(); continue; } break; } return { t: 'import', names }; }
      if (e.isKw('from')) { e.next(); const mod = e.dotted(); if (e.isKw('import')) e.next(); const names = []; for (;;) { const name = e.id(); let alias = name; if (e.isKw('as')) { e.next(); alias = e.id(); } names.push({ name, alias }); if (e.isOp(',')) { e.next(); continue; } break; } return { t: 'fromimport', mod, names }; }
      if (e.isKw('del')) { e.next(); const target = e.expr(); return { t: 'del', target }; }
      if (e.isKw('assert')) { e.next(); const cond = e.expr(); let msg = null; if (e.isOp(',')) { e.next(); msg = e.expr(); } return { t: 'assert', cond, msg, lineno }; }
      // assignment / expression statement
      const start = e.pos;
      const target = e.exprList({ forTarget: true });
      if (e.isOp('=') && !e.isOp('==')) {
        const chain = [target]; e.next();
        let val = e.exprList({ forTarget: true });
        while (e.isOp('=')) { chain.push(val); e.next(); val = e.exprList({ forTarget: true }); }
        return { t: 'assign', targets: chain, val, lineno };
      }
      const augs = ['+=', '-=', '*=', '/=', '//=', '%=', '**=', '&=', '|=', '^=', '<<=', '>>='];
      if (e.cur().t === 'op' && augs.includes(e.cur().v)) { const op = e.cur().v; e.next(); const val = e.expr(); return { t: 'augassign', target, op, val, lineno }; }
      e.pos = start; const val = e.exprList();
      return { t: 'exprstmt', val, lineno };
    }
    function parseColonInline(e, indent, kw) {
      // after the ':' — either simple statements on the same line, or a nested block
      if (e.atEof()) return parseSuite(indent, kw);
      return { t: 'block', body: parseSimpleStmts(e, lexed[p - 1] ? lexed[p - 1].lineno : 0) };
    }
    function parseIf(indent) {
      const branches = []; let elseBody = null;
      for (;;) {
        const toks = lexed[p].toks; const e = new ExprP(toks, lexed[p].lineno); p++;
        e.next(); const cond = e.expr(); e.expectOp(':');
        const body = parseColonInline(e, indent, 'if');
        branches.push({ cond, body });
        if (!atEnd() && lexed[p].indent === indent && new ExprP(lexed[p].toks).isKw('elif')) continue;
        break;
      }
      if (!atEnd() && lexed[p].indent === indent && new ExprP(lexed[p].toks).isKw('else')) {
        const e = new ExprP(lexed[p].toks); p++; e.next(); e.expectOp(':');
        elseBody = parseColonInline(e, indent, 'else');
      }
      return { t: 'if', branches, elseBody };
    }
    function parseWhile(indent) {
      const e = new ExprP(lexed[p].toks); p++; e.next(); const cond = e.expr(); e.expectOp(':');
      const body = parseColonInline(e, indent, 'while');
      let elseBody = null;
      if (!atEnd() && lexed[p].indent === indent && new ExprP(lexed[p].toks).isKw('else')) { const e2 = new ExprP(lexed[p].toks); p++; e2.next(); e2.expectOp(':'); elseBody = parseColonInline(e2, indent, 'else'); }
      return { t: 'while', cond, body, elseBody };
    }
    function parseFor(indent) {
      const e = new ExprP(lexed[p].toks); p++; e.next();
      const target = e.exprList({ forTarget: true }); if (!e.isKw('in')) throw new PyError('SyntaxError', "expected 'in'"); e.next();
      const iter = e.exprList(); e.expectOp(':');
      const body = parseColonInline(e, indent, 'for');
      let elseBody = null;
      if (!atEnd() && lexed[p].indent === indent && new ExprP(lexed[p].toks).isKw('else')) { const e2 = new ExprP(lexed[p].toks); p++; e2.next(); e2.expectOp(':'); elseBody = parseColonInline(e2, indent, 'else'); }
      return { t: 'for', target, iter, body, elseBody };
    }
    function parseDef(indent) {
      const e = new ExprP(lexed[p].toks); const lineno = lexed[p].lineno; p++; e.next();
      const name = e.id(); e.expectOp('(');
      const params = []; let starIdx = -1;
      while (!e.isOp(')')) {
        let star = e.isOp('*'); if (star) e.next();
        const pname = e.id(); let def = undefined;
        if (e.isOp('=')) { e.next(); def = e.expr(); }
        params.push({ name: pname, def, star }); if (star) starIdx = params.length - 1;
        if (e.isOp(',')) { e.next(); continue; } break;
      }
      e.expectOp(')');
      if (e.isOp('->')) { e.next(); e.expr(); }
      e.expectOp(':');
      const body = parseColonInline(e, indent, 'def');
      return { t: 'def', name, params, body, lineno };
    }
    function parseTry(indent) {
      const e0 = new ExprP(lexed[p].toks); p++; e0.next(); e0.expectOp(':');
      const body = parseColonInline(e0, indent, 'try');
      const handlers = []; let elseBody = null, finallyBody = null;
      while (!atEnd() && lexed[p].indent === indent && new ExprP(lexed[p].toks).isKw('except')) {
        const e = new ExprP(lexed[p].toks); p++; e.next();
        let types = null, asName = null;
        if (!e.isOp(':')) {
          types = [e.expr()];
          if (types[0].t === 'tuple') types = types[0].items;
          if (e.isKw('as')) { e.next(); asName = e.id(); }
        }
        e.expectOp(':');
        const hbody = parseColonInline(e, indent, 'except');
        handlers.push({ types, asName, body: hbody });
      }
      if (!atEnd() && lexed[p].indent === indent && new ExprP(lexed[p].toks).isKw('else')) { const e = new ExprP(lexed[p].toks); p++; e.next(); e.expectOp(':'); elseBody = parseColonInline(e, indent, 'else'); }
      if (!atEnd() && lexed[p].indent === indent && new ExprP(lexed[p].toks).isKw('finally')) { const e = new ExprP(lexed[p].toks); p++; e.next(); e.expectOp(':'); finallyBody = parseColonInline(e, indent, 'finally'); }
      return { t: 'try', body, handlers, elseBody, finallyBody };
    }
    function parseWith(indent) {
      const e = new ExprP(lexed[p].toks); p++; e.next();
      const items = [];
      for (;;) {
        const val = e.expr(); let asName = null;
        if (e.isKw('as')) { e.next(); asName = e.id(); }
        items.push({ val, asName });
        if (e.isOp(',')) { e.next(); continue; } break;
      }
      e.expectOp(':');
      const body = parseColonInline(e, indent, 'with');
      return { t: 'with', items, body };
    }

    const body = parseBlock(0);
    if (!atEnd()) throw new PyError('IndentationError', `unexpected indent at line ${lexed[p].lineno}`);
    return body;
  }

  /* ---------------- runtime values ---------------- */
  class PyBytes { constructor(s) { this.s = s; } }
  class PyFile {
    constructor(lines, mode, writer) { this.lines = lines; this.i = 0; this.mode = mode; this.writer = writer; this.closed = false; }
  }
  class PyFunc { constructor(def, closure, boundSelf) { this.def = def; this.closure = closure; this.boundSelf = boundSelf; } }
  class PySocket {
    constructor(sh) { this.sh = sh; this.peer = null; this.listening = false; this.bound = null; this.closed = false; this.timeout = null; }
  }
  class PyFTP {
    constructor(sh, host, port) { this.sh = sh; this.host = host; this.port = port || 21; this.loggedIn = false; }
  }
  const pyRepr = (v) => pyStr(v, true);
  function pyStr(v, repr) {
    if (v === undefined || v === null) return 'None';
    if (v instanceof PyBytes) return `b'${v.s.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t').replace(/[\x00-\x08\x0b-\x1f\x7f-\xff]/g, c => '\\x' + c.charCodeAt(0).toString(16).padStart(2, '0'))}'`;
    if (typeof v === 'boolean') return v ? 'True' : 'False';
    if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(v);
    if (typeof v === 'string') return repr ? `'${v.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'` : v;
    if (Array.isArray(v)) return '[' + v.map(pyRepr).join(', ') + ']';
    if (v instanceof Map) return '{' + [...v.entries()].map(([k, val]) => `${pyRepr(k)}: ${pyRepr(val)}`).join(', ') + '}';
    if (v instanceof Set) return '{' + [...v].map(pyRepr).join(', ') + '}';
    if (v && v.__tuple__) return '(' + v.items.map(pyRepr).join(', ') + (v.items.length === 1 ? ',' : '') + ')';
    if (v instanceof PyFunc) return `<function ${v.def.name} at 0x7f0000000000>`;
    if (v instanceof PyError) {
      if (repr) return `${v.pyType}(${v.pyArgs.map(pyRepr).join(', ')})`;
      if (!v.pyArgs.length) return '';
      if (v.pyArgs.length === 1) return pyStr(v.pyArgs[0], false);
      return pyRepr(tuple(v.pyArgs));
    }
    if (v instanceof PyFile) return `<_io.TextIOWrapper>`;
    return String(v);
  }
  function truthy(v) {
    if (v === undefined || v === null) return false;
    if (typeof v === 'boolean') return v;
    if (typeof v === 'number') return v !== 0;
    if (typeof v === 'string') return v.length > 0;
    if (Array.isArray(v)) return v.length > 0;
    if (v instanceof Map || v instanceof Set) return v.size > 0;
    if (v && v.__tuple__) return v.items.length > 0;
    return true;
  }
  const tuple = (items) => ({ __tuple__: true, items });
  function pyEq(a, b) {
    if (a instanceof PyBytes && b instanceof PyBytes) return a.s === b.s;
    if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => pyEq(x, b[i]));
    if (a && a.__tuple__ && b && b.__tuple__) return pyEq(a.items, b.items);
    if (a instanceof Map && b instanceof Map) { if (a.size !== b.size) return false; for (const [k, v] of a) if (!b.has(k) || !pyEq(v, b.get(k))) return false; return true; }
    return a === b;
  }

  class BreakSig {} class ContinueSig {} class ReturnSig { constructor(v) { this.v = v; } }
  class PyRaise { constructor(err) { this.err = err; } }

  function run(src, opts) {
    const { argv, stdin, out, err, readFile, writeFile, listFiles, shell } = opts;
    const G = Object.create(null);
    const out_ = (s) => out(s);
    let stdinLines = (stdin || '').split('\n'); if (stdinLines.length && stdinLines[stdinLines.length - 1] === '') stdinLines.pop();
    let stdinPos = 0;
    let exitCode = 0;

    function newScope(parent) { return { vars: Object.create(null), parent }; }
    function lookup(scope, name) { let s = scope; while (s) { if (name in s.vars) return s; s = s.parent; } return null; }
    function getVar(scope, name) {
      const s = lookup(scope, name); if (s) return s.vars[name];
      if (name in G) return G[name];
      if (BUILTINS[name] !== undefined) return BUILTINS[name];
      throw new PyError('NameError', `name '${name}' is not defined`);
    }
    function setVar(scope, name, val) { const s = lookup(scope, name); if (s) s.vars[name] = val; else scope.vars[name] = val; }
    function setGlobal(name, val) { G[name] = val; }

    const MODULES = {
      socket: {
        socket: (args) => new PySocket(shell), AF_INET: 2, SOCK_STREAM: 1, SOL_SOCKET: 1, SO_REUSEADDR: 2,
        timeout: 'socket.timeout', error: 'socket.error', gaierror: 'socket.gaierror',
        gethostname: () => shell.env.HOSTNAME, gethostbyname: (h) => { const r = Net.resolve(shell, h); if (!r) throw new PyError('socket.gaierror', `[Errno -2] Name or service not known`); return r.ip; },
      },
      ftplib: { FTP: (args) => { const s = new PyFTP(shell, args[0], args[1]); ftpConnect(s); return s; }, error_perm: 'ftplib.error_perm', error_temp: 'ftplib.error_temp', all_errors: 'ftplib.Error' },
      sys: { get argv() { return argv.map(a => a); }, exit: (args) => { throw new ExitSig(args.length ? args[0] : 0); }, stdout: { write: (s) => out_(String(s)) }, stderr: { write: (s) => err(String(s)) }, version: '3.11.2 (main)', platform: 'linux' },
      time: { sleep: () => {}, time: () => Date.now() / 1000, ctime: () => new Date().toString() },
      os: { getcwd: () => shell.cwd, path: { exists: (args) => readFile(args[0]) !== null, join: (args) => args.join('/').replace(/\/+/g, '/') }, environ: Object.fromEntries(Object.entries(shell.env)) },
      math: { pi: Math.PI, e: Math.E, sqrt: (a) => Math.sqrt(a[0]), floor: (a) => Math.floor(a[0]), ceil: (a) => Math.ceil(a[0]), pow: (a) => Math.pow(a[0], a[1]) },
      random: { randint: (a) => Math.floor(Math.random() * (a[1] - a[0] + 1)) + a[0], random: () => Math.random(), choice: (a) => a[0][Math.floor(Math.random() * a[0].length)] },
      json: { dumps: (a) => JSON.stringify(jsVal(a[0])), loads: (a) => pyVal(JSON.parse(a[0])) },
    };
    function jsVal(v) { if (v instanceof Map) return Object.fromEntries([...v].map(([k, val]) => [k, jsVal(val)])); if (Array.isArray(v)) return v.map(jsVal); if (v && v.__tuple__) return v.items.map(jsVal); return v; }
    function pyVal(v) { if (Array.isArray(v)) return v.map(pyVal); if (v && typeof v === 'object') return new Map(Object.entries(v).map(([k, val]) => [k, pyVal(val)])); return v; }

    function ftpConnect(s) {
      const r = s.host && Net.validIp(s.host) ? { ip: s.host } : Net.resolve(shell, s.host);
      if (!r) throw new PyError('socket.gaierror', '[Errno -2] Name or service not known');
      const res = Net.portOpen(shell, r.ip, s.port);
      if (!res.open) throw new PyError('ConnectionRefusedError', `[Errno 111] Connection refused`);
      if (res.name !== 'ftp') throw new PyError('ConnectionRefusedError', `[Errno 111] Connection refused`);
      s.users = res.users || {};
      s.welcome = res.banner || '220 Service ready\r\n';
    }

    // bound methods for builtin object types (strings, lists, dicts, sockets, ftp, files) — called as obj.method(args)
    function method(obj, name) {
      if (typeof obj === 'string') return strMethod(obj, name);
      if (Array.isArray(obj)) return listMethod(obj, name);
      if (obj instanceof Map) return dictMethod(obj, name);
      if (obj instanceof Set) return setMethod(obj, name);
      if (obj instanceof PyBytes) return bytesMethod(obj, name);
      if (obj instanceof PySocket) return socketMethod(obj, name);
      if (obj instanceof PyFTP) return ftpMethod(obj, name);
      if (obj instanceof PyFile) return fileMethod(obj, name);
      if (obj instanceof PyError) { if (name === 'args') return tuple(obj.pyArgs); return undefined; }
      return undefined;
    }
    function strMethod(s, name) {
      switch (name) {
        case 'strip': return (a) => (a && a.length ? stripChars(s, a[0], true, true) : s.replace(/^\s+|\s+$/g, ''));
        case 'lstrip': return (a) => (a && a.length ? stripChars(s, a[0], true, false) : s.replace(/^\s+/, ''));
        case 'rstrip': return (a) => (a && a.length ? stripChars(s, a[0], false, true) : s.replace(/\s+$/, ''));
        case 'split': return (a) => { if (!a || !a.length || a[0] === undefined) return s.split(/\s+/).filter(Boolean); const sep = a[0]; const max = a[1] !== undefined ? a[1] : -1; return max < 0 ? s.split(sep) : s.split(sep).reduce((acc, part, i) => { if (acc.length > max) acc[acc.length - 1] += sep + part; else acc.push(part); return acc; }, []); };
        case 'splitlines': return () => s.split(/\n/).filter((l, i, arr) => !(i === arr.length - 1 && l === ''));
        case 'rsplit': return (a) => { const sep = a && a[0]; return sep ? s.split(sep) : s.split(/\s+/).filter(Boolean); };
        case 'join': return (a) => toArray(a[0]).map(x => toPyStr(x)).join(s);
        case 'upper': return () => s.toUpperCase();
        case 'lower': return () => s.toLowerCase();
        case 'title': return () => s.replace(/\w\S*/g, (t) => t[0].toUpperCase() + t.slice(1).toLowerCase());
        case 'capitalize': return () => s ? s[0].toUpperCase() + s.slice(1).toLowerCase() : s;
        case 'replace': return (a) => s.split(a[0]).join(a[1]);
        case 'startswith': return (a) => s.startsWith(a[0]);
        case 'endswith': return (a) => s.endsWith(a[0]);
        case 'find': return (a) => s.indexOf(a[0]);
        case 'rfind': return (a) => s.lastIndexOf(a[0]);
        case 'index': return (a) => { const i = s.indexOf(a[0]); if (i === -1) throw new PyError('ValueError', 'substring not found'); return i; };
        case 'count': return (a) => (s.match(new RegExp(a[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) || []).length;
        case 'format': return (a, kw) => s.replace(/\{(\w*)\}/g, (m, k) => (k === '' ? toPyStr(a.shift()) : (kw && k in kw ? toPyStr(kw[k]) : toPyStr(a[+k]))));
        case 'isdigit': return () => /^\d+$/.test(s);
        case 'isalpha': return () => /^[A-Za-z]+$/.test(s);
        case 'isalnum': return () => /^[A-Za-z0-9]+$/.test(s);
        case 'isspace': return () => /^\s+$/.test(s);
        case 'isupper': return () => s === s.toUpperCase() && s !== s.toLowerCase();
        case 'islower': return () => s === s.toLowerCase() && s !== s.toUpperCase();
        case 'zfill': return (a) => s.padStart(a[0], '0');
        case 'ljust': return (a) => s.padEnd(a[0], a[1] || ' ');
        case 'rjust': return (a) => s.padStart(a[0], a[1] || ' ');
        case 'center': return (a) => { const w = a[0], fill = a[1] || ' '; const total = Math.max(0, w - s.length); const left = Math.floor(total / 2); return fill.repeat(left) + s + fill.repeat(total - left); };
        case 'encode': return () => new PyBytes(s);
        case 'swapcase': return () => [...s].map(c => c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase()).join('');
        default: throw new PyError('AttributeError', `'str' object has no attribute '${name}'`);
      }
    }
    function stripChars(s, chars, left, right) { const set = new Set([...chars]); let a = 0, b = s.length; if (left) while (a < b && set.has(s[a])) a++; if (right) while (b > a && set.has(s[b - 1])) b--; return s.slice(a, b); }
    function bytesMethod(b, name) {
      switch (name) {
        case 'decode': return () => b.s;
        case 'strip': return (a) => new PyBytes(strMethod(b.s, 'strip')(a));
        case 'split': return (a) => strMethod(b.s, 'split')(a).map(x => new PyBytes(x));
        default: throw new PyError('AttributeError', `'bytes' object has no attribute '${name}'`);
      }
    }
    function listMethod(l, name) {
      switch (name) {
        case 'append': return (a) => { l.push(a[0]); };
        case 'extend': return (a) => { l.push(...toArray(a[0])); };
        case 'insert': return (a) => { l.splice(a[0], 0, a[1]); };
        case 'pop': return (a) => { const i = a && a.length ? (a[0] < 0 ? l.length + a[0] : a[0]) : l.length - 1; if (i < 0 || i >= l.length) throw new PyError('IndexError', 'pop index out of range'); return l.splice(i, 1)[0]; };
        case 'remove': return (a) => { const i = l.findIndex(x => pyEq(x, a[0])); if (i === -1) throw new PyError('ValueError', 'list.remove(x): x not in list'); l.splice(i, 1); };
        case 'clear': return () => { l.length = 0; };
        case 'reverse': return () => { l.reverse(); };
        case 'sort': return (a, kw) => { const rev = kw && kw.reverse; const key = kw && kw.key; l.sort((x, y) => { const xv = key ? callValue(key, [x]) : x, yv = key ? callValue(key, [y]) : y; return xv < yv ? -1 : xv > yv ? 1 : 0; }); if (rev) l.reverse(); };
        case 'index': return (a) => { const i = l.findIndex(x => pyEq(x, a[0])); if (i === -1) throw new PyError('ValueError', `${pyRepr(a[0])} is not in list`); return i; };
        case 'count': return (a) => l.filter(x => pyEq(x, a[0])).length;
        case 'copy': return () => l.slice();
        default: throw new PyError('AttributeError', `'list' object has no attribute '${name}'`);
      }
    }
    function setMethod(st, name) {
      switch (name) {
        case 'add': return (a) => { st.add(a[0]); };
        case 'remove': return (a) => { if (!st.has(a[0])) throw new PyError('KeyError', pyRepr(a[0])); st.delete(a[0]); };
        case 'discard': return (a) => { st.delete(a[0]); };
        case 'union': return (a) => new Set([...st, ...toArray(a[0])]);
        case 'copy': return () => new Set(st);
        default: throw new PyError('AttributeError', `'set' object has no attribute '${name}'`);
      }
    }
    function dictMethod(d, name) {
      switch (name) {
        case 'get': return (a) => d.has(a[0]) ? d.get(a[0]) : (a.length > 1 ? a[1] : undefined);
        case 'keys': return () => [...d.keys()];
        case 'values': return () => [...d.values()];
        case 'items': return () => [...d.entries()].map(([k, v]) => tuple([k, v]));
        case 'pop': return (a) => { if (!d.has(a[0])) { if (a.length > 1) return a[1]; throw new PyError('KeyError', pyRepr(a[0])); } const v = d.get(a[0]); d.delete(a[0]); return v; };
        case 'update': return (a) => { const src = a[0]; if (src instanceof Map) for (const [k, v] of src) d.set(k, v); };
        case 'setdefault': return (a) => { if (!d.has(a[0])) d.set(a[0], a.length > 1 ? a[1] : undefined); return d.get(a[0]); };
        case 'copy': return () => new Map(d);
        default: throw new PyError('AttributeError', `'dict' object has no attribute '${name}'`);
      }
    }
    function socketMethod(s, name) {
      switch (name) {
        case 'connect': return (a) => {
          const [host, port] = (a[0] && a[0].__tuple__) ? a[0].items : a[0];
          const r = Net.validIp(host) ? { ip: host } : Net.resolve(shell, host);
          if (!r) throw new PyError('socket.gaierror', '[Errno -2] Name or service not known');
          const res = Net.portOpen(shell, r.ip, port);
          if (!res.open) throw new PyError('ConnectionRefusedError', `[Errno 111] Connection refused`);
          s.peer = { ip: r.ip, port, name: res.name, banner: res.banner };
        };
        case 'connect_ex': return (a) => { try { socketMethod(s, 'connect')(a); return 0; } catch (e) { return 111; } };
        case 'send': case 'sendall': return (a) => { s.sent = (s.sent || []); s.sent.push(a[0]); return (a[0] instanceof PyBytes ? a[0].s : String(a[0])).length; };
        case 'recv': return () => {
          if (s.inbox) return s.inbox.length ? (s.inbox.shift() || new PyBytes('')) : new PyBytes('');
          if (!s.peer) throw new PyError('OSError', '[Errno 107] Transport endpoint is not connected');
          return new PyBytes(s.peer.banner || '');
        };
        case 'close': return () => { s.closed = true; };
        case 'settimeout': return (a) => { s.timeout = a[0]; };
        case 'bind': return (a) => { const [ip, port] = (a[0] && a[0].__tuple__) ? a[0].items : a[0]; s.bound = { ip, port }; };
        case 'listen': return () => { s.listening = true; };
        case 'accept': return () => { // simulate one already-waiting inbound connection, as the lab's `curl` would produce
          const addr = (Net.reach(shell, '192.168.50.254').ok ? '192.168.50.254' : '127.0.0.1');
          const conn = new PySocket(shell); conn.peer = { ip: addr, port: 40000 + Math.floor(Math.random() * 20000) };
          conn.inbox = [new PyBytes(`GET / HTTP/1.1\r\nHost: ${s.bound ? s.bound.ip : '0.0.0.0'}:${s.bound ? s.bound.port : 0}\r\nUser-Agent: curl/7.81.0\r\nAccept: */*\r\n\r\n`), null];
          conn.recvInbox = () => conn.inbox.length ? conn.inbox.shift() : new PyBytes('');
          return tuple([conn, tuple([addr, conn.peer.port])]);
        };
        case 'setsockopt': return () => {};
        default: throw new PyError('AttributeError', `'socket' object has no attribute '${name}'`);
      }
    }
    function ftpMethod(s, name) {
      switch (name) {
        case 'login': return (a) => {
          const user = a.length ? a[0] : 'anonymous', pass = a.length > 1 ? a[1] : '';
          if (user === 'anonymous' || (s.users[user] !== undefined && s.users[user] === pass)) { s.loggedIn = true; return '230 Login successful.'; }
          throw new PyError('ftplib.error_perm', '530 Login incorrect.');
        };
        case 'getwelcome': return () => s.welcome;
        case 'quit': case 'close': return () => {};
        case 'cwd': return () => { if (!s.loggedIn) throw new PyError('ftplib.error_perm', '530 Please login with USER and PASS.'); return '250 Directory successfully changed.'; };
        case 'retrlines': return () => { throw new PyError('ftplib.error_perm', '550 Failed to open file.'); };
        default: throw new PyError('AttributeError', `'FTP' object has no attribute '${name}'`);
      }
    }
    function fileMethod(f, name) {
      switch (name) {
        case 'read': return () => f.lines.slice(f.i).join('\n') + (f.lines.length ? '\n' : '');
        case 'readline': return () => (f.i < f.lines.length ? f.lines[f.i++] + '\n' : '');
        case 'readlines': return () => f.lines.slice(f.i).map(l => l + '\n');
        case 'write': return (a) => { if (f.writer) f.writer(toPyStr(a[0])); return toPyStr(a[0]).length; };
        case 'close': return () => { f.closed = true; };
        default: throw new PyError('AttributeError', `'file' object has no attribute '${name}'`);
      }
    }
    function toArray(v) {
      if (Array.isArray(v)) return v;
      if (typeof v === 'string') return [...v];
      if (v && v.__tuple__) return v.items;
      if (v instanceof Map) return [...v.keys()];
      if (v instanceof Set) return [...v];
      if (v instanceof PyFile) return v.lines.slice(v.i).map(l => l + '\n');
      if (v && v.__range__) { const out = []; for (let i = v.start; v.step > 0 ? i < v.stop : i > v.stop; i += v.step) out.push(i); return out; }
      throw new PyError('TypeError', `'${typeName(v)}' object is not iterable`);
    }
    function typeName(v) {
      if (v === undefined || v === null) return 'NoneType';
      if (typeof v === 'boolean') return 'bool';
      if (typeof v === 'number') return Number.isInteger(v) ? 'int' : 'float';
      if (typeof v === 'string') return 'str';
      if (Array.isArray(v)) return 'list';
      if (v instanceof Map) return 'dict';
      if (v instanceof Set) return 'set';
      if (v && v.__tuple__) return 'tuple';
      if (v instanceof PyBytes) return 'bytes';
      if (v instanceof PySocket) return 'socket';
      if (v instanceof PyFTP) return 'FTP';
      if (v instanceof PyFunc) return 'function';
      if (v instanceof PyError) return v.pyType;
      return typeof v;
    }
    function toPyStr(v) { return pyStr(v, false); }

    const BUILTINS = {
      print: (args, kw) => { const sep = kw && kw.sep !== undefined ? kw.sep : ' '; const end = kw && kw.end !== undefined ? kw.end : '\n'; out_(args.map(toPyStr).join(sep) + end); },
      input: (args) => { if (args.length) out_(toPyStr(args[0])); const line = stdinLines[stdinPos]; stdinPos++; if (line === undefined) throw new PyError('EOFError', 'EOF when reading a line'); return line; },
      len: (args) => { const v = args[0]; if (typeof v === 'string') return [...v].length; if (Array.isArray(v)) return v.length; if (v instanceof Map || v instanceof Set) return v.size; if (v && v.__tuple__) return v.items.length; if (v instanceof PyBytes) return v.s.length; throw new PyError('TypeError', `object of type '${typeName(v)}' has no len()`); },
      range: (args) => { let start = 0, stop, step = 1; if (args.length === 1) stop = args[0]; else { start = args[0]; stop = args[1]; if (args.length > 2) step = args[2]; } return { __range__: true, start, stop, step }; },
      str: (args) => (args.length ? toPyStr(args[0]) : ''),
      repr: (args) => pyRepr(args[0]),
      int: (args) => { if (!args.length) return 0; const v = args[0]; if (typeof v === 'string') { const n = parseInt(v.trim(), args.length > 1 ? args[1] : 10); if (isNaN(n)) throw new PyError('ValueError', `invalid literal for int() with base 10: ${pyRepr(v)}`); return n; } return Math.trunc(v); },
      float: (args) => { if (!args.length) return 0.0; const v = args[0]; if (typeof v === 'string') { const n = parseFloat(v.trim()); if (isNaN(n)) throw new PyError('ValueError', `could not convert string to float: ${pyRepr(v)}`); return n; } return +v; },
      bool: (args) => (args.length ? truthy(args[0]) : false),
      list: (args) => (args.length ? toArray(args[0]).slice() : []),
      tuple: (args) => tuple(args.length ? toArray(args[0]).slice() : []),
      dict: (args) => (args.length ? new Map(toArray(args[0]).map(x => x.__tuple__ ? x.items : x)) : new Map()),
      set: (args) => new Set(args.length ? toArray(args[0]) : []),
      sorted: (args, kw) => { const arr = toArray(args[0]).slice(); const key = kw && kw.key; const rev = kw && kw.reverse; arr.sort((a, b) => { const av = key ? callValue(key, [a]) : a, bv = key ? callValue(key, [b]) : b; return av < bv ? -1 : av > bv ? 1 : 0; }); if (rev) arr.reverse(); return arr; },
      reversed: (args) => toArray(args[0]).slice().reverse(),
      enumerate: (args) => toArray(args[0]).map((v, i) => tuple([i + (args[1] || 0), v])),
      zip: (args) => { const arrs = args.map(toArray); const n = Math.min(...arrs.map(a => a.length)); const out = []; for (let i = 0; i < n; i++) out.push(tuple(arrs.map(a => a[i]))); return out; },
      map: (args) => toArray(args[1]).map(v => callValue(args[0], [v])),
      filter: (args) => toArray(args[1]).filter(v => truthy(args[0] === null || args[0] === undefined ? v : callValue(args[0], [v]))),
      sum: (args) => toArray(args[0]).reduce((a, b) => a + b, args.length > 1 ? args[1] : 0),
      max: (args) => { const arr = args.length === 1 ? toArray(args[0]) : args; if (!arr.length) throw new PyError('ValueError', 'max() arg is an empty sequence'); return arr.reduce((a, b) => (b > a ? b : a)); },
      min: (args) => { const arr = args.length === 1 ? toArray(args[0]) : args; if (!arr.length) throw new PyError('ValueError', 'min() arg is an empty sequence'); return arr.reduce((a, b) => (b < a ? b : a)); },
      abs: (args) => Math.abs(args[0]),
      round: (args) => { const n = args[1] || 0; const f = Math.pow(10, n); return Math.round(args[0] * f) / f; },
      type: (args) => typeName(args[0]),
      isinstance: (args) => typeName(args[0]) === args[1] || (args[1] === 'Exception' && args[0] instanceof PyError),
      ord: (args) => args[0].charCodeAt(0),
      chr: (args) => String.fromCharCode(args[0]),
      format: (args) => toPyStr(args[0]),
      all: (args) => toArray(args[0]).every(truthy),
      any: (args) => toArray(args[0]).some(truthy),
      hex: (args) => '0x' + args[0].toString(16),
      bin: (args) => '0b' + args[0].toString(2),
      open: (args) => {
        const path = args[0]; const mode = args.length > 1 ? args[1] : 'r';
        if (/^[wa]/.test(mode)) {
          let buf = mode[0] === 'a' ? (readFile(path) || '') : '';
          const f = new PyFile([], mode, (s) => { buf += s; writeFile(path, buf, false); });
          return f;
        }
        const text = readFile(path);
        if (text === null) throw new PyError('FileNotFoundError', `[Errno 2] No such file or directory: ${pyRepr(path)}`);
        const lines = text.split('\n'); if (lines.length && lines[lines.length - 1] === '') lines.pop();
        return new PyFile(lines, mode, null);
      },
      exit: (args) => { throw new ExitSig(args.length ? args[0] : 0); },
      help: () => { out_('No help available in this lab.\n'); },
      vars: () => new Map(),
      Exception: 'Exception', ValueError: 'ValueError', TypeError: 'TypeError', KeyError: 'KeyError', IndexError: 'IndexError',
      ZeroDivisionError: 'ZeroDivisionError', FileNotFoundError: 'FileNotFoundError', OSError: 'OSError', RuntimeError: 'RuntimeError',
      ConnectionRefusedError: 'ConnectionRefusedError', TimeoutError: 'TimeoutError', NameError: 'NameError', AttributeError: 'AttributeError',
      StopIteration: 'StopIteration', KeyboardInterrupt: 'KeyboardInterrupt', AssertionError: 'AssertionError',
      ModuleNotFoundError: 'ModuleNotFoundError', EOFError: 'EOFError', IOError: 'IOError', ArithmeticError: 'ArithmeticError',
      ConnectionError: 'ConnectionError', ConnectionResetError: 'ConnectionResetError', NotImplementedError: 'NotImplementedError',
      SyntaxError: 'SyntaxError', IndentationError: 'IndentationError', __name__: '__main__',
    };
    class ExitSig { constructor(code) { this.code = code; } }

    function callValue(fn, args, kwargs) {
      kwargs = kwargs || {};
      if (typeof fn === 'function') return fn(args, kwargs);
      if (fn instanceof PyFunc) return callFunc(fn, args, kwargs);
      if (typeof fn === 'string') { // a module function reference resolved lazily, or an exception type name used as a constructor
        if (EXC_PARENTS[fn] !== undefined || fn in BUILTINS) return raiseCtor(fn, args);
      }
      if (fn && fn.__module_fn__) return fn.__module_fn__(args, kwargs);
      throw new PyError('TypeError', `'${typeName(fn)}' object is not callable`);
    }
    function raiseCtor(type, args) { return new PyError(type, args.length ? args.map(toPyStr).join(', ') : type, args); }
    function callFunc(fn, args, kwargs) {
      const scope = newScope(fn.closure); scope.func = true;
      const params = fn.def.params; let ai = 0;
      for (const p of params) {
        if (p.star) { scope.vars[p.name] = args.slice(ai); ai = args.length; continue; }
        if (kwargs[p.name] !== undefined) scope.vars[p.name] = kwargs[p.name];
        else if (ai < args.length) scope.vars[p.name] = args[ai++];
        else if (p.def !== undefined) scope.vars[p.name] = evalExpr(p.def, fn.closure);
        else throw new PyError('TypeError', `${fn.def.name}() missing required argument: '${p.name}'`);
      }
      if (fn.def.body.t === 'expr') return evalExpr(fn.def.body.e, scope); // lambda
      try { execBlock(fn.def.body, scope); } catch (e) { if (e instanceof ReturnSig) return e.v; throw e; }
      return undefined;
    }

    function evalExpr(node, scope) {
      switch (node.t) {
        case 'num': return node.v;
        case 'bool': return node.v;
        case 'none': return undefined;
        case 'str': return node.f ? evalFString(node.v, scope) : node.v;
        case 'strcat': { const l = evalExpr(node.l, scope), r = evalExpr(node.r, scope); return toPyStr(l) + toPyStr(r); }
        case 'name': return getVar(scope, node.name);
        case 'paren': return evalExpr(node.e, scope);
        case 'tuple': return tuple(node.items.map(it => evalExpr(it, scope)));
        case 'list': return node.items.map(it => evalExpr(it, scope));
        case 'set': return new Set(node.pairs.map(pr => evalExpr(pr.k, scope)));
        case 'dict': return new Map(node.pairs.map(pr => [evalExpr(pr.k, scope), evalExpr(pr.v, scope)]));
        case 'lambda': return new PyFunc({ name: '<lambda>', params: node.params, body: node.body.t === 'expr' ? node.body : { t: 'expr', e: node.body } }, scope);
        case 'ifexp': return truthy(evalExpr(node.cond, scope)) ? evalExpr(node.a, scope) : evalExpr(node.b, scope);
        case 'or': { const l = evalExpr(node.l, scope); return truthy(l) ? l : evalExpr(node.r, scope); }
        case 'and': { const l = evalExpr(node.l, scope); return truthy(l) ? evalExpr(node.r, scope) : l; }
        case 'not': return !truthy(evalExpr(node.e, scope));
        case 'neg': return -evalExpr(node.e, scope);
        case 'bnot': return ~evalExpr(node.e, scope);
        case 'bin': return evalBin(node.op, evalExpr(node.l, scope), evalExpr(node.r, scope));
        case 'cmpchain': return evalCmpChain(node.first, scope);
        case 'attr': return evalAttr(evalExpr(node.obj, scope), node.name, node.obj);
        case 'index': return evalIndex(evalExpr(node.obj, scope), evalExpr(node.idx, scope));
        case 'slice': return evalSlice(evalExpr(node.obj, scope), node, scope);
        case 'call': return evalCall(node, scope);
        default: throw new PyError('SyntaxError', `cannot evaluate ${node.t}`);
      }
    }
    function evalFString(raw, scope) {
      let out = ''; let i = 0;
      while (i < raw.length) {
        const c = raw[i];
        if (c === '{' && raw[i + 1] === '{') { out += '{'; i += 2; continue; }
        if (c === '}' && raw[i + 1] === '}') { out += '}'; i += 2; continue; }
        if (c === '{') { let depth = 1, j = i + 1; while (j < raw.length && depth > 0) { if (raw[j] === '{') depth++; else if (raw[j] === '}') depth--; if (depth > 0) j++; } let inner = raw.slice(i + 1, j); let spec = ''; const bang = inner.indexOf('!'); const colon = inner.indexOf(':'); if (colon >= 0) { spec = inner.slice(colon + 1); inner = inner.slice(0, colon); } const toks = lexExpr(inner, 0); const ep = new ExprP(toks); const v = evalExpr(ep.expr(), scope); out += fmtSpec(v, spec); i = j + 1; continue; }
        out += c; i++;
      }
      return out;
    }
    function fmtSpec(v, spec) {
      if (!spec) return toPyStr(v);
      const m = /^(?:[<>^]?)?(\d+)?(?:\.(\d+))?([fd%])?$/.exec(spec);
      if (!m) return toPyStr(v);
      let s = typeof v === 'number' ? (m[3] === 'f' ? v.toFixed(m[2] !== undefined ? +m[2] : 6) : m[3] === '%' ? (v * 100).toFixed(m[2] !== undefined ? +m[2] : 0) + '%' : String(v)) : toPyStr(v);
      if (m[1]) s = s.padStart(+m[1]);
      return s;
    }
    function evalBin(op, l, r) {
      if (op === '+' ) { if (Array.isArray(l) && Array.isArray(r)) return l.concat(r); if (l && l.__tuple__ && r && r.__tuple__) return tuple(l.items.concat(r.items)); if (typeof l === 'string' || typeof r === 'string') { if (typeof l !== 'string' && typeof l !== 'number') throw new PyError('TypeError', `can only concatenate str (not "${typeName(l)}") to str`); if (typeof r !== 'string' && typeof r !== 'number') throw new PyError('TypeError', `can only concatenate str (not "${typeName(r)}") to str`); if (typeof l === 'string' && typeof r === 'string') return l + r; throw new PyError('TypeError', `unsupported operand type(s) for +: '${typeName(l)}' and '${typeName(r)}'`); } return l + r; }
      if (op === '-') return l - r;
      if (op === '*') { if (typeof l === 'string' && typeof r === 'number') return l.repeat(Math.max(0, r)); if (Array.isArray(l) && typeof r === 'number') { let out = []; for (let i = 0; i < r; i++) out = out.concat(l); return out; } return l * r; }
      if (op === '/') { if (r === 0) throw new PyError('ZeroDivisionError', 'division by zero'); return l / r; }
      if (op === '//') { if (r === 0) throw new PyError('ZeroDivisionError', 'integer division or modulo by zero'); return Math.floor(l / r); }
      if (op === '%') { if (typeof l === 'string') return pyPercentFormat(l, r); if (r === 0) throw new PyError('ZeroDivisionError', 'integer division or modulo by zero'); return ((l % r) + r) % r; }
      if (op === '**') return Math.pow(l, r);
      return 0;
    }
    function pyPercentFormat(fmt, args) {
      const list = (args && args.__tuple__) ? args.items : [args];
      let i = 0;
      return fmt.replace(/%([sdif%])/g, (m, c) => (c === '%' ? '%' : toPyStr(list[i++])));
    }
    function evalCmpChain(chain, scope) {
      let left = evalExpr(chain.base, scope);
      for (const { op, r } of chain.ops) {
        const right = evalExpr(r, scope);
        let ok;
        switch (op) {
          case '==': ok = pyEq(left, right); break;
          case '!=': ok = !pyEq(left, right); break;
          case '<': ok = left < right; break; case '>': ok = left > right; break;
          case '<=': ok = left <= right; break; case '>=': ok = left >= right; break;
          case 'in': ok = pyIn(left, right); break; case 'not in': ok = !pyIn(left, right); break;
          case 'is': ok = (left === right) || (left === undefined && right === undefined); break;
          case 'is not': ok = !((left === right) || (left === undefined && right === undefined)); break;
          default: ok = false;
        }
        if (!ok) return false;
        left = right;
      }
      return true;
    }
    function pyIn(needle, hay) {
      if (typeof hay === 'string') return hay.includes(toPyStr(needle));
      if (Array.isArray(hay)) return hay.some(x => pyEq(x, needle));
      if (hay instanceof Map) return hay.has(needle);
      if (hay instanceof Set) return hay.has(needle);
      if (hay && hay.__tuple__) return hay.items.some(x => pyEq(x, needle));
      throw new PyError('TypeError', `argument of type '${typeName(hay)}' is not iterable`);
    }
    function evalAttr(obj, name, objNode) {
      if (typeof obj === 'string' && EXC_PARENTS[obj + '.' + name] !== undefined) return obj + '.' + name; // module.ExceptionType
      if (obj && obj.__module__) { const m = obj.__module__; if (m[name] !== undefined) return typeof m[name] === 'function' ? { __module_fn__: (args, kw) => m[name](args, kw) } : m[name]; throw new PyError('AttributeError', `module '${obj.__name__}' has no attribute '${name}'`); }
      if (obj instanceof PySocket && name === 'inbox') return obj.inbox;
      if (obj instanceof PyError) { if (name === 'args') return tuple(obj.pyArgs); if (name === 'strerror' || name === 'message') return obj.message; }
      const m = method(obj, name);
      if (m !== undefined) return { __module_fn__: (args, kw) => m(args, kw) };
      throw new PyError('AttributeError', `'${typeName(obj)}' object has no attribute '${name}'`);
    }
    function evalIndex(obj, idx) {
      if (typeof obj === 'string') { const chars = [...obj]; const i = idx < 0 ? chars.length + idx : idx; if (i < 0 || i >= chars.length) throw new PyError('IndexError', 'string index out of range'); return chars[i]; }
      if (Array.isArray(obj)) { const i = idx < 0 ? obj.length + idx : idx; if (i < 0 || i >= obj.length) throw new PyError('IndexError', 'list index out of range'); return obj[i]; }
      if (obj && obj.__tuple__) { const arr = obj.items; const i = idx < 0 ? arr.length + idx : idx; if (i < 0 || i >= arr.length) throw new PyError('IndexError', 'tuple index out of range'); return arr[i]; }
      if (obj instanceof Map) { if (!obj.has(idx)) throw new PyError('KeyError', pyRepr(idx)); return obj.get(idx); }
      throw new PyError('TypeError', `'${typeName(obj)}' object is not subscriptable`);
    }
    function evalSlice(obj, node, scope) {
      const arr = typeof obj === 'string' ? [...obj] : (Array.isArray(obj) ? obj : (obj && obj.__tuple__ ? obj.items : null));
      if (!arr) throw new PyError('TypeError', `'${typeName(obj)}' object is not subscriptable`);
      const step = node.step ? evalExpr(node.step, scope) : 1;
      let lo = node.lo ? evalExpr(node.lo, scope) : (step < 0 ? arr.length - 1 : 0);
      let hi = node.hi ? evalExpr(node.hi, scope) : (step < 0 ? -1 : arr.length);
      if (lo < 0) lo = Math.max(0, arr.length + lo); if (hi < 0 && node.hi) hi = Math.max(0, arr.length + hi);
      const out = [];
      if (step > 0) for (let i = lo; i < Math.min(hi, arr.length); i += step) out.push(arr[i]);
      else for (let i = Math.min(lo, arr.length - 1); i > hi; i += step) out.push(arr[i]);
      return typeof obj === 'string' ? out.join('') : (obj && obj.__tuple__ ? tuple(out) : out);
    }
    function evalCall(node, scope) {
      const args = node.args.map(a => evalExpr(a, scope));
      const kwargs = {}; for (const k of Object.keys(node.kwargs)) kwargs[k] = evalExpr(node.kwargs[k], scope);
      if (node.fn.t === 'attr') {
        const obj = evalExpr(node.fn.obj, scope);
        if (typeof obj === 'string' && EXC_PARENTS[obj + '.' + node.fn.name] !== undefined) return raiseCtor(obj + '.' + node.fn.name, args);
        if (obj && obj.__module__) { const fn = obj.__module__[node.fn.name]; if (typeof fn !== 'function') throw new PyError('AttributeError', `module '${obj.__name__}' has no attribute '${node.fn.name}'`); return fn(args, kwargs); }
        const m = method(obj, node.fn.name);
        return m(args, kwargs);
      }
      if (node.fn.t === 'name') {
        if (MODULE_NAMES.has(node.fn.name) && lookup(scope, node.fn.name) === null && !(node.fn.name in G)) { /* fallthrough: calling a bare module name is a user error */ }
        let fn;
        try { fn = getVar(scope, node.fn.name); } catch (e) { throw e; }
        if (fn && fn.__module__) throw new PyError('TypeError', `'module' object is not callable`);
        return callValue(fn, args, kwargs);
      }
      const fn = evalExpr(node.fn, scope);
      return callValue(fn, args, kwargs);
    }

    const MODULE_NAMES = new Set(Object.keys(MODULES));
    function importModule(name) {
      const parts = name.split('.'); const top = parts[0];
      if (!MODULES[top]) throw new PyError('ModuleNotFoundError', `No module named '${top}'`);
      return { __module__: MODULES[top], __name__: top };
    }

    function assignTo(target, val, scope) {
      if (target.t === 'name') { setVar(scope, target.name, val); return; }
      if (target.t === 'tuple') { const arr = toArray(val); target.items.forEach((it, i) => assignTo(it, arr[i], scope)); return; }
      if (target.t === 'index') { const obj = evalExpr(target.obj, scope); const idx = evalExpr(target.idx, scope); if (Array.isArray(obj)) { const i = idx < 0 ? obj.length + idx : idx; obj[i] = val; } else if (obj instanceof Map) obj.set(idx, val); else throw new PyError('TypeError', `'${typeName(obj)}' object does not support item assignment`); return; }
      if (target.t === 'attr') { const obj = evalExpr(target.obj, scope); if (obj && typeof obj === 'object') obj[target.name] = val; return; }
      throw new PyError('SyntaxError', `cannot assign to ${target.t}`);
    }

    function execBlock(block, scope) { for (const s of block.body) execStmt(s, scope); }
    function execStmt(s, scope) {
      switch (s.t) {
        case 'pass': return;
        case 'exprstmt': evalExpr(s.val, scope); return;
        case 'assign': { const val = evalExpr(s.val, scope); for (const tgt of s.targets) assignTo(tgt, val, scope); return; }
        case 'augassign': { const cur = evalExpr(s.target, scope); const val = evalBin(s.op.slice(0, -1), cur, evalExpr(s.val, scope)); assignTo(s.target, val, scope); return; }
        case 'if': for (const b of s.branches) { if (truthy(evalExpr(b.cond, scope))) { execBlock(b.body, scope); return; } } if (s.elseBody) execBlock(s.elseBody, scope); return;
        case 'while': { let broke = false; while (truthy(evalExpr(s.cond, scope))) { try { execBlock(s.body, scope); } catch (e) { if (e instanceof BreakSig) { broke = true; break; } if (!(e instanceof ContinueSig)) throw e; } } if (!broke && s.elseBody) execBlock(s.elseBody, scope); return; }
        case 'for': { const items = toArray(evalExpr(s.iter, scope)); let broke = false; for (const item of items) { assignTo(s.target, item, scope); try { execBlock(s.body, scope); } catch (e) { if (e instanceof BreakSig) { broke = true; break; } if (!(e instanceof ContinueSig)) throw e; } } if (!broke && s.elseBody) execBlock(s.elseBody, scope); return; }
        case 'def': { setVar(scope, s.name, new PyFunc(s, scope)); return; }
        case 'return': throw new ReturnSig(s.val ? evalExpr(s.val, scope) : undefined);
        case 'break': throw new BreakSig();
        case 'continue': throw new ContinueSig();
        case 'pass': return;
        case 'assert': if (!truthy(evalExpr(s.cond, scope))) throw new PyError('AssertionError', s.msg ? toPyStr(evalExpr(s.msg, scope)) : '');
          return;
        case 'del': if (s.target.t === 'name') { const sc = lookup(scope, s.target.name); if (sc) delete sc.vars[s.target.name]; } return;
        case 'raise': { if (!s.val) throw new PyError('RuntimeError', 'No active exception to re-raise'); const v = evalExpr(s.val, scope); if (v instanceof PyError) throw v; if (typeof v === 'string') throw raiseCtor(v, []); throw new PyError(typeName(v), toPyStr(v)); }
        case 'import': for (const n of s.names) setGlobal(n.alias, importModule(n.name)); return;
        case 'fromimport': { const mod = importModule(s.mod); for (const n of s.names) { const v = mod.__module__[n.name]; setVar(scope, n.alias, typeof v === 'function' ? { __module_fn__: (args, kw) => v(args, kw) } : v); } return; }
        case 'try': {
          try { execBlock(s.body, scope); if (s.elseBody) execBlock(s.elseBody, scope); }
          catch (e) {
            if (e instanceof BreakSig || e instanceof ContinueSig || e instanceof ReturnSig || e instanceof ExitSig) { if (s.finallyBody) execBlock(s.finallyBody, scope); throw e; }
            const err = (e instanceof PyError) ? e : new PyError('RuntimeError', e.message || String(e));
            let handled = false;
            for (const h of s.handlers) {
              if (h.types === null || h.types.some(tnode => { const tv = evalExpr(tnode, scope); return typeof tv === 'string' && isInstance(err.pyType, tv); })) {
                if (h.asName) setVar(scope, h.asName, err);
                try { execBlock(h.body, scope); } finally { if (s.finallyBody) execBlock(s.finallyBody, scope); }
                handled = true; break;
              }
            }
            if (!handled) { if (s.finallyBody) execBlock(s.finallyBody, scope); throw e; }
            return;
          }
          if (s.finallyBody) execBlock(s.finallyBody, scope);
          return;
        }
        case 'with': {
          const vals = s.items.map(it => { const v = evalExpr(it.val, scope); if (it.asName) setVar(scope, it.asName, v); return v; });
          try { execBlock(s.body, scope); } finally { for (const v of vals) { const m = v && method(v, 'close'); if (m) try { m([]); } catch (e) {} } }
          return;
        }
        default: throw new PyError('SyntaxError', `cannot execute ${s.t}`);
      }
    }

    const scope = newScope(null);
    try {
      const prog = parseProgram(src);
      execBlock(prog, scope);
    } catch (e) {
      if (e instanceof ExitSig) { exitCode = typeof e.code === 'number' ? e.code : (e.code ? 1 : 0); }
      else if (e instanceof PyError) {
        const msg = e.pyArgs && e.pyArgs.length ? e.pyArgs.map(toPyStr).join(', ') : e.message;
        err(`Traceback (most recent call last):\n${e.pyType}: ${msg}\n`);
        exitCode = 1;
      } else if (e instanceof ReturnSig || e instanceof BreakSig || e instanceof ContinueSig) { exitCode = 0; }
      else { err(`Traceback (most recent call last):\n${e.message}\n`); exitCode = 1; }
    }
    return exitCode;
  }

  return { run, PyError };
})();
window.Py = Py;

register('python3', async (ctx, args) => {
  const sh = ctx.shell;
  let script = null, inline = null; const rest = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '-c') { inline = args[++i]; continue; }
    if (a === '--version' || a === '-V') { ctx.out('Python 3.11.2\n'); return 0; }
    if (a === '-') { script = '-'; continue; }
    if (a.startsWith('-') && script === null) continue;
    if (script === null) script = a; else rest.push(a);
  }
  const P = (p) => sh.fs.norm(p, ctx.cwd, sh.env.HOME);
  const readFile = (p) => { const nd = sh.fs.lookup(P(p)); return (nd && nd.type === 'file') ? (nd.content || '') : null; };
  const writeFile = (p, text) => { const abs = P(p); sh.fs.writeFile(abs, text, { owner: ctx.user, group: ctx.user, mode: 0o644 }); };
  let src;
  if (inline !== null) src = inline;
  else if (script === '-' || script === null) {
    src = ctx.stdin || '';
    if (!src && !sh.stdinFrames.length && ctx.term && ctx.term.readAllInput && !ctx.noTerminalStdin) src = await ctx.term.readAllInput();
    if (script === null && !src) { ctx.err('Python 3.11.2 (main)\n>>> \n'); return 0; }
  } else {
    const nd = sh.fs.lookup(P(script));
    if (!nd || nd.type !== 'file') { ctx.err(`python3: can't open file '${script}': [Errno 2] No such file or directory\n`); return 2; }
    if (!sh.fs.can(nd, 'r', ctx.user)) { ctx.err(`python3: can't open file '${script}': [Errno 13] Permission denied\n`); return 2; }
    src = nd.content || '';
  }
  let stdinText = ctx.stdin || '';
  if (!stdinText && script !== '-' && !sh.stdinFrames.length && ctx.term && ctx.term.readAllInput && !ctx.noTerminalStdin && /\binput\s*\(/.test(src)) stdinText = await ctx.term.readAllInput();
  try {
    return Py.run(src, { argv: [script || '-c', ...rest], stdin: stdinText, out: (s) => ctx.out(s), err: (s) => ctx.err(s), readFile, writeFile, shell: sh });
  } catch (e) { ctx.err(`python3: internal error: ${e.message}\n`); return 1; }
}, "python3 - the Python 3 interpreter\n\nUsage: python3 SCRIPT.py [ARG...]\n       python3 -c 'COMMAND'\n\nRuns a Python script. Give it execute permission and a '#!/usr/bin/python3' or\n'#!/usr/bin/env python3' shebang to run it directly, the same way you do with bash scripts.\nSupports: variables, if/while/for, def, try/except, with-open, lists/dicts, and the\nsocket and ftplib modules (connecting to hosts on the lab's own simulated network).");
register('python', async (ctx, args) => window.Commands['python3'].fn(ctx, args), 'python - same as python3 in this lab (there is no Python 2 here)');
