/* Archives and compression: tar gzip gunzip zcat bzip2 bunzip2 bzcat xz unxz xzcat zip unzip file.
   Archive files hold a recognisable magic header followed by an encoded payload, so `file`
   identifies them and listing/extracting works exactly like the real tools. */
'use strict';

(function () {
  const MAGIC = { tar: 'ustar  \u0000', gz: '\x1f\x8b\x08\u0000', bz2: 'BZh91AY&SY', xz: '\xfd7zXZ\u0000', zip: 'PK\x03\x04' };
  const KINDS = Object.keys(MAGIC);
  const enc = (obj) => btoa(unescape(encodeURIComponent(JSON.stringify(obj))));
  const dec = (s) => JSON.parse(decodeURIComponent(escape(atob(s))));

  function detect(content) {
    for (const k of KINDS) if ((content || '').startsWith(MAGIC[k])) return k;
    return null;
  }
  const pack = (kind, payload) => MAGIC[kind] + enc(payload);
  const unpack = (content) => { const k = detect(content); return { kind: k, payload: dec(content.slice(MAGIC[k].length)) }; };

  const P = (ctx, p) => ctx.fs.norm(p, ctx.cwd, ctx.env.HOME);
  const userGroup = (ctx) => ctx.fs.primaryGroupOf(ctx.user);
  const ratio = { gz: 0.38, bz2: 0.34, xz: 0.3, zip: 0.4 };

  function dataSize(entries) { return entries.reduce((n, e) => n + (e.type === 'file' ? (e.size !== undefined ? e.size : (e.content || '').length) : 0), 0); }
  function setSize(node, kind, payload) {
    if (kind === 'tar') { const n = payload.entries; const raw = dataSize(n) + 512 * (n.length + 2); node.vsize = Math.ceil(raw / 10240) * 10240; }
    else {
      const inner = payload.k === 'tar' ? dataSize(payload.entries) + 512 * (payload.entries.length + 2) : (payload.size !== undefined ? payload.size : (payload.content || '').length);
      node.vsize = Math.max(32, Math.round(inner * ratio[kind]) + 120);
    }
  }

  function collect(ctx, abs, member, entries, verbose, out, err, exclude) {
    const node = ctx.fs.lookup(abs, false);
    if (!node) { err(`tar: ${member}: Cannot stat: No such file or directory\n`); return false; }
    if (exclude && exclude.some(re => re.test(member.split('/').pop()) || re.test(member))) return true;
    if (!ctx.fs.can(node, 'r', ctx.user)) { err(`tar: ${member}: Cannot open: Permission denied\n`); return false; }
    const e = { path: member + (node.type === 'dir' ? '/' : ''), type: node.type, mode: node.mode & 0o7777, owner: node.owner, group: node.group, mtime: node.mtime };
    if (node.type === 'file') { e.content = node.content || ''; if (node.vsize !== undefined) e.size = node.vsize; }
    if (node.type === 'link') e.target = node.target;
    entries.push(e);
    if (verbose) out(e.path + '\n');
    let ok = true;
    if (node.type === 'dir') for (const nm of Object.keys(node.children).sort()) ok = collect(ctx, abs.replace(/\/$/, '') + '/' + nm, member.replace(/\/$/, '') + '/' + nm, entries, verbose, out, err, exclude) && ok;
    return ok;
  }

  function listLine(ctx, e) {
    const d = new Date(e.mtime);
    const p = (n) => String(n).padStart(2, '0');
    const t = ctx.fs.modeString({ type: e.type, mode: e.mode });
    return `${t} ${e.owner}/${e.group} ${String(e.type === 'file' ? (e.size !== undefined ? e.size : e.content.length) : 0).padStart(8)} ${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())} ${e.path}${e.type === 'link' ? ' -> ' + e.target : ''}`;
  }

  register('tar', async (ctx, argsIn) => {
    let args = argsIn.slice();
    // old-style first argument:  tar czf archive.tgz dir
    if (args[0] && !args[0].startsWith('-') && /^[a-zA-Z]+$/.test(args[0]) && /[cxtruAd]/.test(args[0])) args[0] = '-' + args[0];
    let mode = null, comp = null, file = null, verbose = false, cdir = null, preserve = false, strip = 0, toStdout = false;
    const exclude = [];
    const operands = [];
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (a.startsWith('--')) {
        const eq = a.indexOf('=');
        const name = eq === -1 ? a.slice(2) : a.slice(2, eq);
        const val = eq === -1 ? null : a.slice(eq + 1);
        if (name === 'create') mode = 'c'; else if (name === 'extract' || name === 'get') mode = 'x'; else if (name === 'list') mode = 't';
        else if (name === 'gzip' || name === 'gunzip') comp = 'gz'; else if (name === 'bzip2') comp = 'bz2'; else if (name === 'xz') comp = 'xz';
        else if (name === 'file') file = val !== null ? val : args[++i];
        else if (name === 'directory') cdir = val !== null ? val : args[++i];
        else if (name === 'verbose') verbose = true;
        else if (name === 'preserve-permissions') preserve = true;
        else if (name === 'strip-components') strip = parseInt(val, 10) || 0;
        else if (name === 'exclude') exclude.push(new RegExp('^' + ShellParse.globToRegexSrc(val) + '$'));
        else if (name === 'to-stdout') toStdout = true;
        continue;
      }
      if (a.startsWith('-') && a.length > 1) {
        for (let k = 1; k < a.length; k++) {
          const c = a[k];
          if (c === 'c' || c === 'x' || c === 't' || c === 'r' || c === 'u') mode = c;
          else if (c === 'z') comp = 'gz'; else if (c === 'j') comp = 'bz2'; else if (c === 'J') comp = 'xz';
          else if (c === 'v') verbose = true; else if (c === 'p') preserve = true; else if (c === 'O') toStdout = true;
          else if (c === 'f') { file = a.length > k + 1 ? a.slice(k + 1) : args[++i]; break; }
          else if (c === 'C') { cdir = a.length > k + 1 ? a.slice(k + 1) : args[++i]; break; }
        }
        continue;
      }
      operands.push(a);
    }
    if (!mode) { ctx.err("tar: You must specify one of the '-Acdtrux', '--delete' or '--test-label' options\nTry 'tar --help' or 'tar --usage' for more information.\n"); return 2; }
    let base = ctx.cwd;
    if (cdir) {
      const nd = ctx.fs.lookup(P(ctx, cdir));
      if (!nd || nd.type !== 'dir') { ctx.err(`tar: ${cdir}: Cannot open: No such file or directory\ntar: Error is not recoverable: exiting now\n`); return 2; }
      base = P(ctx, cdir);
    }
    const abs = (p) => ctx.fs.norm(p, base, ctx.env.HOME);

    if (mode === 'c') {
      if (!file) { ctx.err('tar: Refusing to write archive contents to terminal (missing -f option?)\ntar: Error is not recoverable: exiting now\n'); return 2; }
      if (!operands.length) { ctx.err('tar: Cowardly refusing to create an empty archive\nTry \'tar --help\' or \'tar --usage\' for more information.\n'); return 2; }
      const entries = [];
      let ok = true;
      for (const op of operands) {
        let member = op;
        if (member.startsWith('/')) { ctx.err("tar: Removing leading `/' from member names\n"); member = member.replace(/^\/+/, ''); }
        member = member.replace(/\/+$/, '').replace(/^\.\//, '');
        ok = collect(ctx, abs(op), member, entries, verbose, (s) => ctx.out(s), (s) => ctx.err(s), exclude) && ok;
      }
      const target = ctx.fs.norm(file, ctx.cwd, ctx.env.HOME);
      const info = ctx.fs.parentOf(target);
      if (!info || !ctx.fs.can(info.parent, 'w', ctx.user)) { ctx.err(`tar: ${file}: Cannot open: ${info ? 'Permission denied' : 'No such file or directory'}\ntar: Error is not recoverable: exiting now\n`); return 2; }
      const tarPayload = { entries };
      const node = ctx.fs.writeFile(target, '', { owner: ctx.user, group: userGroup(ctx) });
      if (comp) { const pl = { k: 'tar', entries }; node.content = pack(comp, pl); setSize(node, comp, pl); }
      else { node.content = pack('tar', tarPayload); setSize(node, 'tar', tarPayload); }
      if (!ok) { ctx.err('tar: Exiting with failure status due to previous errors\n'); return 2; }
      return 0;
    }

    // read the archive
    if (!file) { ctx.err('tar: Refusing to read archive contents from terminal (missing -f option?)\ntar: Error is not recoverable: exiting now\n'); return 2; }
    const src = ctx.fs.lookup(ctx.fs.norm(file, ctx.cwd, ctx.env.HOME));
    if (!src) { ctx.err(`tar: ${file}: Cannot open: No such file or directory\ntar: Error is not recoverable: exiting now\n`); return 2; }
    if (!ctx.fs.can(src, 'r', ctx.user)) { ctx.err(`tar: ${file}: Cannot open: Permission denied\ntar: Error is not recoverable: exiting now\n`); return 2; }
    const kind = detect(src.content);
    if (!kind || kind === 'zip') { ctx.err('tar: This does not look like a tar archive\ntar: Skipping to next header\ntar: Exiting with failure status due to previous errors\n'); return 2; }
    const want = { gz: 'z', bz2: 'j', xz: 'J' }[kind];
    if (comp && comp !== kind) { ctx.err(`${{ gz: 'gzip', bz2: 'bzip2', xz: 'xz' }[comp]}: stdin: not in ${{ gz: 'gzip', bz2: 'bzip2', xz: 'xz' }[comp]} format\ntar: Child returned status 1\ntar: Error is not recoverable: exiting now\n`); return 2; }
    void want;
    const { payload } = unpack(src.content);
    const entries = (kind === 'tar' ? payload.entries : (payload.k === 'tar' ? payload.entries : null));
    if (!entries) { ctx.err('tar: This does not look like a tar archive\ntar: Exiting with failure status due to previous errors\n'); return 2; }
    const wanted = operands.length ? entries.filter(e => operands.some(o => e.path.replace(/\/$/, '') === o.replace(/\/$/, '') || e.path.startsWith(o.replace(/\/$/, '') + '/'))) : entries;
    if (operands.length) for (const o of operands) if (!wanted.some(e => e.path.replace(/\/$/, '') === o.replace(/\/$/, '') || e.path.startsWith(o.replace(/\/$/, '') + '/'))) { ctx.err(`tar: ${o}: Not found in archive\ntar: Exiting with failure status due to previous errors\n`); return 2; }

    if (mode === 't') {
      for (const e of wanted) ctx.out((verbose ? listLine(ctx, e) : e.path) + '\n');
      return 0;
    }
    // extract
    let code = 0;
    const um = ctx.shell.umask;
    for (const e of wanted) {
      let path = e.path;
      if (strip) { const parts = path.replace(/\/$/, '').split('/'); if (parts.length <= strip) continue; path = parts.slice(strip).join('/') + (e.type === 'dir' ? '/' : ''); }
      if (toStdout) { if (e.type === 'file') ctx.out(e.content); continue; }
      const dest = abs(path.replace(/\/$/, ''));
      const info = ctx.fs.parentOf(dest);
      if (verbose) ctx.out(e.path + '\n');
      if (!info) { ctx.err(`tar: ${path}: Cannot open: No such file or directory\n`); code = 2; continue; }
      if (!ctx.fs.can(info.parent, 'w', ctx.user)) { ctx.err(`tar: ${path}: Cannot open: Permission denied\n`); code = 2; continue; }
      const owner = ctx.user === 'root' ? e.owner : ctx.user;
      const group = ctx.user === 'root' ? e.group : userGroup(ctx);
      const mode = preserve || ctx.user === 'root' ? e.mode : (e.mode & ~um);
      const existing = info.parent.children[info.name];
      if (e.type === 'dir') {
        if (!existing) { const nd = ctx.fs.mkdir(dest, { owner, group, mode }); nd.mode = mode; nd.mtime = e.mtime; }
      } else if (e.type === 'link') {
        if (existing) ctx.fs.remove(dest);
        ctx.fs.symlink(dest, e.target, { owner, group, mode: 0o777 });
      } else {
        if (existing && existing.type === 'file' && !ctx.fs.can(existing, 'w', ctx.user)) { ctx.err(`tar: ${path}: Cannot open: Permission denied\n`); code = 2; continue; }
        const nd = ctx.fs.writeFile(dest, e.content, { owner, group, mode });
        nd.mode = mode; nd.owner = owner; nd.group = group; nd.mtime = e.mtime;
        if (e.size !== undefined) nd.vsize = e.size;
      }
    }
    if (code) ctx.err('tar: Exiting with failure status due to previous errors\n');
    return code;
  }, 'tar - an archiving utility\n\nUsage: tar [OPTION...] [FILE]...\n\n  -c   create a new archive          -x   extract files from an archive\n  -t   list the contents of an archive\n  -f FILE   use archive file FILE   (required for normal use; it must come right before the name)\n  -z   filter through gzip (.tar.gz)  -j   filter through bzip2 (.tar.bz2)  -J   filter through xz (.tar.xz)\n  -v   list the files processed      -C DIR   change to DIR before doing anything\n  -p   preserve permissions          --exclude=PATTERN   exclude files matching PATTERN\n  --strip-components=N   remove N leading directories from names when extracting\n\nExamples:\n  tar -czf backup.tar.gz data      create a gzip-compressed archive of the data directory\n  tar -tf backup.tar.gz            list its contents\n  tar -xf backup.tar.gz -C /tmp    extract it into /tmp   (compression is detected automatically)');

  /* ---------------- gzip / bzip2 / xz families ---------------- */

  const families = {
    gzip: { kind: 'gz', ext: '.gz', name: 'gzip', dec: 'gunzip', cat: 'zcat', alias: ['gz'] },
    bzip2: { kind: 'bz2', ext: '.bz2', name: 'bzip2', dec: 'bunzip2', cat: 'bzcat' },
    xz: { kind: 'xz', ext: '.xz', name: 'xz', dec: 'unxz', cat: 'xzcat' },
  };

  function compressFn(fam, forceDecompress, forceCat) {
    return async (ctx, args) => {
      let decompress = forceDecompress, keep = false, stdout = forceCat, list = false;
      const files = [];
      for (const a of args) {
        if (a.startsWith('--')) {
          if (a === '--decompress' || a === '--uncompress') decompress = true;
          else if (a === '--keep') keep = true;
          else if (a === '--stdout' || a === '--to-stdout') stdout = true;
          else if (a === '--list') list = true;
        } else if (a.startsWith('-') && a.length > 1 && !/^-\d$/.test(a)) {
          for (const c of a.slice(1)) { if (c === 'd') decompress = true; else if (c === 'k') keep = true; else if (c === 'c') stdout = true; else if (c === 'l') list = true; }
        } else if (!/^-\d$/.test(a)) files.push(a);
      }
      if (!files.length) { ctx.err(`${fam.name}: compressed data not written to a terminal. Use -f to force compression.\nFor help, type: '${fam.name} -h'.\n`); return 1; }
      let code = 0;
      for (const f of files) {
        const abs = P(ctx, f);
        const nd = ctx.fs.lookup(abs);
        if (!nd) { ctx.err(`${fam.name}: ${f}: No such file or directory\n`); code = 1; continue; }
        if (nd.type === 'dir') { ctx.err(`${fam.name}: ${f} is a directory -- ignored\n`); code = 1; continue; }
        const info = ctx.fs.parentOf(abs);
        if (decompress || list) {
          if (detect(nd.content) !== fam.kind) { ctx.err(`${fam.name}: ${f}: not in ${fam.name} format\n`); code = 1; continue; }
          const { payload } = unpack(nd.content);
          if (list) { ctx.out(`         compressed        uncompressed  ratio uncompressed_name\n${String(ctx.fs.sizeOf(nd)).padStart(19)} ${String(payload.k === 'tar' ? dataSize(payload.entries) : (payload.size ?? payload.content.length)).padStart(19)}  ${(ratio[fam.kind] * 100).toFixed(1)}% ${f.replace(fam.ext, '')}\n`); continue; }
          const outName = f.endsWith(fam.ext) ? f.slice(0, -fam.ext.length) : (f.endsWith('.tgz') ? f.slice(0, -4) + '.tar' : null);
          if (!outName && !stdout) { ctx.err(`${fam.name}: ${f}: unknown suffix -- ignored\n`); code = 1; continue; }
          if (stdout) { ctx.out(payload.k === 'tar' ? '' : payload.content); continue; }
          const target = P(ctx, outName);
          if (!ctx.fs.can(info.parent, 'w', ctx.user)) { ctx.err(`${fam.name}: ${f}: Permission denied\n`); code = 1; continue; }
          const out = ctx.fs.writeFile(target, '', { owner: nd.owner, group: nd.group, mode: nd.mode });
          out.mode = nd.mode; out.mtime = nd.mtime;
          if (payload.k === 'tar') { const pl = { entries: payload.entries }; out.content = pack('tar', pl); setSize(out, 'tar', pl); }
          else { out.content = payload.content; if (payload.size !== undefined) out.vsize = payload.size; }
          if (!keep) ctx.fs.remove(abs);
        } else {
          if (detect(nd.content) === fam.kind) { ctx.err(`${fam.name}: ${f} already has ${fam.ext} suffix -- unchanged\n`); code = 1; continue; }
          if (!ctx.fs.can(nd, 'r', ctx.user)) { ctx.err(`${fam.name}: ${f}: Permission denied\n`); code = 1; continue; }
          let pl;
          if (detect(nd.content) === 'tar') { pl = { k: 'tar', entries: unpack(nd.content).payload.entries }; }
          else pl = { k: 'raw', name: f.split('/').pop(), content: nd.content || '', size: nd.vsize };
          if (stdout) { ctx.out(pack(fam.kind, pl)); continue; }
          const target = abs + fam.ext;
          if (!ctx.fs.can(info.parent, 'w', ctx.user)) { ctx.err(`${fam.name}: ${f}.gz: Permission denied\n`); code = 1; continue; }
          const out = ctx.fs.writeFile(target, '', { owner: nd.owner, group: nd.group, mode: nd.mode });
          out.mode = nd.mode; out.mtime = nd.mtime;
          out.content = pack(fam.kind, pl); setSize(out, fam.kind, pl);
          if (!keep) ctx.fs.remove(abs);
        }
      }
      return code;
    };
  }
  for (const fam of Object.values(families)) {
    register(fam.name, compressFn(fam, false, false), `${fam.name} - compress or expand files\n\nUsage: ${fam.name} [OPTION]... [FILE]...\n\n  -d   decompress\n  -k   keep (do not delete) input files\n  -c   write on standard output, keep original files unchanged\n\nWithout options the file is replaced by FILE${fam.ext}.`);
    register(fam.dec, compressFn(fam, true, false), `${fam.dec} - decompress files\n\nUsage: ${fam.dec} [OPTION]... [FILE]...\n\nSame as ${fam.name} -d.`);
    register(fam.cat, compressFn(fam, true, true), `${fam.cat} - decompress to standard output\n\nUsage: ${fam.cat} FILE...`);
  }

  /* ---------------- zip / unzip ---------------- */

  register('zip', async (ctx, args) => {
    const recursive = args.includes('-r');
    const rest = args.filter(a => !a.startsWith('-'));
    if (rest.length < 2) { ctx.out('Copyright (c) 1990-2008 Info-ZIP - Type \'zip "-L"\' for software license.\nUsage: zip [-options] [-b path] [-t mmddyyyy] [-n suffixes] [zipfile list] [-xi list]\n'); return 1; }
    let name = rest[0]; if (!/\.zip$/i.test(name)) name += '.zip';
    const entries = []; let code = 0;
    for (const op of rest.slice(1)) {
      const abs = P(ctx, op); const nd = ctx.fs.lookup(abs, false);
      if (!nd) { ctx.err(`\tzip warning: name not matched: ${op}\n`); code = 12; continue; }
      const walk = (n, member) => {
        if (n.type === 'dir') { entries.push({ path: member + '/', type: 'dir', mode: n.mode & 0o7777, owner: n.owner, group: n.group, mtime: n.mtime }); ctx.out(`  adding: ${member}/ (stored 0%)\n`); if (recursive) for (const c of Object.keys(n.children).sort()) walk(n.children[c], member + '/' + c); }
        else { entries.push({ path: member, type: n.type, mode: n.mode & 0o7777, owner: n.owner, group: n.group, mtime: n.mtime, content: n.content || '', target: n.target }); ctx.out(`  adding: ${member} (deflated 40%)\n`); }
      };
      walk(nd, op.replace(/\/+$/, ''));
    }
    if (!entries.length) return code || 12;
    const out = ctx.fs.writeFile(P(ctx, name), '', { owner: ctx.user, group: userGroup(ctx) });
    const pl = { entries }; out.content = pack('zip', pl); setSize(out, 'zip', { k: 'tar', entries });
    return code;
  }, 'zip - package and compress (archive) files\n\nUsage: zip [-r] ARCHIVE.zip FILE...\n\n  -r   travel the directory structure recursively');

  register('unzip', async (ctx, args) => {
    let list = false, dest = null; const rest = [];
    for (let i = 0; i < args.length; i++) { if (args[i] === '-l') list = true; else if (args[i] === '-d') dest = args[++i]; else if (!args[i].startsWith('-')) rest.push(args[i]); }
    if (!rest.length) { ctx.err('UnZip 6.00 of 20 April 2009, by Debian. Original by Info-ZIP.\nUsage: unzip [-Z] [-opts[modifiers]] file[.zip] [list] [-x xlist] [-d exdir]\n'); return 1; }
    const f = rest[0];
    const nd = ctx.fs.lookup(P(ctx, f)) || ctx.fs.lookup(P(ctx, f + '.zip'));
    if (!nd) { ctx.err(`unzip:  cannot find or open ${f}, ${f}.zip or ${f}.ZIP.\n`); return 9; }
    if (detect(nd.content) !== 'zip') { ctx.err(`Archive:  ${f}\n  End-of-central-directory signature not found.  Either this file is not\n  a zipfile, or it constitutes one disk of a multi-part archive.\n`); return 9; }
    const { payload } = unpack(nd.content);
    if (list) { ctx.out(`Archive:  ${f}\n  Length      Date    Time    Name\n---------  ---------- -----   ----\n`); let tot = 0; for (const e of payload.entries) { const sz = e.type === 'file' ? e.content.length : 0; tot += sz; ctx.out(`${String(sz).padStart(9)}  2026-11-19 10:00   ${e.path}\n`); } ctx.out(`---------                     -------\n${String(tot).padStart(9)}                     ${payload.entries.length} files\n`); return 0; }
    ctx.out(`Archive:  ${f}\n`);
    const base = dest ? P(ctx, dest) : ctx.cwd;
    if (dest && !ctx.fs.lookup(base)) ctx.fs.mkdir(base, { owner: ctx.user, group: userGroup(ctx) });
    for (const e of payload.entries) {
      const target = ctx.fs.norm(e.path.replace(/\/$/, ''), base, '/');
      if (e.type === 'dir') { if (!ctx.fs.lookup(target)) ctx.fs.mkdir(target, { owner: ctx.user, group: userGroup(ctx) }); ctx.out(`   creating: ${dest ? dest.replace(/\/$/, '') + '/' : ''}${e.path}\n`); }
      else { const n = ctx.fs.writeFile(target, e.content, { owner: ctx.user, group: userGroup(ctx), mode: e.mode & ~ctx.shell.umask }); n.mtime = e.mtime; ctx.out(`  inflating: ${dest ? dest.replace(/\/$/, '') + '/' : ''}${e.path}\n`); }
    }
    return 0;
  }, 'unzip - list, test and extract compressed files in a ZIP archive\n\nUsage: unzip [-l] FILE.zip [-d DIR]\n\n  -l      list the archive contents\n  -d DIR  extract into DIR');

  /* ---------------- file ---------------- */

  register('file', async (ctx, args) => {
    const files = args.filter(a => !a.startsWith('-'));
    const brief = args.includes('-b');
    if (!files.length) { ctx.err('Usage: file [-bchikLlNnprsSvzZ0] [--apple] [--extension] [--mime-type] [--mime-encoding] [-e testname] [-F separator] [-f namefile] [-m magicfiles] file ...\n'); return 1; }
    let code = 0;
    for (const f of files) {
      const abs = P(ctx, f);
      const nd = ctx.fs.lookup(abs, false);
      let desc;
      if (!nd) { ctx.out(`${f}: cannot open \`${f}' (No such file or directory)\n`); code = 1; continue; }
      if (nd.type === 'dir') desc = 'directory';
      else if (nd.type === 'link') { const t = ctx.fs.lookup(abs); desc = `symbolic link to ${nd.target}`; void t; }
      else {
        const c = nd.content || '';
        const kind = detect(c);
        if (kind === 'tar') desc = 'POSIX tar archive (GNU)';
        else if (kind === 'gz') desc = `gzip compressed data, from Unix, original size modulo 2^32 ${dataSize(unpack(c).payload.entries || []) || (unpack(c).payload.content || '').length}`;
        else if (kind === 'bz2') desc = 'bzip2 compressed data, block size = 900k';
        else if (kind === 'xz') desc = 'XZ compressed data, checksum CRC64';
        else if (kind === 'zip') desc = 'Zip archive data, at least v2.0 to extract';
        else if (c.startsWith('\x7fELF')) desc = 'ELF 64-bit LSB pie executable, x86-64, version 1 (SYSV), dynamically linked, interpreter /lib64/ld-linux-x86-64.so.2, stripped';
        else if (nd.vsize !== undefined && c === '') desc = 'data';
        else if (c === '') desc = 'empty';
        else if (c.startsWith('#!')) { const sh = c.split('\n')[0].slice(2).trim(); desc = (/bash/.test(sh) ? 'Bourne-Again shell script' : /sh$/.test(sh) ? 'POSIX shell script' : /python/.test(sh) ? 'Python script' : `${sh} script`) + ', ASCII text executable'; }
        else if (/^PNG|^\x89PNG/.test(c)) desc = 'PNG image data';
        else if (/^<(!DOCTYPE|html)/i.test(c)) desc = 'HTML document, ASCII text';
        else if (/\n$/.test(c) && Math.max(...c.split('\n').map(l => l.length)) > 300) desc = 'ASCII text, with very long lines (' + Math.max(...c.split('\n').map(l => l.length)) + ')';
        else if (/[^\x00-\x7f]/.test(c)) desc = 'Unicode text, UTF-8 text';
        else desc = 'ASCII text';
        if (desc.startsWith('ASCII text') && /\r\n/.test(c)) desc += ', with CRLF line terminators';
        if (desc.startsWith('ASCII text') && !c.endsWith('\n') && c !== '') desc += ', with no line terminators';
      }
      ctx.out(brief ? desc + '\n' : `${f}: ${desc}\n`);
    }
    return code;
  }, 'file - determine file type\n\nUsage: file [-b] FILE...\n\nLooks at what is INSIDE a file (not its name) to decide what it is.');

  window.Archive = { detect, pack, unpack };
})();
