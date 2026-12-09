/* Text-processing commands: cat tac rev nl head tail wc sort uniq cut tr tee
   grep (egrep/fgrep) sed xargs expr paste. Regular expressions follow POSIX
   BRE (default) / ERE (-E) rules and are translated to JavaScript. */
'use strict';

(function () {
  const P = (ctx, p) => ctx.fs.norm(p, ctx.cwd, ctx.env.HOME);

  function parseOpts(args, spec) {
    const o = { flags: new Set(), vals: {}, rest: [], multi: {} };
    let done = false;
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (done || a === '-' || !a.startsWith('-') || (/^-\d+$/.test(a) && spec.numeric)) {
        if (!done && /^-\d+$/.test(a) && spec.numeric) { o.vals[spec.numeric] = a.slice(1); continue; }
        o.rest.push(a); continue;
      }
      if (a === '--') { done = true; continue; }
      if (a.startsWith('--')) {
        const eq = a.indexOf('=');
        const name = eq === -1 ? a.slice(2) : a.slice(2, eq);
        const key = (spec.longArg && spec.longArg[name]) || null;
        if (key) { const v = eq === -1 ? args[++i] : a.slice(eq + 1); o.vals[key] = v; (o.multi[key] = o.multi[key] || []).push(v); }
        else o.flags.add((spec.long && spec.long[name]) || name);
        continue;
      }
      for (let k = 1; k < a.length; k++) {
        const c = a[k];
        if (spec.withArg && spec.withArg.includes(c)) {
          const v = a.length > k + 1 ? a.slice(k + 1) : args[++i];
          o.vals[c] = v; (o.multi[c] = o.multi[c] || []).push(v);
          break;
        }
        o.flags.add(c);
      }
    }
    return o;
  }

  // read operand files (or stdin when none / '-'); calls fn(text, label)
  async function eachInput(ctx, cmd, files, fn) {
    let code = 0;
    if (!files.length) {
      let text = ctx.stdin;
      if (!text && ctx.shell.stdinFrames.length === 0 && ctx.term && ctx.term.readAllInput && !ctx.noTerminalStdin) text = await ctx.term.readAllInput();
      await fn(text, '(standard input)', null);
      return 0;
    }
    for (const f of files) {
      if (f === '-') { await fn(ctx.stdin, '(standard input)', null); continue; }
      const abs = P(ctx, f);
      if (!ctx.fs.canTraverse(abs.split('/').slice(0, -1).join('/') || '/', ctx.user)) { ctx.err(`${cmd}: ${f}: Permission denied\n`); code = 1; continue; }
      const node = ctx.fs.lookup(abs);
      if (!node) { ctx.err(`${cmd}: ${f}: No such file or directory\n`); code = 1; continue; }
      if (node.type === 'dir') { ctx.err(`${cmd}: ${f}: Is a directory\n`); code = 1; continue; }
      if (!ctx.fs.can(node, 'r', ctx.user)) { ctx.err(`${cmd}: ${f}: Permission denied\n`); code = 1; continue; }
      await fn(node.content || '', f, node);
    }
    return code;
  }

  const linesOf = (text) => { if (text === '') return []; const l = text.split('\n'); if (l[l.length - 1] === '') l.pop(); return l; };

  /* ---------- regex translation ---------- */
  const POSIX = { alpha: 'a-zA-Z', digit: '0-9', alnum: 'a-zA-Z0-9', upper: 'A-Z', lower: 'a-z', space: '\\s', blank: ' \\t', punct: '!-\\/:-@\\[-`{-~', xdigit: '0-9A-Fa-f', word: '\\w', cntrl: '\\x00-\\x1f', print: '\\x20-\\x7e', graph: '\\x21-\\x7e' };

  function toJsRegex(pat, ere, flags = '') {
    let out = '';
    let i = 0;
    const n = pat.length;
    let atStart = true;
    while (i < n) {
      const c = pat[i];
      if (c === '\\') {
        const nx = pat[i + 1];
        i += 2;
        if (nx === undefined) { out += '\\\\'; break; }
        if (!ere && '(){}|+?'.includes(nx)) out += nx;
        else if (ere && '(){}|+?'.includes(nx)) out += '\\' + nx;
        else if (nx === '<' || nx === '>') out += '\\b';
        else if (/[1-9]/.test(nx)) out += '\\' + nx;
        else if ('wWsSdDbB'.includes(nx)) out += '\\' + nx;
        else if (nx === 'n') out += '\\n';
        else if (nx === 't') out += '\\t';
        else out += nx.replace(/[.*+?^${}()|[\]\\\/]/g, '\\$&');
        atStart = false;
        continue;
      }
      if (c === '[') {
        // bracket expression
        let j = i + 1;
        let cls = '[';
        if (pat[j] === '^') { cls += '^'; j++; }
        if (pat[j] === ']') { cls += '\\]'; j++; }
        let closed = false;
        while (j < n) {
          if (pat[j] === '[' && pat[j + 1] === ':') {
            const e = pat.indexOf(':]', j + 2);
            if (e !== -1) { cls += POSIX[pat.slice(j + 2, e)] || ''; j = e + 2; continue; }
          }
          if (pat[j] === ']') { closed = true; j++; break; }
          if (pat[j] === '\\') { cls += '\\\\'; j++; continue; }
          cls += pat[j] === '[' ? '\\[' : pat[j];
          j++;
        }
        if (closed) { out += cls + ']'; i = j; atStart = false; continue; }
        out += '\\['; i++; atStart = false; continue;
      }
      if (c === '*' && !ere && atStart) { out += '\\*'; i++; atStart = false; continue; }
      if (ere) {
        if (c === '{') { const m = /^\{\d+(,\d*)?\}/.exec(pat.slice(i)); if (m) { out += m[0]; i += m[0].length; atStart = false; continue; } out += '\\{'; i++; continue; }
        if (c === '}') { out += '\\}'; i++; continue; }
        out += c; i++; atStart = c === '(' || c === '|';
        continue;
      }
      // BRE: these are literal unless escaped
      if ('(){}|+?'.includes(c)) { out += '\\' + c; i++; atStart = false; continue; }
      if (c === '^' && i > 0 && !(pat[i - 1] === '(' || pat[i - 1] === '|')) { out += '\\^'; i++; continue; }
      if (c === '$' && i < n - 1 && !(pat.slice(i + 1, i + 3) === '\\)' || pat.slice(i + 1, i + 3) === '\\|')) { out += '\\$'; i++; continue; }
      out += c; i++; atStart = c === '^';
    }
    try { return new RegExp(out, flags); } catch (e) { return null; }
  }

  /* ======================= cat / tac / rev / nl ======================= */

  register('cat', async (ctx, args) => {
    const o = parseOpts(args, { long: { 'number': 'n', 'show-all': 'A', 'squeeze-blank': 's', 'number-nonblank': 'b' } });
    const f = o.flags;
    let n = 0, prevBlank = false;
    return eachInput(ctx, 'cat', o.rest, async (text) => {
      if (!text) return;
      let lines = text.split('\n');
      const endsNl = text.endsWith('\n');
      if (endsNl) lines.pop();
      const out = [];
      for (const l of lines) {
        const blank = l === '';
        if (f.has('s') && blank && prevBlank) continue;
        prevBlank = blank;
        let s = l;
        if (f.has('A') || f.has('E')) s = s.replace(/\t/g, f.has('A') ? '^I' : '\t') + '$';
        if (f.has('b')) { if (!blank) s = `${String(++n).padStart(6)}\t${s}`; }
        else if (f.has('n')) s = `${String(++n).padStart(6)}\t${s}`;
        out.push(s);
      }
      ctx.out(out.join('\n') + (endsNl ? '\n' : ''));
    });
  }, 'cat - concatenate files and print on the standard output\n\nUsage: cat [OPTION]... [FILE]...\n\nWith no FILE, read standard input. Typing  cat > file  lets you type text and end with Ctrl+D.\n\n  -n, --number   number all output lines\n  -b             number nonempty output lines\n  -s             suppress repeated empty output lines\n  -A             show line ends as $ and tabs as ^I');

  register('tac', async (ctx, args) => eachInput(ctx, 'tac', args.filter(a => !a.startsWith('-')), async (t) => ctx.out(linesOf(t).reverse().join('\n') + (t ? '\n' : ''))),
    'tac - concatenate and print files in reverse\n\nUsage: tac [FILE]...');
  register('rev', async (ctx, args) => eachInput(ctx, 'rev', args, async (t) => ctx.out(linesOf(t).map(l => [...l].reverse().join('')).join('\n') + (t ? '\n' : ''))),
    'rev - reverse lines characterwise\n\nUsage: rev [FILE]...');
  register('nl', async (ctx, args) => {
    let n = 0;
    return eachInput(ctx, 'nl', args.filter(a => !a.startsWith('-')), async (t) => ctx.out(linesOf(t).map(l => l === '' ? '' : `${String(++n).padStart(6)}\t${l}`).join('\n') + (t ? '\n' : '')));
  }, 'nl - number lines of files\n\nUsage: nl [FILE]...');

  /* ======================= head / tail ======================= */

  const headTail = (isHead) => async (ctx, args) => {
    const name = isHead ? 'head' : 'tail';
    const o = parseOpts(args, { withArg: 'nc', numeric: 'n', longArg: { lines: 'n', bytes: 'c' }, long: { quiet: 'q', verbose: 'v', follow: 'f' } });
    let nStr = o.vals.n !== undefined ? String(o.vals.n) : '10';
    const bytes = o.vals.c !== undefined ? parseInt(o.vals.c, 10) : null;
    if (bytes === null && !/^[+-]?\d+$/.test(nStr)) { ctx.err(`${name}: invalid number of lines: '${nStr}'\n`); return 1; }
    const files = o.rest;
    const multi = files.length > 1 && !o.flags.has('q');
    let first = true;
    let followNode = null;
    const code = await eachInput(ctx, name, files, async (text, label, node) => {
      if ((multi || o.flags.has('v')) && label) { ctx.out(`${first ? '' : '\n'}==> ${label} <==\n`); }
      first = false;
      if (bytes !== null) { ctx.out(isHead ? text.slice(0, bytes) : text.slice(Math.max(0, text.length - bytes))); return; }
      const lines = linesOf(text);
      let sel;
      if (isHead) { const k = parseInt(nStr, 10); sel = k < 0 ? lines.slice(0, Math.max(0, lines.length + k)) : lines.slice(0, k); }
      else if (nStr.startsWith('+')) sel = lines.slice(Math.max(0, parseInt(nStr.slice(1), 10) - 1));
      else { const k = Math.abs(parseInt(nStr, 10)); sel = k === 0 ? [] : lines.slice(-k); }
      if (sel.length) ctx.out(sel.join('\n') + '\n');
      if (node) followNode = { node, len: (node.content || '').length };
    });
    if (!isHead && o.flags.has('f') && followNode && ctx.ctrl) {
      // follow appended data until interrupted (Ctrl+C / kill)
      for (;;) {
        await new Promise(r => setTimeout(r, 300));
        if (ctx.ctrl.paused) await ctx.ctrl.waitResume();
        if (ctx.ctrl.killed) break;
        const cur = followNode.node.content || '';
        if (cur.length > followNode.len) { ctx.term.write(cur.slice(followNode.len)); followNode.len = cur.length; }
      }
    }
    return code;
  };
  register('head', headTail(true), 'head - output the first part of files\n\nUsage: head [OPTION]... [FILE]...\n\n  -n, --lines=N   print the first N lines instead of the first 10 (head -5 also works)\n  -c, --bytes=N   print the first N bytes');
  register('tail', headTail(false), 'tail - output the last part of files\n\nUsage: tail [OPTION]... [FILE]...\n\n  -n, --lines=N   output the last N lines, instead of the last 10 (tail -5 also works)\n  -n +N           output starting with line N\n  -c, --bytes=N   output the last N bytes\n  -f, --follow    output appended data as the file grows (Ctrl+C to stop)');

  /* ======================= wc ======================= */

  register('wc', async (ctx, args) => {
    const o = parseOpts(args, { long: { lines: 'l', words: 'w', bytes: 'c', chars: 'm', 'max-line-length': 'L' } });
    const f = o.flags;
    const all = !f.has('l') && !f.has('w') && !f.has('c') && !f.has('m') && !f.has('L');
    const rows = [];
    const code = await eachInput(ctx, 'wc', o.rest, async (t, label) => {
      const lines = (t.match(/\n/g) || []).length;
      const words = t.trim() ? t.trim().split(/\s+/).length : 0;
      const maxl = Math.max(0, ...t.split('\n').map(l => l.length));
      rows.push({ lines, words, bytes: Buffer_len(t), chars: [...t].length, maxl, label: o.rest.length ? label : '' });
    });
    if (rows.length > 1) rows.push({ lines: rows.reduce((a, r) => a + r.lines, 0), words: rows.reduce((a, r) => a + r.words, 0), bytes: rows.reduce((a, r) => a + r.bytes, 0), chars: rows.reduce((a, r) => a + r.chars, 0), maxl: Math.max(...rows.map(r => r.maxl)), label: 'total' });
    const cols = [];
    if (all || f.has('l')) cols.push('lines');
    if (all || f.has('w')) cols.push('words');
    if (f.has('m')) cols.push('chars');
    if (all || f.has('c')) cols.push('bytes');
    if (f.has('L')) cols.push('maxl');
    const width = cols.length === 1 && !o.rest.length ? 0 : Math.max(...rows.map(r => Math.max(...cols.map(c => String(r[c]).length))));
    for (const r of rows) ctx.out(cols.map(c => cols.length === 1 && !r.label && false ? String(r[c]) : String(r[c]).padStart(cols.length === 1 ? 0 : width)).join(' ') + (r.label ? ' ' + r.label : '') + '\n');
    return code;
  }, 'wc - print newline, word, and byte counts for each file\n\nUsage: wc [OPTION]... [FILE]...\n\n  -l, --lines   print the newline counts\n  -w, --words   print the word counts\n  -c, --bytes   print the byte counts\n  -m, --chars   print the character counts\n  -L            print the maximum line length');
  function Buffer_len(s) { return new TextEncoder().encode(s).length; }

  /* ======================= sort / uniq ======================= */

  register('sort', async (ctx, args) => {
    const o = parseOpts(args, { withArg: 'kto', longArg: { key: 'k', 'field-separator': 't', output: 'o' }, long: { reverse: 'r', unique: 'u', numeric: 'n', 'ignore-case': 'f', 'human-numeric-sort': 'h', 'version-sort': 'V', 'stable': 's' } });
    const f = o.flags;
    let all = [];
    const code = await eachInput(ctx, 'sort', o.rest, async (t) => { all.push(...linesOf(t)); });
    const sep = o.vals.t;
    const keys = (o.multi.k || []).map(k => {
      const m = /^(\d+)(?:\.(\d+))?(?:,(\d+)(?:\.(\d+))?)?([bdfghinMRrV]*)$/.exec(k);
      return m ? { from: parseInt(m[1], 10), to: m[3] ? parseInt(m[3], 10) : null, mods: m[5] || '' } : { from: 1, to: null, mods: '' };
    });
    const field = (line, k) => {
      const parts = sep ? line.split(sep) : line.split(/(?<=\S)(?=\s)/);
      const sl = parts.slice(k.from - 1, k.to === null ? undefined : k.to);
      let s = sl.join(sep || '');
      if (!sep) s = s.replace(/^\s+/, '');
      return s;
    };
    const hnum = (s) => { const m = /^\s*([-+]?[\d.]+)\s*([KMGTPE]?)/i.exec(s); if (!m) return 0; return parseFloat(m[1]) * Math.pow(1024, 'KMGTPE'.indexOf(m[2].toUpperCase()) + 1 || 1); };
    const cmpVal = (a, b, mods) => {
      if (mods.includes('n') || f.has('n')) { const x = parseFloat(a) || 0, y = parseFloat(b) || 0; return x - y; }
      if (mods.includes('h') || f.has('h')) return hnum(a) - hnum(b);
      if (mods.includes('V') || f.has('V')) return a.localeCompare(b, undefined, { numeric: true });
      if (mods.includes('f') || f.has('f')) { a = a.toLowerCase(); b = b.toLowerCase(); }
      if (mods.includes('b') || f.has('b')) { a = a.trim(); b = b.trim(); }
      return a < b ? -1 : a > b ? 1 : 0;
    };
    const lc = (a, b) => a.localeCompare(b, 'en');
    const cmp = (a, b) => {
      for (const k of keys) {
        let c = cmpVal(field(a, k), field(b, k), k.mods);
        if (k.mods.includes('r')) c = -c;
        if (c) return c;
      }
      if (!keys.length) {
        if (f.has('n') || f.has('h') || f.has('V')) { const c = cmpVal(a, b, ''); if (c) return c; }
        else if (f.has('f')) { const c = a.toLowerCase().localeCompare(b.toLowerCase(), 'en'); if (c) return c; }
        else { const c = lc(a, b); if (c) return c; }
      }
      if (f.has('s')) return 0;
      return keys.length || f.has('n') ? (a < b ? -1 : a > b ? 1 : 0) : 0;
    };
    all = all.map((l, i) => [l, i]).sort((x, y) => { const c = cmp(x[0], y[0]); return (f.has('r') ? -c : c) || x[1] - y[1]; }).map(x => x[0]);
    if (f.has('u')) { const out = []; for (const l of all) if (!out.length || cmp(out[out.length - 1], l) !== 0) out.push(l); all = out; }
    const text = all.length ? all.join('\n') + '\n' : '';
    if (o.vals.o) {
      const abs = P(ctx, o.vals.o);
      const info = ctx.fs.parentOf(abs);
      if (!info || !ctx.fs.can(info.parent, 'w', ctx.user)) { ctx.err(`sort: open failed: ${o.vals.o}: Permission denied\n`); return 2; }
      ctx.fs.writeFile(abs, text, { owner: ctx.user, group: ctx.fs.primaryGroupOf(ctx.user) });
    } else ctx.out(text);
    return code;
  }, 'sort - sort lines of text files\n\nUsage: sort [OPTION]... [FILE]...\n\n  -n, --numeric-sort   compare according to string numerical value\n  -r, --reverse        reverse the result of comparisons\n  -u, --unique         output only the first of equal lines\n  -k, --key=POS        sort via a key; for example -k2 sorts by the second field\n  -t, --field-separator=SEP   use SEP instead of whitespace between fields\n  -f, --ignore-case    fold lower case to upper case characters\n  -h                   compare human readable numbers (2K 1G)\n  -o, --output=FILE    write result to FILE instead of standard output');

  register('uniq', async (ctx, args) => {
    const o = parseOpts(args, { long: { count: 'c', repeated: 'd', unique: 'u', 'ignore-case': 'i' } });
    const f = o.flags;
    const files = o.rest.slice(0, 1);
    const code = await eachInput(ctx, 'uniq', files, async (t) => {
      const groups = [];
      for (const l of linesOf(t)) {
        const key = f.has('i') ? l.toLowerCase() : l;
        const last = groups[groups.length - 1];
        if (last && last.key === key) last.n++; else groups.push({ key, line: l, n: 1 });
      }
      for (const g of groups) {
        if (f.has('d') && g.n < 2) continue;
        if (f.has('u') && g.n > 1) continue;
        ctx.out((f.has('c') ? String(g.n).padStart(7) + ' ' : '') + g.line + '\n');
      }
    });
    return code;
  }, 'uniq - report or omit repeated lines\n\nUsage: uniq [OPTION]... [INPUT]\n\nFilters ADJACENT matching lines, so the input usually needs sorting first (sort | uniq).\n\n  -c, --count      prefix lines by the number of occurrences\n  -d, --repeated   only print duplicate lines\n  -u, --unique     only print unique lines\n  -i               ignore differences in case');

  /* ======================= cut / tr / paste ======================= */

  function parseRanges(spec) {
    const out = [];
    for (const part of spec.split(',')) {
      const m = /^(\d*)-(\d*)$/.exec(part);
      if (m) out.push([m[1] ? parseInt(m[1], 10) : 1, m[2] ? parseInt(m[2], 10) : Infinity]);
      else if (/^\d+$/.test(part)) out.push([parseInt(part, 10), parseInt(part, 10)]);
      else return null;
    }
    return out;
  }
  register('cut', async (ctx, args) => {
    const o = parseOpts(args, { withArg: 'dfcb', longArg: { delimiter: 'd', fields: 'f', characters: 'c', bytes: 'b' }, long: { 'only-delimited': 's', complement: 'C' } });
    const spec = o.vals.f || o.vals.c || o.vals.b;
    if (!spec) { ctx.err("cut: you must specify a list of bytes, characters, or fields\nTry 'cut --help' for more information.\n"); return 1; }
    const ranges = parseRanges(spec);
    if (!ranges) { ctx.err('cut: invalid byte, character or field list\n'); return 1; }
    const delim = o.vals.d !== undefined ? o.vals.d : '\t';
    const inR = (i) => ranges.some(([a, b]) => i >= a && i <= b);
    return eachInput(ctx, 'cut', o.rest, async (t) => {
      for (const l of linesOf(t)) {
        if (o.vals.f) {
          if (!l.includes(delim)) { if (!o.flags.has('s')) ctx.out(l + '\n'); continue; }
          const parts = l.split(delim);
          const sel = parts.filter((_, i) => inR(i + 1) !== o.flags.has('C'));
          ctx.out(sel.join(delim) + '\n');
        } else {
          const chars = [...l];
          ctx.out(chars.filter((_, i) => inR(i + 1) !== o.flags.has('C')).join('') + '\n');
        }
      }
    });
  }, 'cut - remove sections from each line of files\n\nUsage: cut OPTION... [FILE]...\n\n  -d, --delimiter=DELIM   use DELIM instead of TAB for field delimiter\n  -f, --fields=LIST       select only these fields (1,3  or  2-  or  1-3)\n  -c, --characters=LIST   select only these characters\n  --complement            select all but the listed parts');

  function expandSet(s) {
    s = s.replace(/\[:(\w+):\]/g, (m, c) => ({ upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', lower: 'abcdefghijklmnopqrstuvwxyz', digit: '0123456789', alpha: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz', alnum: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789', space: ' \t\n\r\v\f', punct: '!"#$%&\'()*+,-./:;<=>?@[\\]^_`{|}~' }[c] || ''));
    s = s.replace(/\\n/g, '\n').replace(/\\t/g, '\t').replace(/\\\\/g, '\\');
    let out = '';
    for (let i = 0; i < s.length; i++) {
      if (s[i + 1] === '-' && i + 2 < s.length) { for (let c = s.charCodeAt(i); c <= s.charCodeAt(i + 2); c++) out += String.fromCharCode(c); i += 2; }
      else out += s[i];
    }
    return out;
  }
  register('tr', async (ctx, args) => {
    const o = parseOpts(args, { long: { delete: 'd', 'squeeze-repeats': 's', complement: 'c' } });
    const f = o.flags;
    if (!o.rest.length) { ctx.err("tr: missing operand\nTry 'tr --help' for more information.\n"); return 1; }
    let set1 = expandSet(o.rest[0]);
    const set2 = o.rest[1] !== undefined ? expandSet(o.rest[1]) : '';
    const comp = f.has('c') || f.has('C');
    const inSet1 = (ch) => set1.includes(ch) !== comp;
    let t = ctx.stdin, res = '';
    let last = null;
    for (const ch of t) {
      let c = ch;
      if (f.has('d')) { if (inSet1(c)) continue; }
      else if (set2 && inSet1(c)) { const idx = comp ? set2.length - 1 : set1.indexOf(c); c = set2[Math.min(idx, set2.length - 1)]; }
      if (f.has('s') && last === c && (set2 ? set2.includes(c) : inSet1(c))) continue;
      res += c; last = c;
    }
    ctx.out(res);
    return 0;
  }, 'tr - translate or delete characters\n\nUsage: tr [OPTION]... SET1 [SET2]\n\nReads standard input (use a pipe).\n\n  -d   delete characters in SET1\n  -s   squeeze repeated characters in the last SET\n  -c   use the complement of SET1\n\nExample: echo hello | tr a-z A-Z');

  register('paste', async (ctx, args) => {
    const o = parseOpts(args, { withArg: 'd', long: { serial: 's' }, longArg: { delimiters: 'd' } });
    const dl = [...(o.vals.d || '\t').replace(/\\t/g, '\t').replace(/\\n/g, '\n').replace(/\\0/g, '')];
    const D = dl.length ? dl : [''];
    const cols = [];
    await eachInput(ctx, 'paste', o.rest, async (t) => cols.push(linesOf(t)));
    if (o.flags.has('s')) {
      for (const c of cols) ctx.out(c.map((x, k) => (k ? D[(k - 1) % D.length] : '') + x).join('') + '\n');
      return 0;
    }
    const n = Math.max(0, ...cols.map(c => c.length));
    for (let i = 0; i < n; i++) ctx.out(cols.map((c, k) => (k ? D[(k - 1) % D.length] : '') + (c[i] || '')).join('') + '\n');
    return 0;
  }, 'paste - merge lines of files\n\nUsage: paste [-s] [-d DELIMS] [FILE]...\n\n  -s   paste one file at a time (all lines of a file joined into one line)\n  -d   use these characters instead of TAB between the joined lines\n\nExample: seq 1 4 | paste -sd+   ->   1+2+3+4');

  /* ======================= tee ======================= */

  register('tee', async (ctx, args) => {
    const o = parseOpts(args, { long: { append: 'a' } });
    const text = ctx.stdin;
    let code = 0;
    for (const file of o.rest) {
      const abs = P(ctx, file);
      const node = ctx.fs.lookup(abs);
      const info = ctx.fs.parentOf(abs);
      if (node && node.type === 'dir') { ctx.err(`tee: ${file}: Is a directory\n`); code = 1; continue; }
      if (!info) { ctx.err(`tee: ${file}: No such file or directory\n`); code = 1; continue; }
      if (node ? !ctx.fs.can(node, 'w', ctx.user) : !ctx.fs.can(info.parent, 'w', ctx.user)) { ctx.err(`tee: ${file}: Permission denied\n`); code = 1; continue; }
      if (node) { node.content = (o.flags.has('a') ? node.content : '') + text; node.mtime = Date.now(); }
      else ctx.fs.writeFile(abs, text, { owner: ctx.user, group: ctx.fs.primaryGroupOf(ctx.user) });
    }
    ctx.out(text);
    return code;
  }, 'tee - read from standard input and write to standard output and files\n\nUsage: tee [OPTION]... [FILE]...\n\n  -a, --append   append to the given FILEs, do not overwrite\n\nUseful with sudo: echo "text" | sudo tee /etc/file  (a plain > redirect runs as you, not as root).');

  /* ======================= grep ======================= */

  const grepFn = (variant) => async (ctx, args) => {
    const o = parseOpts(args, { withArg: 'efmABC', longArg: { regexp: 'e', file: 'f', 'max-count': 'm', 'after-context': 'A', 'before-context': 'B', context: 'C', include: 'include', exclude: 'exclude' }, long: { 'ignore-case': 'i', 'invert-match': 'v', count: 'c', 'line-number': 'n', recursive: 'r', 'files-with-matches': 'l', 'files-without-match': 'L', 'word-regexp': 'w', 'line-regexp': 'x', 'only-matching': 'o', quiet: 'q', silent: 'q', 'no-filename': 'h', 'with-filename': 'H', 'extended-regexp': 'E', 'fixed-strings': 'F', 'perl-regexp': 'P', 'no-messages': 's', color: 'color' } });
    const f = o.flags;
    let patterns = (o.multi.e || []).slice();
    const rest = o.rest.slice();
    if (o.vals.f) {
      const fr = ctx.fs.lookup(P(ctx, o.vals.f));
      if (!fr) { ctx.err(`grep: ${o.vals.f}: No such file or directory\n`); return 2; }
      patterns.push(...linesOf(fr.content));
    }
    if (!patterns.length) {
      if (!rest.length) { ctx.err('Usage: grep [OPTION]... PATTERNS [FILE]...\nTry \'grep --help\' for more information.\n'); return 2; }
      patterns = [rest.shift()];
    }
    const fixed = variant === 'fgrep' || f.has('F');
    const ere = variant === 'egrep' || f.has('E') || f.has('P');
    const ic = f.has('i') ? 'i' : '';
    const res = [];
    for (const pat of patterns.flatMap(p => p.includes('\n') ? p.split('\n') : [p])) {
      let re;
      if (fixed) re = new RegExp(pat.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), ic);
      else re = toJsRegex(pat, ere, ic);
      if (!re) { ctx.err(`grep: ${ere ? 'Invalid regular expression' : 'Unmatched ( or \\('}\n`); return 2; }
      if (f.has('w')) re = new RegExp('(?<![\\w])(?:' + re.source + ')(?![\\w])', re.flags);
      if (f.has('x')) re = new RegExp('^(?:' + re.source + ')$', re.flags);
      res.push(re);
    }
    const isMatch = (line) => res.some(r => r.test(line));
    const maxCount = o.vals.m !== undefined ? parseInt(o.vals.m, 10) : Infinity;
    const A = parseInt(o.vals.A || o.vals.C || '0', 10), B = parseInt(o.vals.B || o.vals.C || '0', 10);
    const recursive = f.has('r') || f.has('R');
    const inc = o.vals.include ? new RegExp('^' + ShellParse.globToRegexSrc(o.vals.include) + '$') : null;
    const exc = o.vals.exclude ? new RegExp('^' + ShellParse.globToRegexSrc(o.vals.exclude) + '$') : null;

    let files = rest;
    const targets = [];
    if (!files.length) {
      if (recursive) files = ['.']; else targets.push({ label: '(standard input)', text: ctx.stdin, stdin: true });
    }
    let code = 1;
    for (const fl of files) {
      const abs = P(ctx, fl);
      const node = ctx.fs.lookup(abs);
      if (!node) { if (!f.has('s')) ctx.err(`grep: ${fl}: No such file or directory\n`); code = 2; continue; }
      const addFile = (path, nd) => {
        if (inc && !inc.test(path.split('/').pop())) return;
        if (exc && exc.test(path.split('/').pop())) return;
        if (!ctx.fs.can(nd, 'r', ctx.user)) { if (!f.has('s')) ctx.err(`grep: ${path}: Permission denied\n`); code = 2; return; }
        if ((nd.content || '').startsWith('\x7fELF')) return;
        targets.push({ label: path, text: nd.content || '' });
      };
      if (node.type === 'dir') {
        if (!recursive) { if (!f.has('s')) ctx.err(`grep: ${fl}: Is a directory\n`); continue; }
        const walk = (nd, p) => { for (const [nm, ch] of Object.entries(nd.children).sort()) { const full = (p === '.' ? '' : p.replace(/\/$/, '') + '/') + nm; const display = p === '.' && !fl.startsWith('.') ? full : (p === '.' ? './' + nm : full); if (ch.type === 'dir') { if (ctx.fs.can(ch, 'r', ctx.user)) walk(ch, full); } else if (ch.type === 'file') addFile(fl === '.' ? './' + full.replace(/^\.\//, '') : fl.replace(/\/$/, '') + '/' + full.slice((p === fl ? 0 : 0)), ch); } };
        // simple recursive listing with correct display prefixes
        const rec = (nd, prefix) => { for (const [nm, ch] of Object.entries(nd.children).sort()) { const full = prefix + nm; if (ch.type === 'dir') { if (ctx.fs.can(ch, 'r', ctx.user)) rec(ch, full + '/'); } else if (ch.type === 'file') addFile(full, ch); } };
        void walk; rec(node, fl === '.' && !o.rest.length ? '' : fl.replace(/\/$/, '') + '/');
      } else addFile(fl, node);
    }
    const showName = f.has('H') || (!f.has('h') && (targets.length > 1 || recursive));
    const out = [];
    let anyMatch = false;
    for (const t of targets) {
      const lines = linesOf(t.text);
      let count = 0, printedUpTo = -1, lastPrinted = -1;
      const pre = (ln, sep) => (showName ? t.label + sep : '') + (f.has('n') ? ln + sep : '');
      for (let i = 0; i < lines.length; i++) {
        let m = isMatch(lines[i]);
        if (f.has('v')) m = !m;
        if (!m) continue;
        if (count >= maxCount) break;
        count++; anyMatch = true;
        if (f.has('q')) return 0;
        if (f.has('l') || f.has('L') || f.has('c')) continue;
        if (B || A) {
          for (let j = Math.max(i - B, printedUpTo + 1); j < i; j++) { if (lastPrinted !== -1 && j > lastPrinted + 1 && !(j === printedUpTo + 1)) out.push('--'); out.push(pre(j + 1, '-') + lines[j]); lastPrinted = j; }
          if (lastPrinted !== -1 && i - B > lastPrinted + 1 && B) out.splice(out.length, 0);
        }
        if (f.has('o')) { for (const r of res) { const g = new RegExp(r.source, r.flags.includes('g') ? r.flags : r.flags + 'g'); let mm; while ((mm = g.exec(lines[i])) && mm[0] !== '') out.push(pre(i + 1, ':') + mm[0]); } }
        else out.push(pre(i + 1, ':') + lines[i]);
        lastPrinted = i; printedUpTo = i;
        for (let j = i + 1; j <= Math.min(i + A, lines.length - 1) && !(isMatch(lines[j]) !== f.has('v')); j++) { out.push(pre(j + 1, '-') + lines[j]); printedUpTo = j; lastPrinted = j; }
      }
      if (f.has('c')) out.push((showName ? t.label + ':' : '') + count);
      if (f.has('l') && count) out.push(t.label);
      if (f.has('L') && !count) out.push(t.label);
    }
    if (out.length) ctx.out(out.join('\n') + '\n');
    return (anyMatch || (f.has('L') && out.length)) ? 0 : (code === 2 ? 2 : 1);
  };
  const GREP_MAN = 'grep - print lines that match patterns\n\nUsage: grep [OPTION]... PATTERNS [FILE]...\n\nSearches for PATTERNS in each FILE (or standard input).\n\n  -i, --ignore-case      ignore case distinctions\n  -v, --invert-match     select non-matching lines\n  -c, --count            print only a count of matching lines\n  -n, --line-number      prefix each line of output with its line number\n  -r, --recursive        read all files under each directory\n  -l, --files-with-matches   print only names of files with matches\n  -w, --word-regexp      match only whole words\n  -o, --only-matching    show only the matching part of the line\n  -E, --extended-regexp  PATTERNS are extended regular expressions (| + ? () {})\n  -F, --fixed-strings    PATTERNS are plain strings\n  -A/-B/-C NUM           print NUM lines of trailing/leading/surrounding context\n  -q, --quiet            suppress output; exit status only\n\nREGULAR EXPRESSIONS: ^ start of line, $ end of line, . any character, * repeat, [abc] one of.';
  register('grep', grepFn('grep'), GREP_MAN);
  register('egrep', grepFn('egrep'), 'egrep - same as grep -E');
  register('fgrep', grepFn('fgrep'), 'fgrep - same as grep -F');

  /* ======================= sed ======================= */

  function parseSed(script, ere) {
    let i = 0;
    const n = script.length;
    const cmds = [];
    const stack = [];
    const ws = () => { while (i < n && /[\s;]/.test(script[i])) i++; };
    const readDelimited = (delim) => {
      let s = '';
      while (i < n && script[i] !== delim) {
        if (script[i] === '\\' && i + 1 < n) {
          if (script[i + 1] === delim) { s += delim; i += 2; continue; }
          s += script[i] + script[i + 1]; i += 2; continue;
        }
        s += script[i++];
      }
      if (i >= n) throw new Error('unterminated `s\' command');
      i++;
      return s;
    };
    const re = (p, fl) => { const r = toJsRegex(p, ere, fl); if (!r) throw new Error('invalid regular expression'); return r; };
    const readAddr = () => {
      if (i >= n) return null;
      const c = script[i];
      if (/\d/.test(c)) {
        let s = ''; while (i < n && /\d/.test(script[i])) s += script[i++];
        if (script[i] === '~') { i++; let st = ''; while (i < n && /\d/.test(script[i])) st += script[i++]; return { type: 'step', first: parseInt(s, 10), step: parseInt(st, 10) }; }
        return { type: 'line', n: parseInt(s, 10) };
      }
      if (c === '$') { i++; return { type: 'last' }; }
      if (c === '/' || c === '\\') {
        let d = '/';
        if (c === '\\') { i++; d = script[i]; }
        i++;
        const p = readDelimited(d);
        let fl = '';
        while (script[i] === 'I') { fl += 'i'; i++; }
        return { type: 're', re: p === '' ? null : re(p, fl) };
      }
      return null;
    };
    while (true) {
      ws();
      if (i >= n) break;
      if (script[i] === '}') { i++; const blk = stack.pop(); if (!blk) throw new Error('unexpected `}\''); blk.endIdx = cmds.length - 1; continue; }
      const cmd = { a1: null, a2: null, neg: false };
      cmd.a1 = readAddr();
      if (cmd.a1 && script[i] === ',') {
        i++;
        if (script[i] === '+') { i++; let s = ''; while (/\d/.test(script[i] || '')) s += script[i++]; cmd.a2 = { type: 'plus', n: parseInt(s, 10) }; }
        else cmd.a2 = readAddr();
      }
      while (script[i] === ' ') i++;
      if (script[i] === '!') { cmd.neg = true; i++; while (script[i] === ' ') i++; }
      const c = script[i++];
      if (c === undefined) throw new Error('missing command');
      cmd.c = c;
      if (c === '{') { cmd.block = true; cmds.push(cmd); stack.push(cmd); cmd.end = null; continue; }
      if (c === 's') {
        const d = script[i++];
        const pat = readDelimited(d);
        const repl = readDelimited(d);
        let flags = '';
        while (i < n && /[gpiImMe0-9w]/.test(script[i])) { flags += script[i]; i++; }
        const num = /\d+/.exec(flags);
        cmd.re = re(pat, flags.includes('i') || flags.includes('I') ? 'i' : '');
        cmd.pat = pat;
        cmd.repl = repl; cmd.g = flags.includes('g'); cmd.p = flags.includes('p'); cmd.nth = num ? parseInt(num[0], 10) : 0;
      } else if (c === 'y') {
        const d = script[i++];
        const a = readDelimited(d).replace(/\\n/g, '\n'), b = readDelimited(d).replace(/\\n/g, '\n');
        if (a.length !== b.length) throw new Error('strings for `y\' command are different lengths');
        cmd.map = {}; for (let k = 0; k < a.length; k++) cmd.map[a[k]] = b[k];
      } else if (c === 'a' || c === 'i' || c === 'c') {
        while (script[i] === ' ') i++;
        if (script[i] === '\\') { i++; if (script[i] === '\n') i++; else while (script[i] === ' ') i++; }
        let text = '';
        while (i < n && script[i] !== '\n') { if (script[i] === '\\' && i + 1 < n) { text += script[i + 1]; i += 2; } else text += script[i++]; }
        cmd.text = text;
      } else if (c === 'r' || c === 'w') {
        let fn = ''; while (i < n && script[i] !== '\n') fn += script[i++];
        cmd.file = fn.trim();
      } else if ('pdqQ=nNDPhHgGxl'.includes(c)) {
        if ((c === 'q' || c === 'Q') && /\d/.test(script[i] || '')) { let s = ''; while (/\d/.test(script[i] || '')) s += script[i++]; cmd.exit = parseInt(s, 10); }
      } else throw new Error(`unknown command: \`${c}'`);
      cmds.push(cmd);
    }
    if (stack.length) throw new Error('unmatched `{\'');
    return cmds;
  }

  async function runSed(ctx, cmds, opts, inputs) {
    // inputs: array of { text, label, node }
    const quiet = opts.quiet;
    let hold = '';
    let exitCode = 0, quit = false;
    const results = [];
    for (const inp of inputs) {
      const lines = linesOf(inp.text);
      const outLines = [];
      const state = cmds.map(() => ({ active: false, endAt: null, done: false }));
      let ln = 0;
      let idx = 0;
      let appendQ = [];
      const total = lines.length;
      let ps, nextLine = () => (idx < lines.length ? lines[idx++] : null);
      while (!quit && (ps = nextLine()) !== null) {
        ln = idx;
        let deleted = false, autoprint = !quiet;
        const isLast = idx >= total;
        let pc = 0;
        const matchAddr = (a) => {
          if (a.type === 'line') return ln === a.n;
          if (a.type === 'last') return isLast;
          if (a.type === 'step') return a.step === 0 ? ln === a.first : ln >= a.first && (ln - a.first) % a.step === 0;
          if (a.type === 're') return a.re ? a.re.test(ps) : (opts.lastRe ? opts.lastRe.test(ps) : false);
          return false;
        };
        const selected = (cmd, si) => {
          let sel;
          if (!cmd.a1) sel = true;
          else if (!cmd.a2) sel = matchAddr(cmd.a1);
          else {
            const st = state[si];
            if (st.active) {
              sel = true;
              if (cmd.a2.type === 'line') { if (ln >= cmd.a2.n) st.active = false; }
              else if (cmd.a2.type === 'plus') { if (ln >= st.endAt) st.active = false; }
              else if (cmd.a2.type === 'last') { if (isLast) st.active = false; }
              else if (matchAddr(cmd.a2)) st.active = false;
            } else if (matchAddr(cmd.a1)) {
              sel = true;
              if (cmd.a2.type === 'line') st.active = ln < cmd.a2.n;
              else if (cmd.a2.type === 'plus') { st.endAt = ln + cmd.a2.n; st.active = cmd.a2.n > 0; }
              else if (cmd.a2.type === 'last') st.active = !isLast;
              else st.active = true;
            } else sel = false;
          }
          return cmd.neg ? !sel : sel;
        };
        let restart = false;
        do {
          restart = false;
          pc = 0;
          while (pc < cmds.length) {
            const cmd = cmds[pc];
            const sel = selected(cmd, pc);
            if (cmd.block) { if (!sel) pc = cmd.endIdx; pc++; continue; }
            if (!sel) { pc++; continue; }
            switch (cmd.c) {
              case 's': {
                let count = 0;
                const g = new RegExp(cmd.re.source, cmd.re.flags.replace('g', '') + 'g');
                const replaced = ps.replace(g, (...m) => {
                  count++;
                  if (cmd.nth && count !== cmd.nth && !(cmd.g && count > cmd.nth)) return m[0];
                  if (!cmd.g && !cmd.nth && count > 1) return m[0];
                  if (cmd.nth && !cmd.g && count > cmd.nth) return m[0];
                  const groups = m.slice(1, -2).filter(x => typeof x === 'string' || x === undefined);
                  let rep = '';
                  const r = cmd.repl;
                  for (let k = 0; k < r.length; k++) {
                    if (r[k] === '\\' && k + 1 < r.length) {
                      const nx = r[++k];
                      if (/[1-9]/.test(nx)) rep += groups[parseInt(nx, 10) - 1] || '';
                      else if (nx === 'n') rep += '\n'; else if (nx === 't') rep += '\t'; else if (nx === '&') rep += '&'; else rep += nx;
                    } else if (r[k] === '&') rep += m[0];
                    else rep += r[k];
                  }
                  return rep;
                });
                if (replaced !== ps) { ps = replaced; opts.substituted = true; if (cmd.p) outLines.push(ps); }
                break;
              }
              case 'p': outLines.push(ps); break;
              case 'd': deleted = true; pc = cmds.length; break;
              case 'D': { const nl = ps.indexOf('\n'); if (nl === -1) deleted = true; else { ps = ps.slice(nl + 1); restart = true; } pc = cmds.length; break; }
              case 'P': outLines.push(ps.split('\n')[0]); break;
              case 'q': quit = true; if (cmd.exit) exitCode = cmd.exit; pc = cmds.length; break;
              case 'Q': quit = true; deleted = true; autoprint = false; if (cmd.exit) exitCode = cmd.exit; pc = cmds.length; break;
              case '=': outLines.push(String(ln)); break;
              case 'y': ps = [...ps].map(ch => cmd.map[ch] !== undefined ? cmd.map[ch] : ch).join(''); break;
              case 'a': appendQ.push(cmd.text); break;
              case 'i': outLines.push(cmd.text); break;
              case 'c': deleted = true; if (!cmd.a2 || !state[pc].active) outLines.push(cmd.text); pc = cmds.length; break;
              case 'n': { if (autoprint && !deleted) outLines.push(ps); const nx = nextLine(); if (nx === null) { quit = true; autoprint = false; pc = cmds.length; } else { ps = nx; ln = idx; } break; }
              case 'N': { const nx = nextLine(); if (nx === null) { pc = cmds.length; } else { ps += '\n' + nx; ln = idx; } break; }
              case 'h': hold = ps; break;
              case 'H': hold += '\n' + ps; break;
              case 'g': ps = hold; break;
              case 'G': ps += '\n' + hold; break;
              case 'x': { const t = ps; ps = hold; hold = t; break; }
              case 'l': outLines.push(ps.replace(/\t/g, '\\t') + '$'); break;
              case 'r': { const fr = ctx.fs.lookup(P(ctx, cmd.file)); if (fr) appendQ.push((fr.content || '').replace(/\n$/, '')); break; }
            }
            pc++;
          }
        } while (restart);
        if (!deleted && autoprint) outLines.push(ps);
        if (appendQ.length) { outLines.push(...appendQ); appendQ = []; }
      }
      results.push({ inp, text: outLines.length ? outLines.join('\n') + '\n' : '' });
      if (quit) break;
    }
    return { results, exitCode };
  }

  register('sed', async (ctx, args) => {
    const o = parseOpts(args, { withArg: 'ef', longArg: { expression: 'e', file: 'f' }, long: { quiet: 'n', silent: 'n', 'regexp-extended': 'E', 'in-place': 'i', separate: 's' } });
    // -i[SUFFIX] and -n combos: handled in parseOpts as flags; detect suffix form
    let inPlace = o.flags.has('i'), suffix = '';
    for (const a of args) { const m = /^-i(.+)$/.exec(a); if (m && !/^-i[nErs]+$/.test(a) && !a.startsWith('--')) { inPlace = true; suffix = m[1]; } const m2 = /^--in-place=(.*)$/.exec(a); if (m2) { inPlace = true; suffix = m2[1]; } }
    const ere = o.flags.has('E') || o.flags.has('r');
    const scripts = (o.multi.e || []).slice();
    const files = o.rest.slice();
    if (o.vals.f) { const fr = ctx.fs.lookup(P(ctx, o.vals.f)); if (!fr) { ctx.err(`sed: couldn't open file ${o.vals.f}: No such file or directory\n`); return 1; } scripts.push(fr.content); }
    if (!scripts.length) {
      if (!files.length) { ctx.err('Usage: sed [OPTION]... {script-only-if-no-other-script} [input-file]...\n'); return 1; }
      scripts.push(files.shift());
    }
    let cmds;
    try {
      cmds = parseSed(scripts.join('\n'), ere);
    } catch (e) { ctx.err(`sed: -e expression #1, char ${Math.max(1, scripts.join('\n').length)}: ${e.message}\n`); return 1; }
    const opts = { quiet: o.flags.has('n') };
    const inputs = [];
    if (!files.length) inputs.push({ text: ctx.stdin, label: '-' });
    else for (const fl of files) {
      const r = ctx.fs.lookup(P(ctx, fl));
      if (!r) { ctx.err(`sed: can't read ${fl}: No such file or directory\n`); continue; }
      if (r.type === 'dir') { ctx.err(`sed: couldn't edit ${fl}: not a regular file\n`); continue; }
      if (!ctx.fs.can(r, 'r', ctx.user)) { ctx.err(`sed: can't read ${fl}: Permission denied\n`); continue; }
      inputs.push({ text: r.content || '', label: fl, node: r });
    }
    if (inPlace) {
      let code = 0;
      for (const inp of inputs) {
        const { results } = await runSed(ctx, cmds, opts, [inp]);
        const info = ctx.fs.parentOf(P(ctx, inp.label));
        if (!ctx.fs.can(inp.node, 'w', ctx.user) || !ctx.fs.can(info.parent, 'w', ctx.user)) { ctx.err(`sed: couldn't open temporary file ${inp.label.replace(/[^/]*$/, '')}sedXXXXXX: Permission denied\n`); code = 4; continue; }
        if (suffix) ctx.fs.writeFile(P(ctx, inp.label.replace(/[^/]*$/, (b) => suffix.includes('*') ? suffix.replace(/\*/g, b) : b + suffix)), inp.node.content, { owner: ctx.user, group: ctx.fs.primaryGroupOf(ctx.user) });
        inp.node.content = results[0].text; inp.node.mtime = Date.now();
      }
      return code;
    }
    // multiple files without -s are one continuous stream
    const merged = inputs.length > 1 ? [{ text: inputs.map(x => x.text.endsWith('\n') || !x.text ? x.text : x.text + '\n').join(''), label: '-' }] : inputs;
    const { results, exitCode } = await runSed(ctx, cmds, opts, merged);
    for (const r of results) ctx.out(r.text);
    return exitCode;
  }, 'sed - stream editor for filtering and transforming text\n\nUsage: sed [OPTION]... SCRIPT [FILE]...\n\n  -n, --quiet     suppress automatic printing of the pattern space\n  -i[SUFFIX]      edit files in place (makes a backup if SUFFIX is supplied)\n  -E, -r          use extended regular expressions\n  -e SCRIPT       add the script to the commands to be executed\n\nCOMMON SCRIPTS\n  s/old/new/      replace the first "old" on each line with "new"\n  s/old/new/g     replace every "old" on each line\n  3p              print line 3        (use -n to print only that line)\n  2,4p            print lines 2 through 4\n  /regex/p        print lines matching regex\n  /regex/d        delete lines matching regex\n  $d              delete the last line\n\nExample: sed -i \'s/8080/9090/\' config.txt');

  /* ======================= xargs / expr ======================= */

  register('xargs', async (ctx, args) => {
    const o = parseOpts(args, { withArg: 'nIL', long: { null: '0' } });
    const cmd = o.rest.length ? o.rest : ['echo'];
    const items = o.flags.has('0') ? ctx.stdin.split('\0').filter(Boolean) : ctx.stdin.split(/\s+/).filter(Boolean);
    if (!items.length) return 0;
    let code = 0;
    if (o.vals.I) {
      for (const it of items) { const c = await ctx.shell.runCommand({ ...ctx, stdin: '' }, cmd.map(a => a.split(o.vals.I).join(it))); if (c) code = 123; }
      return code;
    }
    const per = o.vals.n ? parseInt(o.vals.n, 10) : items.length;
    for (let i = 0; i < items.length; i += per) {
      const c = await ctx.shell.runCommand({ ...ctx, stdin: '' }, [...cmd, ...items.slice(i, i + per)]);
      if (c) code = 123;
    }
    return code;
  }, 'xargs - build and execute command lines from standard input\n\nUsage: xargs [-n MAX] [-I REPL] [COMMAND [ARGS]]\n\nExample: find . -name "*.tmp" | xargs rm');

  register('expr', async (ctx, args) => {
    if (!args.length) { ctx.err("expr: missing operand\nTry 'expr --help' for more information.\n"); return 2; }
    const toks = args.slice();
    let pos = 0;
    const num = (s) => /^-?\d+$/.test(String(s));
    const prim = () => { const t = toks[pos++]; if (t === '(') { const v = or(); pos++; return v; } return t; };
    const mul = () => { let l = prim(); while (['*', '/', '%'].includes(toks[pos])) { const op = toks[pos++]; const r = prim(); l = String(op === '*' ? l * r : op === '/' ? Math.trunc(l / r) : l % r); } return l; };
    const add = () => { let l = mul(); while (['+', '-'].includes(toks[pos])) { const op = toks[pos++]; const r = mul(); l = String(op === '+' ? +l + +r : l - r); } return l; };
    const cmp = () => { let l = add(); while (['=', '==', '!=', '<', '>', '<=', '>='].includes(toks[pos])) { const op = toks[pos++]; const r = add(); const a = num(l) && num(r) ? +l : l, b = num(l) && num(r) ? +r : r; l = String((op === '=' || op === '==' ? a === b : op === '!=' ? a !== b : op === '<' ? a < b : op === '>' ? a > b : op === '<=' ? a <= b : a >= b) ? 1 : 0); } return l; };
    const and = () => { let l = cmp(); while (toks[pos] === '&') { pos++; const r = cmp(); l = (l !== '0' && l !== '' && r !== '0' && r !== '') ? l : '0'; } return l; };
    const or = () => { let l = and(); while (toks[pos] === '|') { pos++; const r = and(); l = (l !== '0' && l !== '') ? l : r; } return l; };
    let v;
    if (toks[1] === ':') { const re = toJsRegex('^' + toks[2], false); const m = re && re.exec(toks[0]); v = m ? (m[1] !== undefined ? m[1] : String(m[0].length)) : '0'; }
    else if (toks[0] === 'length') v = String(toks[1].length);
    else v = or();
    ctx.out(v + '\n');
    return v === '0' || v === '' ? 1 : 0;
  }, 'expr - evaluate expressions\n\nUsage: expr ARG1 OPERATOR ARG2\n\nExample: expr 2 + 3     (operators + - \\* / % need a space on both sides; quote or escape *)');

  window.toJsRegex = toJsRegex;
})();
