/* File and directory commands (override the simpler versions in commands.js):
   ls stat find chmod chown chgrp cp mv rm mkdir rmdir touch ln readlink
   realpath mktemp du dd fallocate. Error messages follow GNU coreutils. */
'use strict';

(function () {
  const P = (ctx, p) => ctx.fs.norm(p, ctx.cwd, ctx.env.HOME);

  // Resolve a path for an operation. Returns { abs, node, err } where err is an errno-style message.
  function stat(ctx, path, follow = true) {
    const abs = P(ctx, path);
    if (!ctx.fs.canTraverse(abs.split('/').slice(0, -1).join('/') || '/', ctx.user)) return { abs, node: null, err: 'Permission denied' };
    const node = ctx.fs.lookup(abs, follow);
    return { abs, node, err: node ? null : 'No such file or directory' };
  }

  const baseName = (p) => { const t = p.replace(/\/+$/, ''); return t.slice(t.lastIndexOf('/') + 1) || '/'; };
  const isUserDir = (ctx, abs) => abs === ctx.env.HOME || abs.startsWith(ctx.env.HOME + '/');
  const userGroup = (ctx) => ctx.fs.primaryGroupOf ? ctx.fs.primaryGroupOf(ctx.user) : ctx.user;

  function parseOpts(args, spec) {
    // spec: { short: 'abc', withArg: 'nt', long: {name: key}, longArg: {name: key} }
    const o = { flags: new Set(), vals: {}, rest: [] };
    let done = false;
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (done || a === '-' || !a.startsWith('-')) { o.rest.push(a); continue; }
      if (a === '--') { done = true; continue; }
      if (a.startsWith('--')) {
        const eq = a.indexOf('=');
        const name = eq === -1 ? a.slice(2) : a.slice(2, eq);
        if (spec.longArg && spec.longArg[name]) { o.vals[spec.longArg[name]] = eq === -1 ? args[++i] : a.slice(eq + 1); }
        else if (spec.long && spec.long[name]) o.flags.add(spec.long[name]);
        else o.flags.add(name);
        continue;
      }
      for (let k = 1; k < a.length; k++) {
        const c = a[k];
        if (spec.withArg && spec.withArg.includes(c)) {
          o.vals[c] = a.length > k + 1 ? a.slice(k + 1) : args[++i];
          break;
        }
        o.flags.add(c);
      }
    }
    return o;
  }

  /* ======================= ls ======================= */

  function lsSortKey(n) { return n.replace(/^\.+/, '').toLowerCase(); }
  function lsCompare(a, b) {
    const ka = lsSortKey(a), kb = lsSortKey(b);
    const c = ka.localeCompare(kb, 'en', { sensitivity: 'base' });
    if (c !== 0) return c;
    return a < b ? -1 : a > b ? 1 : 0;
  }

  function humanSize(n, si) {
    const base = si ? 1000 : 1024;
    if (n < base) return String(n);
    const units = ['K', 'M', 'G', 'T'];
    let v = n;
    for (const u of units) {
      v /= base;
      if (v < base || u === 'T') {
        const r = v < 10 ? Math.ceil(v * 10) / 10 : Math.ceil(v);
        return (r < 10 ? r.toFixed(1) : String(r)).replace(/\.0$/, '') + u;
      }
    }
    return String(n);
  }

  function columnize(items, width) {
    // GNU ls: fill columns top-to-bottom, as many columns as fit within `width`
    if (!items.length) return [];
    const lens = items.map(s => s.visible);
    const n = items.length;
    let best = null;
    for (let cols = Math.min(n, Math.max(1, Math.floor(width / 3))); cols >= 1; cols--) {
      const rows = Math.ceil(n / cols);
      const widths = [];
      for (let c = 0; c < cols; c++) {
        let w = 0;
        for (let r = 0; r < rows; r++) { const i = c * rows + r; if (i < n) w = Math.max(w, lens[i]); }
        widths.push(w);
      }
      const total = widths.reduce((a, b) => a + b, 0) + 2 * (cols - 1);
      if (total <= width || cols === 1) { best = { cols, rows, widths }; break; }
    }
    const lines = [];
    for (let r = 0; r < best.rows; r++) {
      let line = '';
      for (let c = 0; c < best.cols; c++) {
        const i = c * best.rows + r;
        if (i >= n) break;
        line += items[i].text;
        const isLast = (c + 1) * best.rows + r >= n;
        if (!isLast) line += ' '.repeat(best.widths[c] - lens[i] + 2);
      }
      lines.push(line);
    }
    return lines;
  }

  register('ls', async (ctx, args) => {
    const o = parseOpts(args, { withArg: 'wI', long: { all: 'a', 'almost-all': 'A', 'human-readable': 'h', recursive: 'R', directory: 'd', reverse: 'r', classify: 'F', inode: 'i', 'no-group': 'G', si: 'H' } });
    const f = o.flags;
    const long = f.has('l') || f.has('g') || f.has('o') || f.has('n');
    const showAll = f.has('a'), almost = f.has('A');
    const human = f.has('h'), numeric = f.has('n');
    const one = f.has('1');
    const paths = o.rest.length ? o.rest : ['.'];
    const out = [];
    let code = 0;
    const tty = ctx.interactive;
    const width = parseInt(ctx.env.COLUMNS || '80', 10) || 80;

    const sortEntries = (entries) => {
      if (f.has('f')) return entries;
      if (f.has('S')) entries.sort((a, b) => ctx.fs.sizeOf(b[1]) - ctx.fs.sizeOf(a[1]) || lsCompare(a[0], b[0]));
      else if (f.has('t')) entries.sort((a, b) => b[1].mtime - a[1].mtime || lsCompare(a[0], b[0]));
      else if (f.has('X')) entries.sort((a, b) => (a[0].split('.').pop()).localeCompare(b[0].split('.').pop()));
      else entries.sort((a, b) => lsCompare(a[0], b[0]));
      if (f.has('r')) entries.reverse();
      return entries;
    };

    const nameOf = (name, n) => {
      let s = colorName(ctx.fs, n, name);
      if (f.has('F') || f.has('p')) {
        if (n.type === 'dir') s += '/';
        else if (f.has('F') && n.type === 'link') s += '@';
        else if (f.has('F') && (n.mode & 0o111)) s += '*';
      }
      return s;
    };
    const plain = (name, n) => Shell.stripColor(nameOf(name, n));

    const fmtEntry = (name, n) => {
      const nlink = n.type === 'dir' ? 2 + Object.values(n.children).filter(c => c.type === 'dir').length : n.nlink;
      const sizeStr = n.dev ? `${n.dev.major}, ${n.dev.minor}` : (human ? humanSize(ctx.fs.sizeOf(n)) : String(ctx.fs.sizeOf(n)));
      const ownerS = numeric ? String(Acct.uidOf(ctx.fs, n.owner) ?? n.owner) : n.owner;
      const groupS = numeric ? String(Acct.gidOf(ctx.fs, n.group) ?? n.group) : n.group;
      let disp = nameOf(name, n);
      if (n.type === 'link') disp += ' -> ' + n.target;
      return { mode: ctx.fs.modeString(n), nlink: String(nlink), owner: ownerS, group: groupS, size: sizeStr, date: fmtDate(n.mtime), disp, ino: String(n.ino || 0), blocks: Math.max(0, Math.ceil(ctx.fs.sizeOf(n) / 4096) * 4) };
    };

    const emitLong = (entries, showTotal) => {
      const rows = entries.map(([name, n]) => fmtEntry(name, n));
      if (showTotal) out.push(`total ${rows.reduce((a, r) => a + r.blocks, 0)}`);
      const w = (k) => Math.max(0, ...rows.map(r => r[k].length));
      const wl = w('nlink'), wo = w('owner'), wg = w('group'), ws = w('size'), wi = w('ino');
      for (const r of rows) {
        const g = f.has('G') || f.has('o') ? '' : ' ' + r.group.padEnd(wg);
        const ow = f.has('g') ? '' : r.owner.padEnd(wo);
        out.push(`${f.has('i') ? r.ino.padStart(wi) + ' ' : ''}${r.mode} ${r.nlink.padStart(wl)} ${ow}${g} ${r.size.padStart(ws)} ${r.date} ${r.disp}`);
      }
    };

    const emitShort = (entries) => {
      const items = entries.map(([name, n]) => {
        let t = nameOf(name, n);
        let vis = plain(name, n).length;
        if (f.has('i')) { t = (n.ino || 0) + ' ' + t; vis += String(n.ino || 0).length + 1; }
        if (f.has('s')) { const b = Math.ceil(ctx.fs.sizeOf(n) / 4096) * 4; t = b + ' ' + t; vis += String(b).length + 1; }
        return { text: t, visible: vis };
      });
      if (!tty || one) { items.forEach(i => out.push(i.text)); return; }
      out.push(...columnize(items, width));
    };

    const listDir = (display, abs, node, header) => {
      if (!ctx.fs.can(node, 'r', ctx.user)) { ctx.err(`ls: cannot open directory '${display}': Permission denied\n`); code = 2; return; }
      let names = Object.keys(node.children);
      if (!showAll && !almost && !f.has('f')) names = names.filter(n => !n.startsWith('.'));
      const entries = names.map(n => [n, node.children[n]]);
      sortEntries(entries);
      if (showAll) {
        const parent = ctx.fs.lookup(P(ctx, abs + '/..')) || node;
        entries.unshift(['.', node], ['..', parent]);
      }
      if (header) out.push(display + ':');
      if (long) emitLong(entries, true); else emitShort(entries);
      if (f.has('R')) {
        for (const [n, ch] of entries) {
          if (n === '.' || n === '..' || ch.type !== 'dir') continue;
          out.push('');
          listDir((display === '/' ? '' : display) + '/' + n, abs === '/' ? '/' + n : abs + '/' + n, ch, true);
        }
      }
    };

    // files first, then directories (like GNU ls)
    const fileItems = [], dirItems = [];
    for (const path of paths) {
      let r = stat(ctx, path, false);
      // like GNU ls: a symlink named on the command line is shown as a link in long format (or with -d),
      // otherwise a link to a directory is followed and its contents are listed
      if (r.node && r.node.type === 'link' && !long && !f.has('d')) r = stat(ctx, path, true);
      else if (r.node && r.node.type === 'link' && path.endsWith('/')) r = stat(ctx, path, true);
      if (!r.node) { ctx.err(`ls: cannot access '${path}': ${r.err}\n`); code = 2; continue; }
      if (r.node.type === 'dir' && !f.has('d')) dirItems.push({ path, abs: r.abs, node: r.node });
      else fileItems.push([path, r.node]);
    }
    if (fileItems.length) { sortEntries(fileItems); if (long) emitLong(fileItems, false); else emitShort(fileItems); }
    dirItems.sort((a, b) => lsCompare(a.path, b.path));
    dirItems.forEach((d, i) => {
      if (i > 0 || fileItems.length) out.push('');
      listDir(d.path, d.abs, d.node, paths.length > 1 || f.has('R'));
    });
    if (out.length) ctx.out(out.join('\n') + '\n');
    return code;
  }, 'ls - list directory contents\n\nUsage: ls [OPTION]... [FILE]...\n\n  -a, --all            do not ignore entries starting with .\n  -A, --almost-all     do not list implied . and ..\n  -l                   use a long listing format\n  -h                   with -l, print sizes like 1K 234M 2G\n  -d, --directory      list directories themselves, not their contents\n  -t                   sort by modification time, newest first\n  -S                   sort by file size, largest first\n  -r, --reverse        reverse order while sorting\n  -R, --recursive      list subdirectories recursively\n  -F                   append indicator (one of */=>@|) to entries\n  -i                   print the index number (inode) of each file\n  -1                   list one file per line\n  -n                   like -l, but list numeric user and group IDs');

  /* ======================= stat ======================= */

  register('stat', async (ctx, args) => {
    const o = parseOpts(args, { withArg: 'c', longArg: { format: 'c' } });
    if (!o.rest.length) { ctx.err("stat: missing operand\nTry 'stat --help' for more information.\n"); return 1; }
    let code = 0;
    for (const path of o.rest) {
      const r = stat(ctx, path, false);
      if (!r.node) { ctx.err(`stat: cannot statx '${path}': ${r.err}\n`); code = 1; continue; }
      const n = r.node;
      const uid = Acct.uidOf(ctx.fs, n.owner) ?? 0, gid = Acct.gidOf(ctx.fs, n.group) ?? 0;
      const type = n.type === 'dir' ? 'directory' : n.type === 'link' ? 'symbolic link' : (ctx.fs.sizeOf(n) === 0 ? 'regular empty file' : 'regular file');
      const ts = (t) => { const d = new Date(t); const p = (x, w = 2) => String(x).padStart(w, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds() * 1000000 % 1000000000, 9)} +0000`; };
      const octal = (n.mode & 0o7777).toString(8).padStart(4, '0');
      if (o.vals.c) {
        ctx.out(o.vals.c.replace(/%([a-zA-Z%])/g, (m, c) => ({ n: path, s: ctx.fs.sizeOf(n), U: n.owner, G: n.group, u: uid, g: gid, a: octal.replace(/^0+(?=\d)/, ''), A: ctx.fs.modeString(n), F: type, h: n.nlink, i: n.ino, '%': '%', y: ts(n.mtime), Y: Math.floor(n.mtime / 1000) }[c] ?? m)) + '\n');
        continue;
      }
      ctx.out(`  File: ${path}${n.type === 'link' ? ' -> ' + n.target : ''}\n`);
      ctx.out(`  Size: ${String(ctx.fs.sizeOf(n)).padEnd(10)}\tBlocks: ${String(Math.ceil(ctx.fs.sizeOf(n) / 512)).padEnd(10)} IO Block: 4096   ${type}\n`);
      ctx.out(`Device: 8,1\tInode: ${String(n.ino).padEnd(11)} Links: ${n.nlink}\n`);
      ctx.out(`Access: (${octal}/${ctx.fs.modeString(n)})  Uid: (${String(uid).padStart(5)}/${n.owner.padStart(8)})   Gid: (${String(gid).padStart(5)}/${n.group.padStart(8)})\n`);
      ctx.out(`Access: ${ts(n.mtime)}\nModify: ${ts(n.mtime)}\nChange: ${ts(n.mtime)}\n Birth: -\n`);
    }
    return code;
  }, 'stat - display file or file system status\n\nUsage: stat [OPTION]... FILE...\n\n  -c FORMAT   use the specified FORMAT (%n name, %s size, %U owner, %G group, %a octal mode, %A mode string)');

  /* ======================= find ======================= */

  register('find', async (ctx, args) => {
    // split leading paths from the expression
    const starts = [];
    let i = 0;
    while (i < args.length && !args[i].startsWith('-') && args[i] !== '(' && args[i] !== '!') starts.push(args[i++]);
    const expr = args.slice(i);
    if (!starts.length) starts.push('.');

    let maxdepth = Infinity, mindepth = 0;
    // --- parse expression into a tree ---
    let pos = 0;
    const err = (m) => { throw new Error(m); };
    const parseOr = () => { let l = parseAnd(); while (expr[pos] === '-o' || expr[pos] === '-or') { pos++; const r = parseAnd(); const a = l; l = { t: 'or', a, b: r }; } return l; };
    const parseAnd = () => { let l = parseNot(); while (pos < expr.length && expr[pos] !== '-o' && expr[pos] !== '-or' && expr[pos] !== ')') { if (expr[pos] === '-a' || expr[pos] === '-and') pos++; const r = parseNot(); const a = l; l = { t: 'and', a, b: r }; } return l; };
    const parseNot = () => { if (expr[pos] === '!' || expr[pos] === '-not') { pos++; return { t: 'not', a: parseNot() }; } return parsePrimary(); };
    const num = (s) => { const m = /^([+-]?)(\d+)$/.exec(s); if (!m) err(`find: invalid argument \`${s}'`); return { sign: m[1], n: parseInt(m[2], 10) }; };
    const cmpNum = (v, spec) => spec.sign === '+' ? v > spec.n : spec.sign === '-' ? v < spec.n : v === spec.n;
    function parsePrimary() {
      const tok = expr[pos++];
      if (tok === undefined) err('find: missing expression');
      if (tok === '(') { const e = parseOr(); if (expr[pos] !== ')') err("find: missing closing ')'"); pos++; return e; }
      const need = () => { const v = expr[pos++]; if (v === undefined) err(`find: missing argument to \`${tok}'`); return v; };
      switch (tok) {
        case '-name': case '-iname': case '-lname': { const pat = need(); const re = new RegExp('^' + ShellParse.globToRegexSrc(pat) + '$', tok === '-iname' ? 'is' : 's'); return { t: 'test', fn: (c) => re.test(c.name) }; }
        case '-path': case '-ipath': case '-wholename': { const pat = need(); const re = new RegExp('^' + ShellParse.globToRegexSrc(pat) + '$', tok === '-ipath' ? 'is' : 's'); return { t: 'test', fn: (c) => re.test(c.display) }; }
        case '-regex': { const re = new RegExp('^' + need() + '$'); return { t: 'test', fn: (c) => re.test(c.display) }; }
        case '-type': { const ty = need(); return { t: 'test', fn: (c) => ({ f: 'file', d: 'dir', l: 'link' }[ty] === c.node.type) }; }
        case '-user': { const u = need(); return { t: 'test', fn: (c) => c.node.owner === u || String(Acct.uidOf(ctx.fs, c.node.owner)) === u }; }
        case '-group': { const g = need(); return { t: 'test', fn: (c) => c.node.group === g || String(Acct.gidOf(ctx.fs, c.node.group)) === g }; }
        case '-uid': { const s = num(need()); return { t: 'test', fn: (c) => cmpNum(Acct.uidOf(ctx.fs, c.node.owner) ?? 0, s) }; }
        case '-gid': { const s = num(need()); return { t: 'test', fn: (c) => cmpNum(Acct.gidOf(ctx.fs, c.node.group) ?? 0, s) }; }
        case '-nouser': return { t: 'test', fn: (c) => !Acct.user(ctx.fs, c.node.owner) };
        case '-nogroup': return { t: 'test', fn: (c) => !Acct.grp(ctx.fs, c.node.group) };
        case '-perm': {
          let s = need(); let kind = 'exact';
          if (s[0] === '-') { kind = 'all'; s = s.slice(1); } else if (s[0] === '/' || s[0] === '+') { kind = 'any'; s = s.slice(1); }
          let bits;
          if (/^[0-7]+$/.test(s)) bits = parseInt(s, 8);
          else {
            bits = 0;
            for (const cl of s.split(',')) { const m = /^([ugoa]*)([-+=])([rwxst]*)$/.exec(cl); if (!m) err(`find: invalid mode '${s}'`); const who = m[1] || 'a'; let b = (m[3].includes('r') ? 4 : 0) | (m[3].includes('w') ? 2 : 0) | (m[3].includes('x') ? 1 : 0); for (const [ch, sh] of [['u', 6], ['g', 3], ['o', 0]]) if (who.includes(ch) || who.includes('a')) bits |= b << sh; if (m[3].includes('s')) bits |= (who.includes('u') ? 0o4000 : 0) | (who.includes('g') ? 0o2000 : 0); if (m[3].includes('t')) bits |= 0o1000; }
          }
          return { t: 'test', fn: (c) => { const m = c.node.mode & 0o7777; return kind === 'exact' ? m === bits : kind === 'all' ? (m & bits) === bits : (bits === 0 ? true : (m & bits) !== 0); } };
        }
        case '-size': {
          const m = /^([+-]?)(\d+)([bcwkMG]?)$/.exec(need()); if (!m) err('find: invalid -size argument');
          const unit = { '': 512, b: 512, c: 1, w: 2, k: 1024, M: 1048576, G: 1073741824 }[m[3]];
          return { t: 'test', fn: (c) => { const sz = ctx.fs.sizeOf(c.node); const units = Math.ceil(sz / unit); return m[1] === '+' ? units > parseInt(m[2], 10) : m[1] === '-' ? units < parseInt(m[2], 10) : units === parseInt(m[2], 10); } };
        }
        case '-mtime': case '-atime': case '-ctime': { const s = num(need()); return { t: 'test', fn: (c) => cmpNum(Math.floor((Date.now() - c.node.mtime) / 86400000), s) }; }
        case '-mmin': case '-amin': case '-cmin': { const s = num(need()); return { t: 'test', fn: (c) => cmpNum(Math.floor((Date.now() - c.node.mtime) / 60000), s) }; }
        case '-newer': { const ref = stat(ctx, need()); return { t: 'test', fn: (c) => ref.node && c.node.mtime > ref.node.mtime }; }
        case '-empty': return { t: 'test', fn: (c) => c.node.type === 'dir' ? Object.keys(c.node.children).length === 0 : ctx.fs.sizeOf(c.node) === 0 };
        case '-readable': return { t: 'test', fn: (c) => ctx.fs.can(c.node, 'r', ctx.user) };
        case '-writable': return { t: 'test', fn: (c) => ctx.fs.can(c.node, 'w', ctx.user) };
        case '-executable': return { t: 'test', fn: (c) => ctx.fs.can(c.node, 'x', ctx.user) };
        case '-true': return { t: 'test', fn: () => true };
        case '-false': return { t: 'test', fn: () => false };
        case '-maxdepth': maxdepth = parseInt(need(), 10); return { t: 'test', fn: () => true };
        case '-mindepth': mindepth = parseInt(need(), 10); return { t: 'test', fn: () => true };
        case '-xdev': case '-mount': case '-depth': case '-follow': case '-noleaf': return { t: 'test', fn: () => true };
        case '-print': return { t: 'action', kind: 'print' };
        case '-print0': return { t: 'action', kind: 'print0' };
        case '-ls': return { t: 'action', kind: 'ls' };
        case '-delete': return { t: 'action', kind: 'delete' };
        case '-prune': return { t: 'test', fn: (c) => { c.prune = true; return true; } };
        case '-quit': return { t: 'action', kind: 'quit' };
        case '-exec': case '-execdir': case '-ok': {
          const cmd = [];
          while (pos < expr.length && expr[pos] !== ';' && expr[pos] !== '+') cmd.push(expr[pos++]);
          if (pos >= expr.length) err('find: missing argument to `-exec\'');
          const plus = expr[pos++] === '+';
          return { t: 'action', kind: 'exec', cmd, plus };
        }
        default: err(`find: unknown predicate \`${tok}'`);
      }
    }
    let tree;
    try {
      tree = expr.length ? parseOr() : null;
      if (pos < expr.length) err(`find: paths must precede expression: \`${expr[pos]}'`);
    } catch (e) { ctx.err(e.message + '\n'); return 1; }

    const hasAction = (t) => !!t && (t.t === 'action' || (t.a && hasAction(t.a)) || (t.b && hasAction(t.b)));
    const implicitPrint = !hasAction(tree);
    const results = [];
    let code = 0, quit = false;
    const plusBatches = new Map();

    const doAction = async (a, c) => {
      switch (a.kind) {
        case 'print': results.push(c.display); return true;
        case 'print0': results.push(c.display + '\0'); return true;
        case 'ls': { const n = c.node; results.push(`${String(n.ino).padStart(8)} ${String(Math.ceil(ctx.fs.sizeOf(n) / 1024)).padStart(4)} ${ctx.fs.modeString(n)} ${String(n.nlink).padStart(3)} ${n.owner.padEnd(8)} ${n.group.padEnd(8)} ${String(ctx.fs.sizeOf(n)).padStart(8)} ${fmtDate(n.mtime)} ${c.display}`); return true; }
        case 'quit': quit = true; return true;
        case 'delete': {
          const info = ctx.fs.parentOf(c.abs);
          if (!info) return false;
          if (c.node.type === 'dir' && Object.keys(c.node.children).length) { ctx.err(`find: cannot delete '${c.display}': Directory not empty\n`); code = 1; return false; }
          if (!ctx.fs.canDelete(info.parent, c.node, ctx.user)) { ctx.err(`find: cannot delete '${c.display}': Permission denied\n`); code = 1; return false; }
          ctx.fs.remove(c.abs); return true;
        }
        case 'exec': {
          if (a.plus) { if (!plusBatches.has(a)) plusBatches.set(a, []); plusBatches.get(a).push(c.display); return true; }
          const argv = a.cmd.map(x => x.replace(/\{\}/g, c.display));
          const sub = { ...ctx, out: (s) => ctx.out(s), err: (s) => ctx.err(s), stdin: '' };
          const r = await ctx.shell.runCommand(sub, argv);
          return r === 0;
        }
      }
      return true;
    };
    const evalNode = async (t, c) => {
      if (!t) return true;
      switch (t.t) {
        case 'and': return (await evalNode(t.a, c)) && (await evalNode(t.b, c));
        case 'or': return (await evalNode(t.a, c)) || (await evalNode(t.b, c));
        case 'not': return !(await evalNode(t.a, c));
        case 'test': return !!t.fn(c);
        case 'action': return doAction(t, c);
      }
      return true;
    };

    const visit = async (display, abs, node, depth) => {
      if (quit) return;
      const c = { display, abs, node, name: baseName(display === '.' ? '.' : display), depth, prune: false };
      if (depth >= mindepth) {
        const matched = await evalNode(tree, c);
        if (matched && implicitPrint) results.push(display);
      }
      if (node.type === 'dir' && depth < maxdepth && !c.prune) {
        if (!ctx.fs.can(node, 'r', ctx.user) || !ctx.fs.can(node, 'x', ctx.user)) { ctx.err(`find: '${display}': Permission denied\n`); code = 1; return; }
        for (const nm of Object.keys(node.children).sort()) {
          await visit((display.endsWith('/') ? display : display + '/') + nm, abs === '/' ? '/' + nm : abs + '/' + nm, node.children[nm], depth + 1);
        }
      }
    };
    for (const sp of starts) {
      const r = stat(ctx, sp);
      if (!r.node) { ctx.err(`find: '${sp}': ${r.err}\n`); code = 1; continue; }
      await visit(sp, r.abs, r.node, 0);
    }
    for (const [a, names] of plusBatches) {
      const idx = a.cmd.indexOf('{}');
      const argv = idx === -1 ? [...a.cmd, ...names] : [...a.cmd.slice(0, idx), ...names, ...a.cmd.slice(idx + 1)];
      await ctx.shell.runCommand({ ...ctx, stdin: '' }, argv);
    }
    if (results.length) ctx.out(results.join(results.some(r => r.endsWith('\0')) ? '' : '\n') + (results[results.length - 1].endsWith('\0') ? '' : '\n'));
    return code;
  }, 'find - search for files in a directory hierarchy\n\nUsage: find [PATH...] [EXPRESSION]\n\n  -name PATTERN    base name matches shell PATTERN (quote it!)      -iname  ignore case\n  -type f|d|l      regular file, directory, symbolic link\n  -perm MODE       permission bits are exactly MODE; -MODE: all bits set; /MODE: any bit set\n  -user NAME       owned by user NAME             -group NAME  owned by group NAME\n  -size [+-]N[ckMG]  file size                    -empty       file or directory is empty\n  -mtime N         modified N days ago (+N older, -N newer)    -mmin N  minutes\n  -maxdepth N      descend at most N levels\n  -exec CMD {} \\;  run CMD for each match         -delete      delete matches\n  -print           print the name (the default)   ! EXPR  not    EXPR -o EXPR  or');

  /* ======================= chmod / chown / chgrp ======================= */

  function applySymbolic(mode, spec, isDir, umask) {
    let m = mode;
    for (const clause of spec.split(',')) {
      const cm = /^([ugoa]*)((?:[-+=][rwxXstugo]*)+)$/.exec(clause);
      if (!cm) return null;
      const who = cm[1];
      const ops = cm[2].match(/[-+=][rwxXstugo]*/g);
      for (const opspec of ops) {
        const op = opspec[0], perms = opspec.slice(1);
        const targets = who === '' ? ['u', 'g', 'o'] : who.includes('a') ? ['u', 'g', 'o'] : who.split('');
        const noWho = who === '';
        // permission bits (rwx) of the clause
        let bitsFor = (sh) => {
          let b = 0;
          for (const ch of perms) {
            if (ch === 'r') b |= 4; else if (ch === 'w') b |= 2; else if (ch === 'x') b |= 1;
            else if (ch === 'X') { if (isDir || (m & 0o111)) b |= 1; }
            else if (ch === 'u') b |= (m >> 6) & 7; else if (ch === 'g') b |= (m >> 3) & 7; else if (ch === 'o') b |= m & 7;
          }
          return b;
        };
        let special = 0;
        if (perms.includes('s')) { if (targets.includes('u') && !noWho || noWho) special |= 0o4000; if (targets.includes('g') && !noWho || noWho) special |= 0o2000; }
        if (perms.includes('t')) special |= 0o1000;
        for (const t of targets) {
          const sh = t === 'u' ? 6 : t === 'g' ? 3 : 0;
          let b = bitsFor(sh);
          if (noWho) b &= ~((umask >> sh) & 7);   // `chmod +x` honors the umask when no who is given
          if (op === '+') m |= b << sh;
          else if (op === '-') m &= ~(b << sh);
          else { m = (m & ~(7 << sh)) | (b << sh); }
        }
        if (op === '+') m |= special; else if (op === '-') m &= ~special;
        else if (op === '=') {
          // = resets the special bits for the named classes
          if (targets.includes('u')) m = (m & ~0o4000) | (special & 0o4000);
          if (targets.includes('g')) m = (m & ~0o2000) | (special & 0o2000);
          if (perms.includes('t')) m |= 0o1000;
        }
      }
    }
    return m;
  }

  register('chmod', async (ctx, args) => {
    // modes like -x or -w look like options: only treat leading -R/-v/-c/-f/--... as options
    const flags = new Set();
    let i = 0, ref = null;
    for (; i < args.length; i++) {
      const a = args[i];
      if (a === '--') { i++; break; }
      if (/^-[Rvcf]+$/.test(a)) { for (const c of a.slice(1)) flags.add(c); continue; }
      if (a === '--recursive') { flags.add('R'); continue; }
      if (a === '--verbose') { flags.add('v'); continue; }
      if (a.startsWith('--reference=')) { ref = a.slice(12); continue; }
      break;
    }
    let modeArg = ref ? null : args[i++];
    const files = args.slice(i);
    if (modeArg === undefined && !ref) { ctx.err("chmod: missing operand\nTry 'chmod --help' for more information.\n"); return 1; }
    if (!files.length) { ctx.err(`chmod: missing operand after '${modeArg || ref}'\nTry 'chmod --help' for more information.\n`); return 1; }
    let refMode = null;
    if (ref) { const r = stat(ctx, ref); if (!r.node) { ctx.err(`chmod: failed to get attributes of '${ref}': No such file or directory\n`); return 1; } refMode = r.node.mode & 0o7777; }
    const numeric = modeArg && /^[0-7]+$/.test(modeArg);
    if (numeric && modeArg.length > 4) { ctx.err(`chmod: invalid mode: '${modeArg}'\nTry 'chmod --help' for more information.\n`); return 1; }
    if (modeArg && !numeric && applySymbolic(0, modeArg, false, 0) === null) { ctx.err(`chmod: invalid mode: '${modeArg}'\nTry 'chmod --help' for more information.\n`); return 1; }
    let code = 0;
    const setMode = (node, display) => {
      const old = node.mode & 0o7777;
      let nm;
      if (refMode !== null) nm = refMode;
      else if (numeric) {
        nm = parseInt(modeArg, 8);
        if (modeArg.length <= 3 && node.type === 'dir') nm |= old & 0o7000;   // dirs keep setuid/setgid/sticky unless 4 digits are given
      } else nm = applySymbolic(old, modeArg, node.type === 'dir', ctx.shell.umask);
      node.mode = (node.mode & ~0o7777) | nm;
      if (flags.has('v')) ctx.out(old === nm ? `mode of '${display}' retained as ${nm.toString(8).padStart(4, '0')} (${ctx.fs.modeString(node)})\n` : `mode of '${display}' changed from ${old.toString(8).padStart(4, '0')} (${ctx.fs.modeString({ type: node.type, mode: old })}) to ${nm.toString(8).padStart(4, '0')} (${ctx.fs.modeString(node)})\n`);
    };
    const walk = (node, display) => {
      setMode(node, display);
      if (node.type === 'dir') for (const [n, c] of Object.entries(node.children)) if (c.type !== 'link') walk(c, display + '/' + n);
    };
    for (const path of files) {
      const r = stat(ctx, path);
      if (!r.node) { if (!flags.has('f')) ctx.err(`chmod: cannot access '${path}': ${r.err}\n`); code = 1; continue; }
      if (ctx.user !== 'root' && r.node.owner !== ctx.user) { if (!flags.has('f')) ctx.err(`chmod: changing permissions of '${path}': Operation not permitted\n`); code = 1; continue; }
      if (flags.has('R') && r.node.type === 'dir') walk(r.node, path); else setMode(r.node, path);
    }
    return code;
  }, 'chmod - change file mode bits\n\nUsage: chmod [OPTION]... MODE[,MODE]... FILE...\n\nMODE is octal (e.g. 640, 755; a leading 4th digit sets setuid=4 setgid=2 sticky=1)\nor symbolic: [ugoa][-+=][rwxXst], for example u+x  go-rw  a=r  g+s  +t\n\n  u=owner  g=group  o=others  a=all\n\n  -R, --recursive   change files and directories recursively\n  -v, --verbose     output a diagnostic for every file processed');

  function resolveOwner(ctx, cmdName, spec) {
    // returns { owner, group } or sets error via return string
    let owner = null, group = null;
    const m = /^([^:.]*)(?:[:.](.*))?$/.exec(spec);
    if (!m) return { err: `${cmdName}: invalid spec: '${spec}'` };
    if (m[1]) {
      const u = Acct.user(ctx.fs, m[1]);
      if (!u) return { err: `${cmdName}: invalid user: '${spec}'` };
      owner = u.name;
    }
    if (m[2] !== undefined && m[2] !== '') {
      const g = Acct.grp(ctx.fs, m[2]);
      if (!g) return { err: `${cmdName}: invalid group: '${spec}'` };
      group = g.name;
    } else if (m[2] === '' && m[1]) {
      group = Acct.primaryGroupName(ctx.fs, owner);   // "user:" = login group
    }
    return { owner, group };
  }

  const chownFn = (cmdName, groupOnly) => async (ctx, args) => {
    const o = parseOpts(args, { long: { recursive: 'R', verbose: 'v' } });
    const f = o.flags;
    if (o.rest.length < 2) { ctx.err(`${cmdName}: missing operand${o.rest.length ? ` after '${o.rest[0]}'` : ''}\nTry '${cmdName} --help' for more information.\n`); return 1; }
    const spec = o.rest[0];
    const res = groupOnly ? resolveOwner(ctx, cmdName, ':' + spec) : resolveOwner(ctx, cmdName, spec);
    if (res.err) { ctx.err(res.err + '\n'); return 1; }
    let code = 0;
    const apply = (node, display) => {
      if (res.owner && res.owner !== node.owner && ctx.user !== 'root') { ctx.err(`${cmdName}: changing ownership of '${display}': Operation not permitted\n`); code = 1; return; }
      if (res.group && res.group !== node.group && ctx.user !== 'root') {
        if (node.owner !== ctx.user || !Acct.groupsOf(ctx.fs, ctx.user).includes(res.group)) { ctx.err(`${cmdName}: changing group of '${display}': Operation not permitted\n`); code = 1; return; }
      }
      const before = node.owner + ':' + node.group;
      if (res.owner) node.owner = res.owner;
      if (res.group) node.group = res.group;
      if (node.type === 'file' && ctx.user !== 'root' && before !== node.owner + ':' + node.group) node.mode &= ~0o6000;
      if (f.has('v')) ctx.out(before === node.owner + ':' + node.group ? `ownership of '${display}' retained as ${before}\n` : `changed ownership of '${display}' from ${before} to ${node.owner}:${node.group}\n`);
    };
    const walk = (node, display) => { apply(node, display); if (node.type === 'dir') for (const [n, c] of Object.entries(node.children)) walk(c, display + '/' + n); };
    for (const path of o.rest.slice(1)) {
      const r = stat(ctx, path, !f.has('h'));
      if (!r.node) { ctx.err(`${cmdName}: cannot access '${path}': ${r.err}\n`); code = 1; continue; }
      if (f.has('R') && r.node.type === 'dir') walk(r.node, path); else apply(r.node, path);
    }
    return code;
  };
  register('chown', chownFn('chown', false), 'chown - change file owner and group\n\nUsage: chown [OPTION]... [OWNER][:[GROUP]] FILE...\n\nOnly root (use sudo) can give a file to another user.\n\n  -R, --recursive   operate on files and directories recursively\n  -v, --verbose     output a diagnostic for every file processed');
  register('chgrp', chownFn('chgrp', true), 'chgrp - change group ownership\n\nUsage: chgrp [OPTION]... GROUP FILE...\n\nThe owner of a file may change its group to any group they belong to; root may use any group.\n\n  -R, --recursive   operate on files and directories recursively');

  /* ======================= mkdir / rmdir / touch ======================= */

  register('mkdir', async (ctx, args) => {
    const o = parseOpts(args, { withArg: 'm', longArg: { mode: 'm' }, long: { parents: 'p', verbose: 'v' } });
    if (!o.rest.length) { ctx.err("mkdir: missing operand\nTry 'mkdir --help' for more information.\n"); return 1; }
    let code = 0;
    const mode = o.vals.m ? (/^[0-7]+$/.test(o.vals.m) ? parseInt(o.vals.m, 8) : applySymbolic(0o777 & ~ctx.shell.umask, o.vals.m, true, ctx.shell.umask)) : undefined;
    for (const path of o.rest) {
      const abs = P(ctx, path);
      const make = (p, isLeaf) => {
        const info = ctx.fs.parentOf(p);
        if (!info) return 'No such file or directory';
        if (!ctx.fs.canTraverse(p.split('/').slice(0, -1).join('/') || '/', ctx.user)) return 'Permission denied';
        const existing = info.parent.children[info.name];
        if (existing) return (o.flags.has('p') && !isLeaf && existing.type === 'dir') || (o.flags.has('p') && existing.type === 'dir') ? null : 'File exists';
        if (!ctx.fs.can(info.parent, 'w', ctx.user)) return 'Permission denied';
        const nd = ctx.fs.mkdir(p, { owner: ctx.user, group: userGroup(ctx), mode });
        if (mode !== undefined && nd) nd.mode = mode;
        if (o.flags.has('v')) ctx.out(`mkdir: created directory '${path === p ? p : p}'\n`);
        return null;
      };
      if (o.flags.has('p')) {
        const parts = abs.split('/').filter(Boolean);
        let cur = '';
        let failed = null;
        for (let k = 0; k < parts.length; k++) {
          cur += '/' + parts[k];
          const e = make(cur, k === parts.length - 1);
          if (e) { failed = e; break; }
        }
        if (failed) { ctx.err(`mkdir: cannot create directory '${path}': ${failed}\n`); code = 1; }
      } else {
        const e = make(abs, true);
        if (e) { ctx.err(`mkdir: cannot create directory '${path}': ${e}\n`); code = 1; }
      }
    }
    return code;
  }, 'mkdir - make directories\n\nUsage: mkdir [OPTION]... DIRECTORY...\n\n  -p, --parents   no error if existing, make parent directories as needed\n  -m, --mode=MODE set file mode (as in chmod), not a=rwx - umask\n  -v, --verbose   print a message for each created directory');

  register('rmdir', async (ctx, args) => {
    const o = parseOpts(args, { long: { parents: 'p', verbose: 'v' } });
    if (!o.rest.length) { ctx.err("rmdir: missing operand\nTry 'rmdir --help' for more information.\n"); return 1; }
    let code = 0;
    for (const path of o.rest) {
      let abs = P(ctx, path);
      const removeOne = (p, label) => {
        const r = stat(ctx, p, false);
        if (!r.node) return `failed to remove '${label}': No such file or directory`;
        if (r.node.type !== 'dir') return `failed to remove '${label}': Not a directory`;
        if (Object.keys(r.node.children).length) return `failed to remove '${label}': Directory not empty`;
        const info = ctx.fs.parentOf(p);
        if (!ctx.fs.canDelete(info.parent, r.node, ctx.user)) return `failed to remove '${label}': Permission denied`;
        ctx.fs.remove(p);
        if (o.flags.has('v')) ctx.out(`rmdir: removing directory, '${label}'\n`);
        return null;
      };
      let e = removeOne(abs, path);
      if (e) { ctx.err('rmdir: ' + e + '\n'); code = 1; continue; }
      if (o.flags.has('p')) {
        while (abs.lastIndexOf('/') > 0) {
          abs = abs.slice(0, abs.lastIndexOf('/'));
          e = removeOne(abs, abs);
          if (e) break;
        }
      }
    }
    return code;
  }, 'rmdir - remove empty directories\n\nUsage: rmdir [OPTION]... DIRECTORY...\n\n  -p, --parents   remove DIRECTORY and its ancestors\n\nTo remove a directory that is not empty, use rm -r.');

  register('touch', async (ctx, args) => {
    const o = parseOpts(args, { withArg: 'dtr', longArg: { date: 'd', reference: 'r' }, long: { 'no-create': 'c' } });
    if (!o.rest.length) { ctx.err("touch: missing file operand\nTry 'touch --help' for more information.\n"); return 1; }
    let when = Date.now();
    if (o.vals.d) { const t = Date.parse(o.vals.d); if (isNaN(t)) { ctx.err(`touch: invalid date format '${o.vals.d}'\n`); return 1; } when = t; }
    if (o.vals.t) { const m = /^(\d{4})?(\d{2})(\d{2})(\d{2})(\d{2})(?:\.(\d{2}))?$/.exec(o.vals.t); if (m) when = new Date(parseInt(m[1] || new Date().getFullYear(), 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10), parseInt(m[4], 10), parseInt(m[5], 10), parseInt(m[6] || '0', 10)).getTime(); }
    if (o.vals.r) { const rr = stat(ctx, o.vals.r); if (!rr.node) { ctx.err(`touch: failed to get attributes of '${o.vals.r}': No such file or directory\n`); return 1; } when = rr.node.mtime; }
    let code = 0;
    for (const path of o.rest) {
      const r = stat(ctx, path);
      if (r.node) {
        if (!ctx.fs.can(r.node, 'w', ctx.user) && ctx.user !== 'root' && r.node.owner !== ctx.user) { ctx.err(`touch: cannot touch '${path}': Permission denied\n`); code = 1; continue; }
        r.node.mtime = when;
        continue;
      }
      if (o.flags.has('c')) continue;
      const info = ctx.fs.parentOf(r.abs);
      if (!info) { ctx.err(`touch: cannot touch '${path}': No such file or directory\n`); code = 1; continue; }
      if (r.err === 'Permission denied' || !ctx.fs.can(info.parent, 'w', ctx.user) || !ctx.fs.canTraverse(r.abs.split('/').slice(0, -1).join('/') || '/', ctx.user)) { ctx.err(`touch: cannot touch '${path}': Permission denied\n`); code = 1; continue; }
      const nd = ctx.fs.writeFile(r.abs, '', { owner: ctx.user, group: userGroup(ctx) });
      nd.mtime = when;
    }
    return code;
  }, 'touch - change file timestamps (or create empty files)\n\nUsage: touch [OPTION]... FILE...\n\n  -c            do not create any files\n  -d STRING     parse STRING and use it instead of the current time\n  -r FILE       use this file\'s times instead of the current time\n\nA FILE that does not exist is created empty.');

  /* ======================= cp / mv / rm ======================= */

  function cloneInto(ctx, src, preserve) {
    const copy = ctx.fs.copyNode(src);
    const apply = (n, from) => {
      if (!preserve) {
        n.owner = ctx.user; n.group = userGroup(ctx);
        n.mode = (from.mode & 0o777 & ~ctx.shell.umask) | (preserve ? 0 : 0);
        if (from.type === 'dir') n.mode = from.mode & 0o777 & ~ctx.shell.umask;
        n.mtime = Date.now();
      } else { n.mtime = from.mtime; }
      if (n.type === 'dir') for (const [k, c] of Object.entries(n.children)) apply(c, from.children[k]);
    };
    apply(copy, src);
    return copy;
  }

  register('cp', async (ctx, args) => {
    const o = parseOpts(args, { withArg: 't', long: { recursive: 'r', archive: 'a', force: 'f', verbose: 'v', interactive: 'i', 'no-clobber': 'n', preserve: 'p' } });
    const f = o.flags;
    const recursive = f.has('r') || f.has('R') || f.has('a');
    const preserve = f.has('p') || f.has('a');
    let srcs = o.rest.slice(), dest;
    if (o.vals.t) dest = o.vals.t; else dest = srcs.pop();
    if (!srcs.length) { ctx.err(`cp: missing destination file operand after '${dest || ''}'\nTry 'cp --help' for more information.\n`); return 1; }
    if (dest === undefined) { ctx.err("cp: missing file operand\nTry 'cp --help' for more information.\n"); return 1; }
    const d = stat(ctx, dest);
    const destIsDir = d.node && d.node.type === 'dir';
    if (srcs.length > 1 && !destIsDir) { ctx.err(`cp: target '${dest}' is not a directory\n`); return 1; }
    let code = 0;
    for (const s of srcs) {
      const r = stat(ctx, s, !f.has('a') || true);
      if (!r.node) { ctx.err(`cp: cannot stat '${s}': ${r.err}\n`); code = 1; continue; }
      if (r.node.type === 'dir' && !recursive) { ctx.err(`cp: -r not specified; omitting directory '${s}'\n`); code = 1; continue; }
      if (!ctx.fs.can(r.node, 'r', ctx.user)) { ctx.err(`cp: cannot open '${s}' for reading: Permission denied\n`); code = 1; continue; }
      const targetAbs = destIsDir ? (d.abs === '/' ? '' : d.abs) + '/' + baseName(r.abs) : d.abs;
      const targetShown = destIsDir ? dest.replace(/\/$/, '') + '/' + baseName(r.abs) : dest;
      if (r.abs === targetAbs) { ctx.err(`cp: '${s}' and '${targetShown}' are the same file\n`); code = 1; continue; }
      if (r.node.type === 'dir' && (targetAbs + '/').startsWith(r.abs + '/')) { ctx.err(`cp: cannot copy a directory, '${s}', into itself, '${targetShown}'\n`); code = 1; continue; }
      const info = ctx.fs.parentOf(targetAbs);
      if (!info) { ctx.err(`cp: cannot create ${r.node.type === 'dir' ? 'directory' : 'regular file'} '${targetShown}': No such file or directory\n`); code = 1; continue; }
      const existing = info.parent.children[info.name];
      if (existing && f.has('n')) continue;
      if (existing && f.has('i') && ctx.interactive) {
        const ans = await ctx.term.readLine(`cp: overwrite '${targetShown}'? `);
        if (!/^y/i.test(ans || '')) continue;
      }
      if (!ctx.fs.can(info.parent, 'w', ctx.user) || (existing && !ctx.fs.can(existing, 'w', ctx.user) && !f.has('f'))) { ctx.err(`cp: cannot create ${r.node.type === 'dir' ? 'directory' : 'regular file'} '${targetShown}': Permission denied\n`); code = 1; continue; }
      if (existing && existing.type === 'dir' && r.node.type !== 'dir') { ctx.err(`cp: cannot overwrite directory '${targetShown}' with non-directory\n`); code = 1; continue; }
      const copy = cloneInto(ctx, r.node, preserve);
      if (preserve && ctx.user !== 'root') { copy.owner = ctx.user; copy.group = userGroup(ctx); }
      if (existing && existing.type === 'file' && copy.type === 'file') {
        existing.content = copy.content; existing.mtime = copy.mtime; if (existing.vsize !== undefined || r.node.vsize !== undefined) existing.vsize = r.node.vsize;
      } else {
        if (info.parent.mode & 0o2000) { copy.group = info.parent.group; }
        info.parent.children[info.name] = copy;
        info.parent.mtime = Date.now();
      }
      if (f.has('v')) ctx.out(`'${s}' -> '${targetShown}'\n`);
    }
    return code;
  }, 'cp - copy files and directories\n\nUsage: cp [OPTION]... SOURCE DEST\n       cp [OPTION]... SOURCE... DIRECTORY\n\n  -r, -R, --recursive   copy directories recursively\n  -a, --archive         same as -r -p (keep mode and timestamps)\n  -p                    preserve mode and timestamps\n  -i, --interactive     prompt before overwrite\n  -n, --no-clobber      do not overwrite an existing file\n  -v, --verbose         explain what is being done');

  register('mv', async (ctx, args) => {
    const o = parseOpts(args, { withArg: 't', long: { force: 'f', verbose: 'v', interactive: 'i', 'no-clobber': 'n' } });
    const f = o.flags;
    let srcs = o.rest.slice(), dest;
    if (o.vals.t) dest = o.vals.t; else dest = srcs.pop();
    if (!srcs.length) { ctx.err(`mv: missing destination file operand after '${dest || ''}'\nTry 'mv --help' for more information.\n`); return 1; }
    if (dest === undefined) { ctx.err("mv: missing file operand\nTry 'mv --help' for more information.\n"); return 1; }
    const d = stat(ctx, dest);
    const destIsDir = d.node && d.node.type === 'dir';
    if (srcs.length > 1 && !destIsDir) { ctx.err(`mv: target '${dest}' is not a directory\n`); return 1; }
    let code = 0;
    for (const s of srcs) {
      const r = stat(ctx, s, false);
      if (!r.node) { ctx.err(`mv: cannot stat '${s}': ${r.err}\n`); code = 1; continue; }
      const targetAbs = destIsDir ? (d.abs === '/' ? '' : d.abs) + '/' + baseName(r.abs) : d.abs;
      const targetShown = destIsDir ? dest.replace(/\/$/, '') + '/' + baseName(r.abs) : dest;
      if (r.abs === targetAbs) { ctx.err(`mv: '${s}' and '${targetShown}' are the same file\n`); code = 1; continue; }
      if (r.node.type === 'dir' && (targetAbs + '/').startsWith(r.abs + '/')) { ctx.err(`mv: cannot move '${s}' to a subdirectory of itself, '${targetShown}'\n`); code = 1; continue; }
      const sinfo = ctx.fs.parentOf(r.abs), tinfo = ctx.fs.parentOf(targetAbs);
      if (!tinfo) { ctx.err(`mv: cannot move '${s}' to '${targetShown}': No such file or directory\n`); code = 1; continue; }
      if (!ctx.fs.canDelete(sinfo.parent, r.node, ctx.user) || !ctx.fs.can(tinfo.parent, 'w', ctx.user)) { ctx.err(`mv: cannot move '${s}' to '${targetShown}': Permission denied\n`); code = 1; continue; }
      const existing = tinfo.parent.children[tinfo.name];
      if (existing && f.has('n')) continue;
      if (existing && f.has('i') && ctx.interactive) { const ans = await ctx.term.readLine(`mv: overwrite '${targetShown}'? `); if (!/^y/i.test(ans || '')) continue; }
      if (existing && existing.type === 'dir' && r.node.type !== 'dir') { ctx.err(`mv: cannot overwrite directory '${targetShown}' with non-directory\n`); code = 1; continue; }
      if (existing && existing.type === 'dir' && Object.keys(existing.children).length) { ctx.err(`mv: cannot move '${s}' to '${targetShown}': Directory not empty\n`); code = 1; continue; }
      delete sinfo.parent.children[sinfo.name];
      tinfo.parent.children[tinfo.name] = r.node;
      sinfo.parent.mtime = tinfo.parent.mtime = Date.now();
      if (f.has('v')) ctx.out(`renamed '${s}' -> '${targetShown}'\n`);
    }
    return code;
  }, 'mv - move (rename) files\n\nUsage: mv [OPTION]... SOURCE DEST\n       mv [OPTION]... SOURCE... DIRECTORY\n\nRenaming is just moving to a new name.\n\n  -i, --interactive   prompt before overwrite\n  -n, --no-clobber    do not overwrite an existing file\n  -v, --verbose       explain what is being done');

  register('rm', async (ctx, args) => {
    const o = parseOpts(args, { long: { recursive: 'r', force: 'f', verbose: 'v', interactive: 'i', dir: 'd', 'no-preserve-root': 'X' } });
    const f = o.flags;
    const recursive = f.has('r') || f.has('R');
    if (!o.rest.length) { if (f.has('f')) return 0; ctx.err("rm: missing operand\nTry 'rm --help' for more information.\n"); return 1; }
    let code = 0;
    const rmOne = async (abs, display, top) => {
      const r = stat(ctx, abs, false);
      if (!r.node) { if (!f.has('f')) { ctx.err(`rm: cannot remove '${display}': ${r.err}\n`); code = 1; } return; }
      const info = ctx.fs.parentOf(abs);
      if (r.node.type === 'dir') {
        if (!recursive && !f.has('d')) { ctx.err(`rm: cannot remove '${display}': Is a directory\n`); code = 1; return; }
        if (!recursive && f.has('d')) {
          if (Object.keys(r.node.children).length) { ctx.err(`rm: cannot remove '${display}': Directory not empty\n`); code = 1; return; }
        } else {
          if (!ctx.fs.can(r.node, 'x', ctx.user) || !ctx.fs.can(r.node, 'r', ctx.user)) {
            if (ctx.user !== 'root') { ctx.err(`rm: cannot remove '${display}': Permission denied\n`); code = 1; return; }
          }
          for (const nm of Object.keys(r.node.children)) await rmOne(abs + '/' + nm, display + '/' + nm, false);
          if (Object.keys(r.node.children).length) return;   // something inside could not be removed
        }
      } else if (!f.has('f') && !ctx.fs.can(r.node, 'w', ctx.user) && ctx.user !== 'root' && ctx.interactive && r.node.type !== 'link') {
        const ans = await ctx.term.readLine(`rm: remove write-protected regular ${ctx.fs.sizeOf(r.node) === 0 ? 'empty ' : ''}file '${display}'? `);
        if (!/^y/i.test(ans || '')) return;
      } else if (f.has('i') && ctx.interactive) {
        const ans = await ctx.term.readLine(`rm: remove ${r.node.type === 'dir' ? 'directory' : 'regular file'} '${display}'? `);
        if (!/^y/i.test(ans || '')) return;
      }
      if (!ctx.fs.canDelete(info.parent, r.node, ctx.user)) { ctx.err(`rm: cannot remove '${display}': ${ctx.fs.can(info.parent, 'w', ctx.user) ? 'Operation not permitted' : 'Permission denied'}\n`); code = 1; return; }
      ctx.fs.remove(abs);
      if (f.has('v')) ctx.out(`${r.node.type === 'dir' ? 'removed directory' : 'removed'} '${display}'\n`);
    };
    for (const path of o.rest) {
      if (path === '/' || P(ctx, path) === '/') { ctx.err("rm: it is dangerous to operate recursively on '/'\nrm: use --no-preserve-root to override this failsafe\n"); code = 1; continue; }
      if (path === '.' || path === '..' || /\/\.\.?$/.test(path)) { ctx.err(`rm: refusing to remove '.' or '..' directory: skipping '${path}'\n`); code = 1; continue; }
      await rmOne(P(ctx, path), path, true);
    }
    return code;
  }, 'rm - remove files or directories\n\nUsage: rm [OPTION]... FILE...\n\n  -r, -R, --recursive   remove directories and their contents recursively\n  -f, --force           ignore nonexistent files, never prompt\n  -i                    prompt before every removal\n  -d                    remove empty directories\n  -v, --verbose         explain what is being done\n\nBy default rm does not remove directories. Deleted files cannot be recovered.');

  /* ======================= ln / readlink / realpath / mktemp ======================= */

  register('ln', async (ctx, args) => {
    const o = parseOpts(args, { long: { symbolic: 's', force: 'f', verbose: 'v', 'no-dereference': 'n' } });
    const f = o.flags;
    if (o.rest.length < 1) { ctx.err("ln: missing file operand\nTry 'ln --help' for more information.\n"); return 1; }
    let srcs = o.rest.slice(), dest = srcs.length > 1 ? srcs.pop() : '.';
    const d = stat(ctx, dest);
    const destIsDir = d.node && d.node.type === 'dir';
    if (srcs.length > 1 && !destIsDir) { ctx.err(`ln: target '${dest}' is not a directory\n`); return 1; }
    let code = 0;
    for (const s of srcs) {
      const linkAbs = destIsDir ? (d.abs === '/' ? '' : d.abs) + '/' + baseName(s) : d.abs;
      const shown = destIsDir ? dest.replace(/\/$/, '') + '/' + baseName(s) : dest;
      const info = ctx.fs.parentOf(linkAbs);
      if (!info) { ctx.err(`ln: failed to create ${f.has('s') ? 'symbolic' : 'hard'} link '${shown}': No such file or directory\n`); code = 1; continue; }
      if (!ctx.fs.can(info.parent, 'w', ctx.user)) { ctx.err(`ln: failed to create ${f.has('s') ? 'symbolic' : 'hard'} link '${shown}': Permission denied\n`); code = 1; continue; }
      if (info.parent.children[info.name]) {
        if (!f.has('f')) { ctx.err(`ln: failed to create ${f.has('s') ? 'symbolic' : 'hard'} link '${shown}': File exists\n`); code = 1; continue; }
        ctx.fs.remove(linkAbs);
      }
      if (f.has('s')) {
        ctx.fs.symlink(linkAbs, s, { owner: ctx.user, group: userGroup(ctx), mode: 0o777 });
      } else {
        const r = stat(ctx, s, false);
        if (!r.node) { ctx.err(`ln: failed to access '${s}': ${r.err}\n`); code = 1; continue; }
        if (r.node.type === 'dir') { ctx.err(`ln: ${s}: hard link not allowed for directory\n`); code = 1; continue; }
        ctx.fs.link(linkAbs, r.node);
      }
      if (f.has('v')) ctx.out(`'${shown}' ${f.has('s') ? '->' : '=>'} '${s}'\n`);
    }
    return code;
  }, 'ln - make links between files\n\nUsage: ln [OPTION]... TARGET LINK_NAME\n       ln -s TARGET LINK_NAME\n\nA hard link is another name for the same file (same inode); a symbolic link (-s) is a\nsmall file that stores a path to its target.\n\n  -s, --symbolic   make symbolic links instead of hard links\n  -f, --force      remove existing destination files\n  -v, --verbose    print name of each linked file');

  register('readlink', async (ctx, args) => {
    const o = parseOpts(args, { long: { canonicalize: 'f' } });
    let code = 0;
    for (const p of o.rest) {
      if (o.flags.has('f') || o.flags.has('e') || o.flags.has('m')) {
        const abs = P(ctx, p); const nd = ctx.fs.lookup(abs);
        if (!nd && !o.flags.has('m')) { code = 1; continue; }
        ctx.out(resolveLinks(ctx, abs) + '\n'); continue;
      }
      const r = stat(ctx, p, false);
      if (!r.node || r.node.type !== 'link') { code = 1; continue; }
      ctx.out(r.node.target + '\n');
    }
    return code;
  }, 'readlink - print resolved symbolic links or canonical file names\n\nUsage: readlink [-f] FILE...');

  function resolveLinks(ctx, abs) {
    const parts = abs.split('/').filter(Boolean);
    let cur = '';
    for (let i = 0; i < parts.length; i++) {
      cur += '/' + parts[i];
      const nd = ctx.fs.lookup(cur, false);
      if (nd && nd.type === 'link') {
        const tgt = ctx.fs.norm(nd.target, cur.slice(0, cur.lastIndexOf('/')) || '/');
        return resolveLinks(ctx, tgt + (i < parts.length - 1 ? '/' + parts.slice(i + 1).join('/') : ''));
      }
    }
    return cur || '/';
  }

  register('realpath', async (ctx, args) => {
    let code = 0;
    for (const p of args.filter(a => !a.startsWith('-'))) {
      const abs = P(ctx, p);
      if (!ctx.fs.lookup(abs)) { ctx.err(`realpath: ${p}: No such file or directory\n`); code = 1; continue; }
      ctx.out(resolveLinks(ctx, abs) + '\n');
    }
    return code;
  }, 'realpath - print the resolved absolute path\n\nUsage: realpath FILE...');

  register('mktemp', async (ctx, args) => {
    const o = parseOpts(args, { long: { directory: 'd' } });
    const tmpl = o.rest[0] || '/tmp/tmp.XXXXXXXXXX';
    const name = tmpl.replace(/X+$/, (m) => Array.from({ length: m.length }, () => 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'[Math.floor(Math.random() * 62)]).join(''));
    const abs = P(ctx, name);
    if (o.flags.has('d')) ctx.fs.mkdir(abs, { owner: ctx.user, group: userGroup(ctx), mode: 0o700 });
    else ctx.fs.writeFile(abs, '', { owner: ctx.user, group: userGroup(ctx), mode: 0o600 });
    ctx.out(name + '\n');
    return 0;
  }, 'mktemp - create a temporary file or directory\n\nUsage: mktemp [-d] [TEMPLATE]');

  /* ======================= du ======================= */

  register('du', async (ctx, args) => {
    const o = parseOpts(args, { withArg: 'd', long: { 'human-readable': 'h', summarize: 's', 'max-depth': 'd', total: 'c' } });
    const f = o.flags;
    const human = f.has('h');
    const paths = o.rest.length ? o.rest : ['.'];
    const maxd = o.vals.d !== undefined ? parseInt(o.vals.d, 10) : Infinity;
    const blocks = (n) => n.type === 'dir' ? 4 : Math.max(0, Math.ceil(ctx.fs.sizeOf(n) / 4096) * 4);
    const fmt = (kb) => human ? humanSize(kb * 1024) : String(kb);
    let code = 0, grand = 0;
    const total = (n) => { let s = blocks(n); if (n.type === 'dir') for (const c of Object.values(n.children)) s += total(c); return s; };
    for (const p of paths) {
      const r = stat(ctx, p);
      if (!r.node) { ctx.err(`du: cannot access '${p}': ${r.err}\n`); code = 1; continue; }
      grand += total(r.node);
      if (f.has('s')) { ctx.out(`${fmt(total(r.node))}\t${p}\n`); continue; }
      const walk = (n, display, depth) => {
        if (n.type === 'dir') for (const [nm, c] of Object.entries(n.children).sort()) if (c.type === 'dir' || f.has('a')) walk(c, display + '/' + nm, depth + 1);
        if (depth <= maxd) ctx.out(`${fmt(total(n))}\t${display}\n`);
      };
      walk(r.node, p, 0);
    }
    if (f.has('c')) ctx.out(`${fmt(grand)}\ttotal\n`);
    return code;
  }, 'du - estimate file space usage\n\nUsage: du [OPTION]... [FILE]...\n\n  -h, --human-readable  print sizes like 1K 234M 2G\n  -s, --summarize       display only a total for each argument\n  -d, --max-depth=N     print the total for a directory only if it is N or fewer levels deep\n  -a                    write counts for all files, not just directories\n  -c                    produce a grand total');

  /* ======================= dd / fallocate ======================= */

  const parseSize = (s) => {
    const m = /^(\d+(?:\.\d+)?)([KMGTkmgt]?)(i?B|B)?$/.exec(String(s).trim());
    if (!m) return null;
    const u = { '': 1, k: 1024, m: 1048576, g: 1073741824, t: 1099511627776 }[m[2].toLowerCase()];
    return Math.round(parseFloat(m[1]) * u * (m[3] === 'B' && m[2] ? 1 : 1));
  };
  window.parseSizeArg = parseSize;

  const fmtBytes = (b) => {
    const iec = b >= 1073741824 ? (b / 1073741824).toFixed(1) + ' GiB' : b >= 1048576 ? (b / 1048576).toFixed(b % 1048576 ? 1 : 0) + ' MiB' : b >= 1024 ? (b / 1024).toFixed(1) + ' KiB' : b + ' B';
    const si = b >= 1e9 ? (b / 1e9).toFixed(1) + ' GB' : b >= 1e6 ? Math.round(b / 1e6) + ' MB' : b >= 1e3 ? Math.round(b / 1e3) + ' kB' : b + ' B';
    return `${b} bytes (${si}, ${iec})`;
  };

  register('dd', async (ctx, args) => {
    const kv = {};
    for (const a of args) { const eq = a.indexOf('='); if (eq !== -1) kv[a.slice(0, eq)] = a.slice(eq + 1); }
    const bs = kv.bs ? parseSize(kv.bs) : 512;
    const count = kv.count !== undefined ? parseInt(kv.count, 10) : null;
    if (bs === null || (kv.count !== undefined && isNaN(count))) { ctx.err('dd: invalid number\n'); return 1; }
    let total;
    let content = '';
    const inp = kv.if;
    if (!inp) { content = ctx.stdin || ''; total = content.length; }
    else if (['/dev/zero', '/dev/urandom', '/dev/random'].includes(inp)) {
      if (count === null) { ctx.err('dd: refusing to read unbounded data from ' + inp + ' (use count=)\n'); return 1; }
      total = bs * count; content = null;
    } else {
      const r = stat(ctx, inp);
      if (!r.node) { ctx.err(`dd: failed to open '${inp}': ${r.err}\n`); return 1; }
      if (!ctx.fs.can(r.node, 'r', ctx.user)) { ctx.err(`dd: failed to open '${inp}': Permission denied\n`); return 1; }
      content = r.node.content || ''; total = r.node.vsize !== undefined ? r.node.vsize : content.length;
      if (count !== null) total = Math.min(total, bs * count);
    }
    const outp = kv.of;
    if (outp && outp !== '/dev/null') {
      const r = stat(ctx, outp);
      const info = ctx.fs.parentOf(r.abs);
      if (!info) { ctx.err(`dd: failed to open '${outp}': No such file or directory\n`); return 1; }
      if (r.node ? !ctx.fs.can(r.node, 'w', ctx.user) : !ctx.fs.can(info.parent, 'w', ctx.user)) { ctx.err(`dd: failed to open '${outp}': Permission denied\n`); return 1; }
      const nd = ctx.fs.writeFile(r.abs, content === null ? '' : content.slice(0, total), { owner: ctx.user, group: userGroup(ctx) });
      if (content === null || total > 65536) nd.vsize = total; else delete nd.vsize;
    }
    if (kv.status !== 'none') {
      const full = Math.floor(total / bs), part = total % bs;
      ctx.err(`${full}+${part ? 1 : 0} records in\n${full}+${part ? 1 : 0} records out\n${fmtBytes(total)} copied, ${(total / 1e9 + 0.05).toFixed(4)} s, ${Math.max(1, Math.round(total / 1e6 / (total / 1e9 + 0.05)))} MB/s\n`);
    }
    return 0;
  }, 'dd - convert and copy a file\n\nUsage: dd if=INPUT of=OUTPUT [bs=BYTES] [count=N]\n\n  if=FILE   read from FILE (for example /dev/zero)\n  of=FILE   write to FILE\n  bs=N      read and write N bytes at a time (accepts K, M, G)\n  count=N   copy only N input blocks\n\nExample: dd if=/dev/zero of=/swapfile bs=1M count=512');

  register('fallocate', async (ctx, args) => {
    const o = parseOpts(args, { withArg: 'l', longArg: { length: 'l' } });
    if (!o.vals.l || !o.rest.length) { ctx.err('fallocate: no length argument specified\nTry \'fallocate --help\' for more information.\n'); return 1; }
    const size = parseSize(o.vals.l);
    if (size === null) { ctx.err(`fallocate: invalid length value specified\n`); return 1; }
    const r = stat(ctx, o.rest[0]);
    const info = ctx.fs.parentOf(r.abs);
    if (!info) { ctx.err(`fallocate: cannot open ${o.rest[0]}: No such file or directory\n`); return 1; }
    if (r.node ? !ctx.fs.can(r.node, 'w', ctx.user) : !ctx.fs.can(info.parent, 'w', ctx.user)) { ctx.err(`fallocate: cannot open ${o.rest[0]}: Permission denied\n`); return 1; }
    const nd = ctx.fs.writeFile(r.abs, '', { owner: ctx.user, group: userGroup(ctx), mode: 0o644 });
    nd.vsize = size;
    return 0;
  }, 'fallocate - preallocate space to a file\n\nUsage: fallocate -l SIZE FILE\n\nExample: fallocate -l 512M /swapfile');
})();

/* sizes: honor sparse/preallocated files */
(function () {
  const orig = VFS.prototype.sizeOf;
  VFS.prototype.sizeOf = function (node) {
    if (node.type === 'file' && node.vsize !== undefined) return node.vsize;
    return orig.call(this, node);
  };
})();
