/* Shell builtins: source, read, export, umask, test/[, declare, set, shift,
   echo, printf, alias, type, exit, bash/sh, and friends. These need access to
   the interpreter's own state (variables, functions, sessions). */
'use strict';

(function () {
  const BUILTINS = new Set(['.', ':', '[', 'alias', 'bg', 'bind', 'break', 'builtin', 'cd', 'command',
    'continue', 'declare', 'echo', 'eval', 'exec', 'exit', 'export', 'false', 'fg', 'getopts', 'hash',
    'help', 'history', 'jobs', 'kill', 'let', 'local', 'logout', 'popd', 'printf', 'pushd', 'pwd', 'read',
    'readonly', 'return', 'set', 'shift', 'source', 'test', 'times', 'trap', 'true', 'type', 'typeset',
    'ulimit', 'umask', 'unalias', 'unset', 'wait']);
  window.SHELL_BUILTINS = BUILTINS;

  const sq = (s) => "'" + String(s).replace(/'/g, "'\\''") + "'";

  /* ---------- true/false/: ---------- */
  register(':', async () => 0, ': - null command');
  register('true', async () => 0, 'true - do nothing, successfully');
  register('false', async () => 1, 'false - do nothing, unsuccessfully');

  /* ---------- test / [ ---------- */
  register('test', async (ctx, args) => ctx.shell.evalTest(args),
    'test - check file types and compare values\n\nUsage: test EXPRESSION\n       [ EXPRESSION ]\n\n  -e FILE   file exists          -f FILE   is a regular file\n  -d FILE   is a directory       -r/-w/-x  readable/writable/executable\n  -s FILE   size greater than 0  -z STR    string is empty\n  -n STR    string is not empty  A = B     strings are equal\n  A -eq B   integers equal (also -ne -lt -le -gt -ge)\n  ! EXPR    negate    EXPR -a EXPR  and    EXPR -o EXPR  or');
  register('[', async (ctx, args) => {
    if (args[args.length - 1] !== ']') { ctx.err('bash: [: missing `]\'\n'); return 2; }
    return ctx.shell.evalTest(args.slice(0, -1));
  }, '[ - check file types and compare values (same as test)');

  /* ---------- source / eval / exec ---------- */
  const sourceFn = async (ctx, args) => {
    if (!args.length) { ctx.err('bash: source: filename argument required\nsource: usage: source filename [arguments]\n'); return 2; }
    let p = args[0], node = null;
    const abs = ctx.fs.norm(p, ctx.cwd, ctx.env.HOME);
    node = ctx.fs.lookup(abs);
    if (!node && !p.includes('/')) {
      for (const d of (ctx.env.PATH || '').split(':')) {
        const cand = ctx.fs.lookup(ctx.fs.norm(d + '/' + p, '/', '/'));
        if (cand && cand.type === 'file') { node = cand; break; }
      }
    }
    if (!node) { ctx.err(`bash: ${p}: No such file or directory\n`); return 1; }
    if (node.type === 'dir') { ctx.err(`bash: ${p}: Is a directory\n`); return 1; }
    if (!ctx.fs.can(node, 'r', ctx.user)) { ctx.err(`bash: ${p}: Permission denied\n`); return 1; }
    return ctx.shell.runScript(node.content || '', ctx.ctrl, p, args.slice(1), { sourced: true });
  };
  register('source', sourceFn, 'source - execute commands from a file in the current shell\n\nUsage: source FILENAME [ARGUMENTS]\n\nSame as: . FILENAME');
  register('.', sourceFn, '. - execute commands from a file in the current shell\n\nUsage: . FILENAME [ARGUMENTS]');

  register('eval', async (ctx, args) => {
    if (!args.length) return 0;
    return ctx.shell._execSource(args.join(' '), { ctrl: ctx.ctrl, pid: ctx.pid });
  }, 'eval - execute arguments as a shell command');

  register('exec', async (ctx, args) => {
    if (!args.length) return 0;
    if (args[0] === 'bash' || args[0] === '-l' || args[0] === 'sh') {
      ctx.shell.startSession({ push: false, login: args.includes('-l') });
      return 0;
    }
    const code = await ctx.shell.runCommand(ctx, args);
    return code;
  }, 'exec - replace the shell with the given command\n\nUsage: exec [COMMAND [ARGUMENT ...]]');

  /* ---------- flow control ---------- */
  register('return', async (ctx, args) => {
    const n = args[0] !== undefined ? parseInt(args[0], 10) : ctx.shell.lastExit;
    if (!ctx.shell.funcDepth && !ctx.shell.scriptDepth) { ctx.err('bash: return: can only `return\' from a function or sourced script\n'); return 1; }
    throw new ShellCF('return', isNaN(n) ? 2 : n & 255);
  }, 'return - return from a shell function or sourced script\n\nUsage: return [N]');
  register('break', async (ctx, args) => { throw new ShellCF('break', Math.max(1, parseInt(args[0] || '1', 10) || 1)); },
    'break - exit for, while, or until loops\n\nUsage: break [N]');
  register('continue', async (ctx, args) => { throw new ShellCF('continue', Math.max(1, parseInt(args[0] || '1', 10) || 1)); },
    'continue - resume the next iteration of a loop\n\nUsage: continue [N]');
  register('shift', async (ctx, args) => {
    const n = parseInt(args[0] || '1', 10);
    const sh = ctx.shell;
    if (isNaN(n) || n < 0) { ctx.err(`bash: shift: ${args[0]}: shift count out of range\n`); return 1; }
    if (n > sh.positional.length - 1) return 1;
    sh.positional = [sh.positional[0], ...sh.positional.slice(1 + n)];
    return 0;
  }, 'shift - shift positional parameters\n\nUsage: shift [N]');

  /* ---------- variables ---------- */
  register('export', async (ctx, args) => {
    const sh = ctx.shell;
    if (!args.length || args[0] === '-p') {
      for (const k of [...sh.exported].sort()) if (sh.env[k] !== undefined) ctx.out(`declare -x ${k}="${sh.env[k]}"\n`);
      return 0;
    }
    let unexport = false;
    for (const a of args) {
      if (a === '-n') { unexport = true; continue; }
      if (a.startsWith('-')) continue;
      const eq = a.indexOf('=');
      const name = eq === -1 ? a : a.slice(0, eq);
      if (!/^[A-Za-z_]\w*$/.test(name)) { ctx.err(`bash: export: \`${a}': not a valid identifier\n`); return 1; }
      if (eq !== -1) sh.setVar(name, a.slice(eq + 1));
      if (unexport) sh.exported.delete(name); else sh.exported.add(name);
      if (sh.env[name] === undefined && eq === -1) sh.env[name] = '';
      if (sh.env[name] === '' && eq === -1) { /* exported but unset in real bash; keep simple */ }
    }
    return 0;
  }, 'export - set the export attribute for shell variables\n\nUsage: export [NAME[=VALUE] ...]\n       export -p\n\nExported variables are passed on to programs started from this shell.');

  register('env', async (ctx, args) => {
    const sh = ctx.shell;
    const sets = [];
    let i = 0;
    for (; i < args.length; i++) {
      if (/^[A-Za-z_]\w*=/.test(args[i])) sets.push(args[i]); else break;
    }
    if (i < args.length) {
      const saved = {}, wasExp = {};
      for (const s of sets) { const eq = s.indexOf('='); const k = s.slice(0, eq); saved[k] = sh.env[k]; wasExp[k] = sh.exported.has(k); sh.env[k] = s.slice(eq + 1); sh.exported.add(k); }
      try { return await sh.runCommand(ctx, args.slice(i)); }
      finally { for (const k of Object.keys(saved)) { if (saved[k] === undefined) delete sh.env[k]; else sh.env[k] = saved[k]; if (!wasExp[k]) sh.exported.delete(k); } }
    }
    for (const k of [...sh.exported].sort()) if (sh.env[k] !== undefined) ctx.out(`${k}=${sh.env[k]}\n`);
    for (const s of sets) ctx.out(s + '\n');
    return 0;
  }, 'env - run a program in a modified environment, or print the environment\n\nUsage: env [NAME=VALUE]... [COMMAND [ARG]...]');

  register('printenv', async (ctx, args) => {
    const sh = ctx.shell;
    if (!args.length) { for (const k of [...sh.exported]) if (sh.env[k] !== undefined) ctx.out(`${k}=${sh.env[k]}\n`); return 0; }
    let code = 0;
    for (const a of args) { if (sh.exported.has(a) && sh.env[a] !== undefined) ctx.out(sh.env[a] + '\n'); else code = 1; }
    return code;
  }, 'printenv - print all or part of environment\n\nUsage: printenv [VARIABLE]...');

  register('unset', async (ctx, args) => {
    for (const a of args) {
      if (a === '-v') continue;
      if (a === '-f') continue;
      ctx.shell.unsetVar(a);
    }
    return 0;
  }, 'unset - unset values and attributes of shell variables\n\nUsage: unset [NAME ...]');

  register('local', async (ctx, args) => {
    const sh = ctx.shell;
    if (!sh.localStack.length) { ctx.err('bash: local: can only be used in a function\n'); return 1; }
    const scope = sh.localStack[sh.localStack.length - 1];
    for (const a of args) {
      if (a.startsWith('-')) continue;
      const eq = a.indexOf('=');
      scope[eq === -1 ? a : a.slice(0, eq)] = eq === -1 ? '' : a.slice(eq + 1);
    }
    return 0;
  }, 'local - define local variables in a function');

  const declareFn = async (ctx, args) => {
    const sh = ctx.shell;
    const flags = new Set();
    const names = [];
    for (const a of args) { if (/^-[a-zA-Z]+$/.test(a)) for (const c of a.slice(1)) flags.add(c); else names.push(a); }
    if (flags.has('p') || !names.length) {
      const list = names.length ? names : Object.keys(sh.env).sort();
      for (const k of list) if (sh.env[k] !== undefined) ctx.out(`declare ${sh.exported.has(k) ? '-x ' : '-- '}${k}="${sh.env[k]}"\n`);
      return 0;
    }
    for (const a of names) {
      const eq = a.indexOf('=');
      const name = eq === -1 ? a : a.slice(0, eq);
      let val = eq === -1 ? undefined : a.slice(eq + 1);
      if (flags.has('i') && val !== undefined) val = String(sh._arith(val));
      if (sh.localStack.length) { const sc = sh.localStack[sh.localStack.length - 1]; sc[name] = val === undefined ? '' : val; }
      else { if (val !== undefined) sh.env[name] = val; else if (sh.env[name] === undefined) sh.env[name] = ''; }
      if (flags.has('x')) sh.exported.add(name);
    }
    return 0;
  };
  register('declare', declareFn, 'declare - set variable values and attributes\n\nUsage: declare [-xip] [NAME[=VALUE] ...]\n\n  -x  export   -i  integer   -p  display');
  register('typeset', declareFn, 'typeset - set variable values and attributes (see declare)');
  register('readonly', async (ctx, args) => {
    for (const a of args) { if (a.startsWith('-')) continue; const eq = a.indexOf('='); if (eq !== -1) ctx.shell.setVar(a.slice(0, eq), a.slice(eq + 1)); }
    return 0;
  }, 'readonly - mark shell variables as unchangeable');

  register('set', async (ctx, args) => {
    const sh = ctx.shell;
    if (!args.length) { for (const k of Object.keys(sh.env).sort()) ctx.out(`${k}=${sh.env[k]}\n`); return 0; }
    if (args[0] === '--') { sh.positional = [sh.positional[0], ...args.slice(1)]; return 0; }
    return 0; // -e -u -x -o pipefail ... accepted
  }, 'set - set or unset shell options and positional parameters\n\nUsage: set [-eux] [-o option] [--] [ARG ...]');

  register('let', async (ctx, args) => {
    let v = 0;
    for (const a of args) v = ctx.shell._arith(a);
    return v ? 0 : 1;
  }, 'let - evaluate arithmetic expressions\n\nUsage: let EXPRESSION...');

  register('trap', async () => 0, 'trap - trap signals and other events');
  register('hash', async () => 0, 'hash - remember or display program locations');
  register('ulimit', async (ctx) => { ctx.out('unlimited\n'); return 0; }, 'ulimit - modify shell resource limits');
  register('times', async (ctx) => { ctx.out('0m0.000s 0m0.000s\n0m0.000s 0m0.000s\n'); return 0; }, 'times - display process times');
  register('builtin', async (ctx, args) => ctx.shell.runCommand(ctx, args), 'builtin - execute shell builtins');

  register('umask', async (ctx, args) => {
    const sh = ctx.shell;
    const sym = args.includes('-S');
    const rest = args.filter(a => a !== '-S');
    if (!rest.length) {
      const m = sh.umask;
      if (sym) {
        const f = (shift) => { const b = (~m >> shift) & 7; return (b & 4 ? 'r' : '') + (b & 2 ? 'w' : '') + (b & 1 ? 'x' : ''); };
        ctx.out(`u=${f(6)},g=${f(3)},o=${f(0)}\n`);
      } else ctx.out('0' + (m & 0o777).toString(8).padStart(3, '0') + '\n');
      return 0;
    }
    const a = rest[0];
    if (/^[0-7]{1,4}$/.test(a)) { sh.umask = parseInt(a, 8) & 0o777; VFS.umask = sh.umask; return 0; }
    if (/^[ugoa]*[-+=][rwx]*(,[ugoa]*[-+=][rwx]*)*$/.test(a)) {
      let allowed = ~sh.umask & 0o777;
      for (const clause of a.split(',')) {
        const sm = /^([ugoa]*)([-+=])([rwx]*)$/.exec(clause);
        const who = sm[1] || 'a';
        const bits = (sm[3].includes('r') ? 4 : 0) | (sm[3].includes('w') ? 2 : 0) | (sm[3].includes('x') ? 1 : 0);
        for (const [ch, shift] of [['u', 6], ['g', 3], ['o', 0]]) {
          if (!(who.includes(ch) || who.includes('a'))) continue;
          if (sm[2] === '=') allowed = (allowed & ~(7 << shift)) | (bits << shift);
          else if (sm[2] === '+') allowed |= bits << shift; else allowed &= ~(bits << shift);
        }
      }
      sh.umask = ~allowed & 0o777; VFS.umask = sh.umask;
      return 0;
    }
    ctx.err(`bash: umask: ${a}: octal number out of range\n`);
    return 1;
  }, 'umask - display or set file mode creation mask\n\nUsage: umask [-S] [MODE]\n\nThe mask is subtracted from 666 (files) or 777 (directories) when a new one is created.\nFor example, with umask 022 a new file gets mode 644 and a new directory 755.');

  /* ---------- echo / printf ---------- */
  register('echo', async (ctx, args) => {
    let nl = true, esc = false, i = 0;
    for (; i < args.length; i++) {
      const a = args[i];
      if (/^-[neE]+$/.test(a)) { if (a.includes('n')) nl = false; if (a.includes('e')) esc = true; if (a.includes('E')) esc = false; }
      else break;
    }
    let s = args.slice(i).join(' ');
    if (esc) {
      let stop = false;
      s = s.replace(/\\(c|n|t|r|\\|a|b|e|f|v|0[0-7]{0,3}|x[0-9a-fA-F]{1,2})/g, (m, g) => {
        if (stop) return '';
        switch (g[0]) {
          case 'c': stop = true; nl = false; return '';
          case 'n': return '\n'; case 't': return '\t'; case 'r': return '\r'; case '\\': return '\\';
          case 'a': return '\x07'; case 'b': return '\b'; case 'e': return '\x1b'; case 'f': return '\f'; case 'v': return '\v';
          case 'x': return String.fromCharCode(parseInt(g.slice(1), 16));
          default: return String.fromCharCode(parseInt(g.slice(1) || '0', 8));
        }
      });
    }
    ctx.out(s + (nl ? '\n' : ''));
    return 0;
  }, 'echo - display a line of text\n\nUsage: echo [-neE] [STRING]...\n\n  -n   do not output the trailing newline\n  -e   enable interpretation of backslash escapes (\\n, \\t, ...)');

  function formatPrintf(fmt, args) {
    let out = '', ai = 0;
    const next = () => (ai < args.length ? args[ai++] : '');
    const run = () => {
      let used = false;
      for (let i = 0; i < fmt.length; i++) {
        const c = fmt[i];
        if (c === '\\') {
          const n = fmt[++i];
          if (n === 'n') out += '\n'; else if (n === 't') out += '\t'; else if (n === 'r') out += '\r';
          else if (n === '\\') out += '\\'; else if (n === 'a') out += '\x07'; else if (n === 'e') out += '\x1b';
          else if (n === '0' || /[1-7]/.test(n || '')) { const m = /^[0-7]{1,3}/.exec(fmt.slice(i)); out += String.fromCharCode(parseInt(m[0], 8)); i += m[0].length - 1; }
          else out += '\\' + (n || '');
          continue;
        }
        if (c !== '%') { out += c; continue; }
        const m = /^%([-+ 0#]*)(\d+|\*)?(?:\.(\d+))?([diouxXfeEgGcsbq%])/.exec(fmt.slice(i));
        if (!m) { out += c; continue; }
        i += m[0].length - 1;
        const [, fl, wRaw, prec, conv] = m;
        if (conv === '%') { out += '%'; continue; }
        used = true;
        const w = wRaw === '*' ? parseInt(next(), 10) || 0 : parseInt(wRaw || '0', 10);
        let v = next(), s;
        switch (conv) {
          case 'd': case 'i': { const n = parseInt(v, 10) || 0; s = String(Math.abs(n)); if (fl.includes('+') && n >= 0) s = '+' + s; else if (n < 0) s = '-' + s; else if (fl.includes(' ')) s = ' ' + s; break; }
          case 'u': s = String(Math.abs(parseInt(v, 10) || 0)); break;
          case 'o': s = (parseInt(v, 10) || 0).toString(8); break;
          case 'x': s = (parseInt(v, 10) || 0).toString(16); break;
          case 'X': s = (parseInt(v, 10) || 0).toString(16).toUpperCase(); break;
          case 'f': s = (parseFloat(v) || 0).toFixed(prec === undefined ? 6 : parseInt(prec, 10)); break;
          case 'e': case 'E': s = (parseFloat(v) || 0).toExponential(prec === undefined ? 6 : parseInt(prec, 10)).replace(/e([+-])(\d)$/, 'e$10$2'); if (conv === 'E') s = s.toUpperCase(); break;
          case 'g': case 'G': s = String(parseFloat(v) || 0); break;
          case 'c': s = (v || '').charAt(0); break;
          case 'b': s = String(v).replace(/\\n/g, '\n').replace(/\\t/g, '\t').replace(/\\\\/g, '\\'); break;
          case 'q': s = sq(v); break;
          default: s = String(v); if (prec !== undefined) s = s.slice(0, parseInt(prec, 10));
        }
        if (s.length < w) s = fl.includes('-') ? s.padEnd(w) : (fl.includes('0') && 'diouxXfeEg'.includes(conv) ? s.padStart(w, '0') : s.padStart(w));
        out += s;
      }
      return used;
    };
    run();
    while (ai < args.length) { if (!run()) break; }
    return out;
  }

  register('printf', async (ctx, args) => {
    let target = null;
    if (args[0] === '-v') { target = args[1]; args = args.slice(2); }
    if (!args.length) { ctx.err('printf: usage: printf [-v var] format [arguments]\n'); return 2; }
    const out = formatPrintf(args[0], args.slice(1));
    if (target) ctx.shell.setVar(target, out); else ctx.out(out);
    return 0;
  }, 'printf - format and print data\n\nUsage: printf FORMAT [ARGUMENT]...\n\n  %s string   %d integer   %f float   %x hex   %c character   %%  a percent sign\n  \\n newline   \\t tab\n\nExample: printf "%-10s %5d\\n" apples 42');

  /* ---------- read ---------- */
  register('read', async (ctx, args) => {
    const sh = ctx.shell;
    let prompt = '', raw = false, silent = false, nchars = 0, arr = null;
    const names = [];
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (a === '-p') prompt = args[++i] || '';
      else if (a === '-n') nchars = parseInt(args[++i], 10) || 0;
      else if (a === '-t' || a === '-d' || a === '-u') i++;
      else if (a === '-a') arr = args[++i];
      else if (/^-[rse]+$/.test(a)) { if (a.includes('r')) raw = true; if (a.includes('s')) silent = true; }
      else names.push(a);
    }
    if (!names.length) names.push('REPLY');
    let line = null;
    const fr = sh.stdinFrames[sh.stdinFrames.length - 1];
    if (fr) {
      if (fr.pos >= fr.text.length) return 1;
      const nl = fr.text.indexOf('\n', fr.pos);
      if (nl === -1) { line = fr.text.slice(fr.pos); fr.pos = fr.text.length; }
      else { line = fr.text.slice(fr.pos, nl); fr.pos = nl + 1; }
    } else {
      line = silent ? await ctx.term.readSecret(prompt) : await ctx.term.readLine(prompt);
      if (line === null || line === undefined) return 1;
    }
    if (nchars) line = line.slice(0, nchars);
    if (!raw) line = line.replace(/\\(.)/g, '$1');
    const ifs = sh.getVar('IFS') === undefined ? ' \t\n' : sh.getVar('IFS');
    if (names.length === 1 && names[0] === 'REPLY') { sh.setVar('REPLY', line); return 0; }
    const trimmed = line.replace(new RegExp('^[' + ifs.replace(/[\\\]^-]/g, '\\$&') + ']+'), '');
    const parts = [];
    let rest = trimmed;
    for (let k = 0; k < names.length; k++) {
      if (k === names.length - 1) { parts.push(rest.replace(new RegExp('[' + ifs.replace(/[\\\]^-]/g, '\\$&') + ']+$'), '')); break; }
      const m = new RegExp('^([^' + ifs.replace(/[\\\]^-]/g, '\\$&') + ']*)[' + ifs.replace(/[\\\]^-]/g, '\\$&') + ']*([\\s\\S]*)$').exec(rest);
      parts.push(m ? m[1] : rest); rest = m ? m[2] : '';
    }
    names.forEach((n, k) => sh.setVar(n, parts[k] === undefined ? '' : parts[k]));
    void arr;
    return 0;
  }, 'read - read a line from standard input\n\nUsage: read [-r] [-s] [-p PROMPT] [-n NCHARS] [NAME ...]\n\nReads one line and splits it into the named variables (REPLY if none given).\n\n  -p PROMPT   display PROMPT before reading\n  -s          silent: do not echo (for passwords)\n  -r          do not treat backslash as an escape');

  /* ---------- alias / type / command ---------- */
  register('alias', async (ctx, args) => {
    const sh = ctx.shell;
    if (!args.length || args[0] === '-p') {
      for (const k of Object.keys(sh.aliases).sort()) ctx.out(`alias ${k}=${sq(sh.aliases[k])}\n`);
      return 0;
    }
    let code = 0;
    for (const a of args) {
      const eq = a.indexOf('=');
      if (eq === -1) {
        if (sh.aliases[a] !== undefined) ctx.out(`alias ${a}=${sq(sh.aliases[a])}\n`);
        else { ctx.err(`bash: alias: ${a}: not found\n`); code = 1; }
      } else {
        const name = a.slice(0, eq);
        if (!/^[^\s=$`"'\\|&;<>()]+$/.test(name)) { ctx.err(`bash: alias: \`${name}': invalid alias name\n`); code = 1; continue; }
        sh.aliases[name] = a.slice(eq + 1);
      }
    }
    return code;
  }, 'alias - define or display aliases\n\nUsage: alias [NAME[=VALUE] ...]\n\nWithout arguments, prints all aliases. An alias lasts only for this shell session;\nto keep it, add the alias line to ~/.bashrc.');

  register('unalias', async (ctx, args) => {
    const sh = ctx.shell;
    if (args[0] === '-a') { sh.aliases = {}; return 0; }
    let code = 0;
    for (const a of args) { if (sh.aliases[a] !== undefined) delete sh.aliases[a]; else { ctx.err(`bash: unalias: ${a}: not found\n`); code = 1; } }
    return code;
  }, 'unalias - remove each NAME from the list of defined aliases\n\nUsage: unalias [-a] NAME...');

  function describe(sh, name, fs) {
    if (sh.aliases[name] !== undefined) return { kind: 'alias', text: `${name} is aliased to \`${sh.aliases[name]}'` };
    if (sh.funcs[name]) return { kind: 'function', text: `${name} is a function` };
    if (BUILTINS.has(name)) return { kind: 'builtin', text: `${name} is a shell builtin` };
    for (const d of (sh.env.PATH || '').split(':')) {
      const n = fs.lookup(fs.norm(d + '/' + name, '/', '/'));
      if (n && n.type !== 'dir') return { kind: 'file', text: `${name} is ${d}/${name}`, path: `${d}/${name}` };
    }
    if (window.Commands[name]) {
      const dir = ['mount', 'umount', 'fdisk', 'mkfs', 'useradd', 'usermod', 'groupadd', 'userdel', 'passwd', 'chpasswd', 'ip', 'ss', 'reboot', 'shutdown', 'sysctl', 'ldconfig'].includes(name) ? '/usr/sbin' : '/usr/bin';
      return { kind: 'file', text: `${name} is ${dir}/${name}`, path: `${dir}/${name}` };
    }
    return null;
  }

  register('type', async (ctx, args) => {
    let code = 0;
    const t = args.includes('-t'), p = args.includes('-p');
    for (const a of args.filter(x => !x.startsWith('-'))) {
      const d = describe(ctx.shell, a, ctx.fs);
      if (!d) { if (!t) ctx.err(`bash: type: ${a}: not found\n`); code = 1; continue; }
      if (t) ctx.out(d.kind + '\n'); else if (p) { if (d.path) ctx.out(d.path + '\n'); } else ctx.out(d.text + '\n');
    }
    return code;
  }, 'type - display information about command type\n\nUsage: type [-t] NAME...\n\nShows whether NAME is an alias, a shell builtin, a function, or a file on disk.');

  register('command', async (ctx, args) => {
    if (args[0] === '-v' || args[0] === '-V') {
      let code = 0;
      for (const a of args.slice(1)) {
        const d = describe(ctx.shell, a, ctx.fs);
        if (!d) { code = 1; continue; }
        if (args[0] === '-V') ctx.out(d.text + '\n');
        else ctx.out(d.kind === 'alias' ? `alias ${a}='${ctx.shell.aliases[a]}'\n` : (d.path || a) + '\n');
      }
      return code;
    }
    if (!args.length) return 0;
    return ctx.shell.runCommand(ctx, args);
  }, 'command - run a command, bypassing aliases and functions\n\nUsage: command [-v] NAME [ARG ...]');

  register('wait', async (ctx, args) => {
    const sh = ctx.shell;
    const targets = args.length ? args.map(a => sh.findJob(a)).filter(Boolean) : sh.jobs.filter(j => j.status === 'Running');
    for (const j of targets) { if (j.promise) await j.promise; }
    return 0;
  }, 'wait - wait for background jobs to finish\n\nUsage: wait [%JOB | PID]...');

  /* ---------- history ---------- */
  register('history', async (ctx, args) => {
    const sh = ctx.shell;
    if (args[0] === '-c') { sh.history.length = 0; return 0; }
    if (args[0] === '-d') { const n = parseInt(args[1], 10); if (n > 0 && n <= sh.history.length) sh.history.splice(n - 1, 1); return 0; }
    if (args[0] === '-w' || args[0] === '-a' || args[0] === '-r' || args[0] === '-n') return 0;
    const count = args[0] && /^\d+$/.test(args[0]) ? parseInt(args[0], 10) : sh.history.length;
    const start = Math.max(0, sh.history.length - count);
    sh.history.slice(start).forEach((h, i) => ctx.out(`${String(start + i + 1).padStart(5)}  ${h}\n`));
    return 0;
  }, 'history - display or manipulate the history list\n\nUsage: history [N]\n       history -c\n\n  N    show only the last N commands\n  -c   clear the history list\n\nUse !! to repeat the last command, and the Up arrow to recall earlier ones.');

  /* ---------- sessions: bash / exit ---------- */

  // Start a fresh interactive shell: only exported variables survive, aliases and
  // functions are reset, then ~/.bashrc is read — just like opening a new terminal.
  Shell.prototype.startSession = function (opts = {}) {
    const keepEnv = {};
    for (const k of this.exported) if (this.env[k] !== undefined) keepEnv[k] = this.env[k];
    if (opts.push !== false) {
      this.userStack.push({ kind: 'bash', env: { ...this.env }, exported: new Set(this.exported), aliases: { ...this.aliases },
        funcs: { ...this.funcs }, cwd: this.cwd, user: this.user, umask: this.umask });
    }
    for (const k of Object.keys(this.env)) delete this.env[k];
    Object.assign(this.env, keepEnv);
    this.exported = new Set(Object.keys(keepEnv));
    this.aliases = {};
    this.funcs = {};
    this.history = this.history; // history is shared via ~/.bash_history
    return this.loginFiles(opts.login);
  };

  Shell.prototype.loginFiles = async function (login) {
    const home = this.env.HOME;
    if (login) await this.sourceFile(home + '/.profile');
    if (!login || !this.fs.lookup(home + '/.profile')) { /* non-login: only bashrc */ }
    await this.sourceFile(home + '/.bashrc');
    return 0;
  };

  const exitFn = async (ctx, args) => {
    const sh = ctx.shell;
    const code = args[0] !== undefined ? (parseInt(args[0], 10) & 255) : sh.lastExit;
    if (sh.scriptDepth > 0) throw new ShellCF('exit', isNaN(code) ? 2 : code);
    if (sh.containerCtx) {
      const saved = sh.containerCtx.saved;
      sh.fs = saved.fs;
      if (saved.sys) sh.sys = saved.sys;
      sh.fs.groupLookup = (u) => sh.groupsOf(u);
      sh.user = saved.user;
      sh.cwd = saved.cwd;
      Object.assign(sh.env, saved.env);
      const exitMsg = sh.containerCtx.exitMsg || 'exit\n';
      sh.containerCtx = null;
      ctx.out(exitMsg);
      return 0;
    }
    if (sh.userStack.length) {
      const prev = sh.userStack.pop();
      if (prev.kind === 'bash') {
        for (const k of Object.keys(sh.env)) delete sh.env[k];
        Object.assign(sh.env, prev.env);
        sh.exported = prev.exported; sh.aliases = prev.aliases; sh.funcs = prev.funcs;
        sh.cwd = prev.cwd; sh.user = prev.user; sh.umask = prev.umask; VFS.umask = prev.umask;
      } else {
        sh.becomeUser(prev.user);
        sh.cwd = prev.cwd;
      }
      ctx.out('exit\n');
      return 0;
    }
    ctx.out('logout\n\nThis is a lab session — the terminal stays open. (In a real shell, the window would close.)\n');
    return 0;
  };
  register('exit', exitFn, 'exit - exit the shell\n\nUsage: exit [N]\n\nReturns to the previous user after su, closes a nested shell, or leaves a container.\nIn a script, exit stops the script with status N.');
  register('logout', exitFn, 'logout - exit a login shell');

  // bash / sh: run a command string, run a script file, or open a new shell
  const bashFn = async (ctx, args) => {
    const sh = ctx.shell;
    let i = 0, cmd = null, login = false, check = false;
    for (; i < args.length; i++) {
      const a = args[i];
      if (a === '-c') { cmd = args[++i]; i++; break; }
      if (a === '-l' || a === '--login') { login = true; continue; }
      if (a === '-n') { check = true; continue; }
      if (a === '--version') { ctx.out('GNU bash, version 5.1.16(1)-release (x86_64-pc-linux-gnu)\n'); return 0; }
      if (a.startsWith('-')) continue;
      break;
    }
    if (cmd !== null) {
      const rest = args.slice(i);
      const name = rest[0] || 'bash';
      return sh.runScript(cmd, ctx.ctrl, name, rest.slice(1));
    }
    if (i < args.length) {
      const file = args[i];
      const node = ctx.fs.lookup(ctx.fs.norm(file, ctx.cwd, ctx.env.HOME));
      if (!node) { ctx.err(`${ctx.argv0 || 'bash'}: ${file}: No such file or directory\n`); return 127; }
      if (node.type === 'dir') { ctx.err(`${ctx.argv0 || 'bash'}: ${file}: Is a directory\n`); return 126; }
      if (!ctx.fs.can(node, 'r', ctx.user)) { ctx.err(`${ctx.argv0 || 'bash'}: ${file}: Permission denied\n`); return 126; }
      if (check) { try { ShellParse.parse(node.content || '', { eofOk: true }); return 0; } catch (e) { ctx.err(`${file}: ${e.message}\n`); return 2; } }
      return sh.runScript(node.content || '', ctx.ctrl, file, args.slice(i + 1));
    }
    if (ctx.stdin) return sh.runScript(ctx.stdin, ctx.ctrl, 'bash', []);
    await sh.startSession({ push: true, login });
    return 0;
  };
  register('bash', bashFn, 'bash - GNU Bourne-Again SHell\n\nUsage: bash [-c COMMAND] [SCRIPT [ARGS]]\n       bash            start a new interactive shell (type exit to leave it)\n\n  -c COMMAND   run COMMAND and exit\n  SCRIPT       run the commands in the file SCRIPT\n  -n           read commands but do not run them (syntax check)');
  register('sh', bashFn, 'sh - POSIX shell (here: the same as bash)\n\nUsage: sh [-c COMMAND] [SCRIPT [ARGS]]');
})();
