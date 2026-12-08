/* Shell language front-end: lexer + recursive-descent parser for a practical
   subset of bash — pipelines, && || ; &, if/elif/else, while/until, for
   (word lists and C-style), case, functions, { } groups, ( ) subshells,
   [[ ]], (( )), redirections (> >> < << <<< 2> 2>&1 &>), here-documents.

   Words are kept RAW (quotes and $-expansions intact); the executor expands
   them lazily so $(...) and variables see the state at execution time. */
'use strict';

/* Thrown when the input is syntactically unfinished (open quote, trailing
   pipe, missing `fi`, ...). The terminal shows a `> ` continuation prompt. */
class ShellIncomplete extends Error {}
/* Thrown for real syntax errors. */
class ShellSyntaxError extends Error {}

const ShellParse = (() => {

  /* ---------------- low-level scanners (shared with the executor) ------- */

  function skipSingle(src, i) {            // i just after the opening '
    const e = src.indexOf("'", i);
    if (e === -1) throw new ShellIncomplete("'");
    return e + 1;
  }

  function skipDouble(src, i) {            // i just after the opening "
    while (i < src.length) {
      const c = src[i];
      if (c === '\\') { i += 2; continue; }
      if (c === '"') return i + 1;
      if (c === '`') { i = skipBacktick(src, i + 1); continue; }
      if (c === '$' && src[i + 1] === '(') { i = skipParen(src, i + 1); continue; }
      if (c === '$' && src[i + 1] === '{') { i = skipBrace(src, i + 1); continue; }
      i++;
    }
    throw new ShellIncomplete('"');
  }

  function skipBacktick(src, i) {          // i just after the opening `
    while (i < src.length) {
      if (src[i] === '\\') { i += 2; continue; }
      if (src[i] === '`') return i + 1;
      i++;
    }
    throw new ShellIncomplete('`');
  }

  function skipParen(src, i) {             // i at '(' ; returns index after matching ')'
    let depth = 0;
    while (i < src.length) {
      const c = src[i];
      if (c === '\\') { i += 2; continue; }
      if (c === "'") { i = skipSingle(src, i + 1); continue; }
      if (c === '"') { i = skipDouble(src, i + 1); continue; }
      if (c === '`') { i = skipBacktick(src, i + 1); continue; }
      if (c === '(') depth++;
      else if (c === ')') { depth--; if (depth === 0) return i + 1; }
      i++;
    }
    throw new ShellIncomplete('$(');
  }

  function skipBrace(src, i) {             // i at '{' ; returns index after matching '}'
    let depth = 0;
    while (i < src.length) {
      const c = src[i];
      if (c === '\\') { i += 2; continue; }
      if (c === "'") { i = skipSingle(src, i + 1); continue; }
      if (c === '"') { i = skipDouble(src, i + 1); continue; }
      if (c === '{') depth++;
      else if (c === '}') { depth--; if (depth === 0) return i + 1; }
      i++;
    }
    throw new ShellIncomplete('${');
  }

  /* ---------------- lexer ------------------------------------------------ */

  const OP3 = ['<<<', '&>>', '<<-'];
  const OP2 = ['&&', '||', ';;', '>>', '<<', '>&', '<&', '&>', '|&'];
  const OP1 = ['|', '&', ';', '<', '>', '(', ')'];

  function lex(src, opts = {}) {
    const toks = [];
    const pendingHere = [];
    let i = 0;
    const n = src.length;
    const nlAt = [];
    for (let k = 0; k < n; k++) if (src[k] === '\n') nlAt.push(k);
    const lineAt = (pos) => { let lo = 0, hi = nlAt.length; while (lo < hi) { const m = (lo + hi) >> 1; if (nlAt[m] < pos) lo = m + 1; else hi = m; } return lo + 1; };

    const readWord = () => {
      const start = i;
      while (i < n) {
        const c = src[i];
        if (c === '\\') { i += (i + 1 < n) ? 2 : 1; continue; }
        if (c === "'") { i = skipSingle(src, i + 1); continue; }
        if (c === '"') { i = skipDouble(src, i + 1); continue; }
        if (c === '`') { i = skipBacktick(src, i + 1); continue; }
        if (c === '$' && src[i + 1] === '(') { i = skipParen(src, i + 1); continue; }
        if (c === '$' && src[i + 1] === '{') { i = skipBrace(src, i + 1); continue; }
        if (c === '$' && src[i + 1] === '[') {
          const e = src.indexOf(']', i);
          if (e === -1) throw new ShellIncomplete('$[');
          i = e + 1; continue;
        }
        if (c === '$' && src[i + 1] === "'") { i = skipSingle(src, i + 2); continue; }
        if (c === '(' && src[i - 1] === '=' && /^[A-Za-z_]\w*(\[[^\]]*\])?\+?=$/.test(src.slice(start, i))) { i = skipParen(src, i); continue; }
        if (' \t\n|&;<>()'.includes(c)) break;
        i++;
      }
      return src.slice(start, i);
    };

    const readHeredocBodies = () => {
      for (const h of pendingHere) {
        const lines = [];
        let found = false;
        while (i <= n) {
          if (i >= n) break;
          let e = src.indexOf('\n', i);
          if (e === -1) e = n;
          let line = src.slice(i, e);
          i = Math.min(e + 1, n);
          const cmp = h.strip ? line.replace(/^\t+/, '') : line;
          if (cmp === h.delim) { found = true; break; }
          lines.push(h.strip ? line.replace(/^\t+/, '') : line);
          if (e >= n) break;
        }
        if (!found && !opts.eofOk) throw new ShellIncomplete('<<' + h.delim);
        h.body = lines.length ? lines.join('\n') + '\n' : '';
      }
      pendingHere.length = 0;
    };

    while (i < n) {
      const c = src[i];
      if (c === ' ' || c === '\t') { i++; continue; }
      if (c === '\\' && src[i + 1] === '\n') { i += 2; continue; }
      if (c === '#') { while (i < n && src[i] !== '\n') i++; continue; }
      if (c === '\n') {
        toks.push({ t: 'nl', line: lineAt(i) });
        i++;
        if (pendingHere.length) readHeredocBodies();
        continue;
      }

      // (( arithmetic command )) or for ((...))
      if (c === '(' && src[i + 1] === '(' && (toks.length === 0 || ['nl'].includes(toks[toks.length - 1].t) ||
          (toks[toks.length - 1].t === 'op' && [';', '&&', '||', '|', '(', '&'].includes(toks[toks.length - 1].op)) ||
          (toks[toks.length - 1].t === 'word' && ['for', 'do', 'then', 'else', 'elif', 'while', 'until', 'if', '{', '!'].includes(toks[toks.length - 1].raw)))) {
        // find matching '))'
        let depth = 0, j = i;
        while (j < n) {
          if (src[j] === '(') depth++;
          else if (src[j] === ')') { depth--; if (depth === 0) break; }
          j++;
        }
        if (j >= n) throw new ShellIncomplete('((');
        if (src[j - 1] === ')') {
          toks.push({ t: 'word', raw: src.slice(i, j + 1), arith: src.slice(i + 2, j - 1) });
          i = j + 1;
          continue;
        }
      }

      // numeric fd prefix: 2> 2>> 2>&1 1> 0<
      let fd = null;
      const fm = /^(\d+)([<>])/.exec(src.slice(i, i + 12));
      if (fm && (i === 0 || /[\s;&|()]/.test(src[i - 1]))) { fd = parseInt(fm[1], 10); i += fm[1].length; }

      const three = src.slice(i, i + 3), two = src.slice(i, i + 2), one = src[i];
      let op = null;
      if (OP3.includes(three)) op = three;
      else if (OP2.includes(two)) op = two;
      else if (OP1.includes(one)) op = one;

      if (op) {
        i += op.length;
        const tok = { t: 'op', op, fd, line: lineAt(i) };
        if (op === '<<' || op === '<<-') {
          while (src[i] === ' ' || src[i] === '\t') i++;
          const dword = readWord();
          if (!dword) throw new ShellSyntaxError("syntax error near unexpected token `newline'");
          const quoted = /['"\\]/.test(dword);
          const h = { delim: dword.replace(/['"\\]/g, ''), quoted, strip: op === '<<-', body: null };
          tok.heredoc = h;
          pendingHere.push(h);
        }
        toks.push(tok);
        continue;
      }
      if (fd !== null) { i -= String(fd).length; } // not actually a redirect; it's a word like "2"

      const wordStart = i;
      const raw = readWord();
      if (!raw) { i++; continue; }
      const tok = { t: 'word', raw, line: lineAt(wordStart) };

      // [[ ... ]] conditional: capture the whole expression as one token
      if (raw === '[[') {
        let j = i, found = -1;
        while (j < n) {
          const ch = src[j];
          if (ch === "'") { j = skipSingle(src, j + 1); continue; }
          if (ch === '"') { j = skipDouble(src, j + 1); continue; }
          if (ch === ']' && src[j + 1] === ']' && /[\s]/.test(src[j - 1] || ' ') && (j + 2 >= n || /[\s;&|)]/.test(src[j + 2]))) { found = j; break; }
          if (ch === '\n' && false) break;
          j++;
        }
        if (found === -1) throw new ShellIncomplete('[[');
        tok.dbracket = src.slice(i, found).trim();
        tok.raw = '[[';
        i = found + 2;
      }
      toks.push(tok);
    }
    if (pendingHere.length) {
      if (opts.eofOk) { for (const h of pendingHere) h.body = ''; }
      else throw new ShellIncomplete('<<');
    }
    return toks;
  }

  /* ---------------- parser ------------------------------------------------ */

  const RESERVED = new Set(['if', 'then', 'else', 'elif', 'fi', 'while', 'until', 'do', 'done',
    'for', 'in', 'case', 'esac', 'function', '{', '}', '!', 'select']);

  function parse(src, opts = {}) {
    const toks = lex(src, opts);
    let p = 0;
    const peek = () => toks[p];
    const isWord = (t, w) => t && t.t === 'word' && t.raw === w && !t.dbracket;
    const isOp = (t, o) => t && t.t === 'op' && t.op === o;
    const unexpected = (t) => {
      if (!t) throw new ShellIncomplete('eof');
      const s = t.t === 'nl' ? 'newline' : t.t === 'op' ? t.op : t.raw;
      const err = new ShellSyntaxError(`syntax error near unexpected token \`${s}'`);
      err.line = t.line; err.token = s;
      throw err;
    };
    const skipNL = () => { while (peek() && peek().t === 'nl') p++; };
    const skipSeps = () => { while (peek() && (peek().t === 'nl' || isOp(peek(), ';'))) p++; };

    const atTerm = (terms) => {
      const t = peek();
      if (!t) return true;
      if (t.t === 'word' && terms.includes(t.raw) && !t.dbracket) return true;
      if (t.t === 'op' && terms.includes(t.op)) return true;
      return false;
    };

    function parseList(terms) {
      const items = [];
      skipSeps();
      while (peek() && !atTerm(terms)) {
        const node = parseAndOr(terms);
        let bg = false;
        const t = peek();
        if (isOp(t, '&')) { bg = true; p++; }
        else if (isOp(t, ';') || (t && t.t === 'nl')) p++;
        else if (t && !atTerm(terms)) unexpected(t);
        items.push({ node, bg });
        skipSeps();
      }
      return { type: 'list', items };
    }

    function parseAndOr(terms) {
      const first = parsePipeline(terms);
      const rest = [];
      while (isOp(peek(), '&&') || isOp(peek(), '||')) {
        const op = peek().op; p++;
        skipNL();
        if (!peek()) throw new ShellIncomplete(op);
        rest.push({ op, node: parsePipeline(terms) });
      }
      return rest.length ? { type: 'andor', first, rest } : first;
    }

    function parsePipeline(terms) {
      let neg = false;
      while (isWord(peek(), '!')) { neg = !neg; p++; }
      const cmds = [parseCommand(terms)];
      while (isOp(peek(), '|') || isOp(peek(), '|&')) {
        const both = peek().op === '|&';
        p++;
        skipNL();
        if (!peek()) throw new ShellIncomplete('|');
        const c = parseCommand(terms);
        c.pipeErrToo = both;
        cmds.push(c);
      }
      return cmds.length === 1 && !neg ? cmds[0] : { type: 'pipeline', cmds, neg };
    }

    function parseRedirs(node) {
      node.redirs = node.redirs || [];
      while (peek() && peek().t === 'op' && ['>', '>>', '<', '<<', '<<-', '<<<', '>&', '<&', '&>', '&>>'].includes(peek().op)) {
        const t = peek(); p++;
        let target = null;
        if (t.op === '<<' || t.op === '<<-') {
          node.redirs.push({ op: '<<', fd: t.fd, heredoc: t.heredoc });
          continue;
        }
        const w = peek();
        if (!w || w.t !== 'word') {
          if (!w) throw new ShellIncomplete(t.op);
          unexpected(w);
        }
        p++;
        target = w.raw;
        node.redirs.push({ op: t.op, fd: t.fd, word: target });
      }
      return node;
    }

    function parseCommand(terms) {
      const t = peek();
      if (!t) throw new ShellIncomplete('eof');
      if (t.t === 'word' && t.arith !== undefined) {
        p++;
        return parseRedirs({ type: 'arith', expr: t.arith });
      }
      if (t.t === 'word' && t.dbracket !== undefined) {
        p++;
        return parseRedirs({ type: 'dbracket', expr: t.dbracket });
      }
      if (t.t === 'word') {
        switch (t.raw) {
          case 'if': return parseRedirs(parseIf());
          case 'while': case 'until': return parseRedirs(parseWhile());
          case 'for': return parseRedirs(parseFor());
          case 'select': return parseRedirs(parseFor(true));
          case 'case': return parseRedirs(parseCase());
          case '{': return parseRedirs(parseGroup());
          case 'function': return parseRedirs(parseFunction());
        }
        // name() { ... }
        const n1 = toks[p + 1], n2 = toks[p + 2];
        if (/^[A-Za-z_][\w.-]*$/.test(t.raw) && isOp(n1, '(') && isOp(n2, ')')) {
          p += 3;
          skipNL();
          return { type: 'funcdef', name: t.raw, body: parseCommand(terms) };
        }
        if (RESERVED.has(t.raw) && t.raw !== '!') unexpected(t);
      }
      if (isOp(t, '(')) {
        p++;
        const body = parseList([')']);
        if (!isOp(peek(), ')')) { if (!peek()) throw new ShellIncomplete('('); unexpected(peek()); }
        p++;
        return parseRedirs({ type: 'subshell', body });
      }
      return parseSimple();
    }

    function expectWord(w) {
      const t = peek();
      if (!t) throw new ShellIncomplete(w);
      if (!isWord(t, w)) unexpected(t);
      p++;
    }

    function parseIf() {
      p++; // if
      const cond = parseList(['then']);
      expectWord('then');
      const then = parseList(['elif', 'else', 'fi']);
      const clauses = [{ cond, body: then }];
      let els = null;
      while (isWord(peek(), 'elif')) {
        p++;
        const c = parseList(['then']);
        expectWord('then');
        clauses.push({ cond: c, body: parseList(['elif', 'else', 'fi']) });
      }
      if (isWord(peek(), 'else')) { p++; els = parseList(['fi']); }
      expectWord('fi');
      return { type: 'if', clauses, els };
    }

    function parseWhile() {
      const until = peek().raw === 'until';
      p++;
      const cond = parseList(['do']);
      expectWord('do');
      const body = parseList(['done']);
      expectWord('done');
      return { type: 'while', until, cond, body };
    }

    function parseFor(isSelect) {
      p++; // for
      const t = peek();
      if (t && t.t === 'word' && t.arith !== undefined) {
        p++;
        const parts = t.arith.split(';');
        if (parts.length !== 3) throw new ShellSyntaxError("syntax error: arithmetic expression required");
        skipSeps();
        expectWord('do');
        const body = parseList(['done']);
        expectWord('done');
        return { type: 'cfor', init: parts[0], cond: parts[1], step: parts[2], body };
      }
      if (!t || t.t !== 'word') unexpected(t);
      const name = t.raw; p++;
      let words = null;
      skipNL();
      if (isWord(peek(), 'in')) {
        p++;
        words = [];
        while (peek() && peek().t === 'word') { words.push(peek().raw); p++; }
      }
      skipSeps();
      expectWord('do');
      const body = parseList(['done']);
      expectWord('done');
      return { type: isSelect ? 'select' : 'for', name, words, body };
    }

    function parseCase() {
      p++; // case
      const w = peek();
      if (!w || w.t !== 'word') unexpected(w);
      p++;
      skipNL();
      expectWord('in');
      skipSeps();
      const clauses = [];
      while (peek() && !isWord(peek(), 'esac')) {
        if (isOp(peek(), '(')) p++;
        const pats = [];
        while (peek() && peek().t === 'word') {
          pats.push(peek().raw); p++;
          if (isOp(peek(), '|')) { p++; continue; }
          break;
        }
        if (!isOp(peek(), ')')) { if (!peek()) throw new ShellIncomplete('case'); unexpected(peek()); }
        p++;
        const body = parseList([';;', 'esac']);
        if (isOp(peek(), ';;')) p++;
        skipSeps();
        clauses.push({ pats, body });
      }
      expectWord('esac');
      return { type: 'case', word: w.raw, clauses };
    }

    function parseGroup() {
      p++; // {
      const body = parseList(['}']);
      expectWord('}');
      return { type: 'group', body };
    }

    function parseFunction() {
      p++; // function
      const n = peek();
      if (!n || n.t !== 'word') unexpected(n);
      p++;
      if (isOp(peek(), '(') && isOp(toks[p + 1], ')')) p += 2;
      skipNL();
      return { type: 'funcdef', name: n.raw, body: parseCommand([]) };
    }

    function parseSimple() {
      const node = { type: 'simple', assigns: [], words: [], redirs: [], line: peek() && peek().line };
      while (peek()) {
        const t = peek();
        if (t.t === 'word' && t.arith === undefined && t.dbracket === undefined) {
          let am;
          if (!node.words.length && (am = /^([A-Za-z_][A-Za-z0-9_]*)(?:\[([^\]]*)\])?(\+?)=/.exec(t.raw))) {
            node.assigns.push({ name: am[1], idx: am[2] === undefined ? null : am[2], append: am[3] === '+', raw: t.raw.slice(am[0].length), line: t.line });
            p++; continue;
          }
          node.words.push(t.raw); p++; continue;
        }
        if (t.t === 'op' && ['>', '>>', '<', '<<', '<<-', '<<<', '>&', '<&', '&>', '&>>'].includes(t.op)) {
          parseRedirs(node);
          continue;
        }
        break;
      }
      if (!node.words.length && !node.assigns.length && !node.redirs.length) unexpected(peek());
      return node;
    }

    const prog = parseList([]);
    if (peek()) unexpected(peek());
    return prog;
  }

  /* ---------------- glob helpers ------------------------------------------ */

  // Convert a shell glob (with backslash-escaped literals) to a RegExp source
  function globToRegexSrc(pat) {
    let re = '';
    for (let i = 0; i < pat.length; i++) {
      const c = pat[i];
      if (c === '\\') { i++; re += (pat[i] || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
      else if (c === '*') re += '.*';
      else if (c === '?') re += '.';
      else if (c === '[') {
        const e = pat.indexOf(']', i + 2);
        if (e === -1) { re += '\\['; continue; }
        let cls = pat.slice(i + 1, e);
        if (cls[0] === '!') cls = '^' + cls.slice(1);
        re += '[' + cls.replace(/\\/g, '\\\\') + ']';
        i = e;
      } else re += c.replace(/[.+^${}()|\\]/g, '\\$&');
    }
    return re;
  }
  function globMatch(pat, str) {
    try { return new RegExp('^' + globToRegexSrc(pat) + '$', 's').test(str); } catch (e) { return false; }
  }
  const hasGlob = (s) => /[*?[]/.test(s);

  /* ---------------- arithmetic -------------------------------------------- */

  // Evaluates a bash arithmetic expression. `get(name)`/`set(name,val)` access variables.
  function evalArith(expr, get, set) {
    const src = expr;
    let i = 0;
    const ws = () => { while (i < src.length && /\s/.test(src[i])) i++; };
    const num = (v) => { const n = parseInt(v, 10); return isNaN(n) ? 0 : n; };
    const getv = (name) => {
      let v = get(name);
      if (v === undefined || v === '') return 0;
      if (/^-?\d+$/.test(String(v))) return parseInt(v, 10);
      if (/^[A-Za-z_]\w*(\[[^\]]*\])?$/.test(String(v)) && String(v) !== name) return getv(String(v));
      return 0;
    };

    function primary() {
      ws();
      const c = src[i];
      if (c === '(') { i++; const v = comma(); ws(); if (src[i] === ')') i++; return v; }
      if (c === '-' || c === '+' || c === '!' || c === '~') {
        // pre-increment/decrement
        if ((c === '+' || c === '-') && src[i + 1] === c) {
          i += 2; ws();
          const m = /^[A-Za-z_]\w*/.exec(src.slice(i));
          if (m) { i += m[0].length; const v = getv(m[0]) + (c === '+' ? 1 : -1); set(m[0], String(v)); return v; }
        }
        i++;
        const v = primary();
        return c === '-' ? -v : c === '+' ? v : c === '!' ? (v ? 0 : 1) : ~v;
      }
      let m = /^0[xX][0-9a-fA-F]+/.exec(src.slice(i));
      if (m) { i += m[0].length; return parseInt(m[0], 16); }
      m = /^\d+/.exec(src.slice(i));
      if (m) { i += m[0].length; return /^0\d/.test(m[0]) ? parseInt(m[0], 8) : parseInt(m[0], 10); }
      m = /^\$?\{?([A-Za-z_]\w*)\}?/.exec(src.slice(i));
      if (m) {
        i += m[0].length;
        let name = m[1];
        if (src[i] === '[') {
          let d = 0, j = i;
          for (; j < src.length; j++) { if (src[j] === '[') d++; else if (src[j] === ']') { d--; if (d === 0) break; } }
          name += src.slice(i, j + 1); i = j + 1;
          if (m[0].endsWith('}') && src[i] === '}') i++;
        }
        ws();
        // assignment operators
        const am = /^(\*\*=|<<=|>>=|\+=|-=|\*=|\/=|%=|&=|\|=|\^=|=(?!=))/.exec(src.slice(i));
        if (am) {
          i += am[1].length;
          const rhs = ternary();
          const cur = getv(name);
          let nv;
          switch (am[1]) {
            case '=': nv = rhs; break;
            case '+=': nv = cur + rhs; break; case '-=': nv = cur - rhs; break;
            case '*=': nv = cur * rhs; break; case '/=': nv = rhs ? Math.trunc(cur / rhs) : 0; break;
            case '%=': nv = rhs ? cur % rhs : 0; break; case '&=': nv = cur & rhs; break;
            case '|=': nv = cur | rhs; break; case '^=': nv = cur ^ rhs; break;
            case '<<=': nv = cur << rhs; break; case '>>=': nv = cur >> rhs; break;
            default: nv = cur ** rhs;
          }
          set(name, String(nv));
          return nv;
        }
        if (src.startsWith('++', i) || src.startsWith('--', i)) {
          const d = src[i] === '+' ? 1 : -1; i += 2;
          const cur = getv(name); set(name, String(cur + d)); return cur;
        }
        return getv(name);
      }
      throw new Error('syntax error: operand expected (error token is "' + src.slice(i) + '")');
    }

    function bin(next, ops) {
      return () => {
        let l = next();
        for (;;) {
          ws();
          let matched = null;
          for (const o of ops) if (src.startsWith(o, i) && !(o === '&' && src[i + 1] === '&') && !(o === '|' && src[i + 1] === '|') &&
              !(o === '<' && (src[i + 1] === '<' || src[i + 1] === '=')) && !(o === '>' && (src[i + 1] === '>' || src[i + 1] === '=')) &&
              !(['+', '-', '*', '/', '%', '&', '|', '^'].includes(o) && src[i + o.length] === '=' && src[i + o.length + 1] !== '=')) { matched = o; break; }
          if (!matched) return l;
          i += matched.length;
          const r = next();
          switch (matched) {
            case '*': l = l * r; break;
            case '/': if (!r) throw new Error('division by 0 (error token is "' + src.slice(i).trim() + '")'); l = Math.trunc(l / r); break;
            case '%': if (!r) throw new Error('division by 0'); l = l % r; break;
            case '+': l = l + r; break; case '-': l = l - r; break;
            case '<<': l = l << r; break; case '>>': l = l >> r; break;
            case '<=': l = l <= r ? 1 : 0; break; case '>=': l = l >= r ? 1 : 0; break;
            case '<': l = l < r ? 1 : 0; break; case '>': l = l > r ? 1 : 0; break;
            case '==': l = l === r ? 1 : 0; break; case '!=': l = l !== r ? 1 : 0; break;
            case '&': l = l & r; break; case '^': l = l ^ r; break; case '|': l = l | r; break;
            case '&&': l = (l && r) ? 1 : 0; break; case '||': l = (l || r) ? 1 : 0; break;
          }
        }
      };
    }
    function power() {
      const base = primary();
      ws();
      if (src.startsWith('**', i) && src[i + 2] !== '=') { i += 2; return Math.pow(base, power()); }
      return base;
    }
    const mul = bin(power, ['*', '/', '%']);
    const add = bin(mul, ['+', '-']);
    const shift = bin(add, ['<<', '>>']);
    const rel = bin(shift, ['<=', '>=', '<', '>']);
    const eq = bin(rel, ['==', '!=']);
    const band = bin(eq, ['&']);
    const bxor = bin(band, ['^']);
    const bor = bin(bxor, ['|']);
    const land = bin(bor, ['&&']);
    const lor = bin(land, ['||']);
    function ternary() {
      const c = lor();
      ws();
      if (src[i] === '?') {
        i++; const a = ternary(); ws();
        if (src[i] === ':') i++;
        const b = ternary();
        return c ? a : b;
      }
      return c;
    }
    function comma() {
      let v = ternary();
      ws();
      while (src[i] === ',') { i++; v = ternary(); ws(); }
      return v;
    }
    const result = comma();
    ws();
    if (i < src.length) throw new Error('syntax error in expression (error token is "' + src.slice(i) + '")');
    return result;
  }

  return { lex, parse, skipSingle, skipDouble, skipParen, skipBrace, skipBacktick,
    globToRegexSrc, globMatch, hasGlob, evalArith };
})();

window.ShellParse = ShellParse;
window.ShellIncomplete = ShellIncomplete;
window.ShellSyntaxError = ShellSyntaxError;
