/* Scripting builtins: declare/local/readonly (arrays, integers, read-only), unset, set -e/-u/-x/-o pipefail,
   trap, getopts, mapfile/readarray, a fuller read, bash -n/-x, and bc. These sit on top of the
   interpreter's array / option / trap state (see shell.js). */
'use strict';

(function () {
  const SIGS = { EXIT: 0, HUP: 1, INT: 2, QUIT: 3, ILL: 4, TRAP: 5, ABRT: 6, BUS: 7, FPE: 8, KILL: 9, USR1: 10, SEGV: 11, USR2: 12, PIPE: 13, ALRM: 14, TERM: 15, CHLD: 17, CONT: 18, STOP: 19, TSTP: 20 };
  const SIGBYNUM = Object.fromEntries(Object.entries(SIGS).map(([k, v]) => [v, k]));
  const PSEUDO = new Set(['ERR', 'DEBUG', 'RETURN']);
  const OPT_NAMES = { errexit: 'e', nounset: 'u', xtrace: 'x', pipefail: 'pipefail', noglob: 'f', noclobber: 'C', verbose: 'v', allexport: 'a', noexec: 'n', monitor: 'm', braceexpand: 'B', history: 'H' };
  const q = (s) => "'" + String(s).replace(/'/g, "'\\''") + "'";
  const dq = (s) => '"' + String(s).replace(/(["\\$`])/g, '\\$1') + '"';

  /* ---------------- declare / local / readonly ---------------- */
  function snapshotArr(a) { return a ? { kind: a.kind, d: new Map(a.d) } : null; }

  function showVar(sh, name) {
    const a = sh.arrays[name];
    const flags = (a ? (a.kind === 'A' ? 'A' : 'a') : '') + (sh.intVars.has(name) ? 'i' : '') + (sh.readonlyVars.has(name) ? 'r' : '') + (sh.exported.has(name) ? 'x' : '');
    if (a) {
      const body = sh._akeys(a).map(k => `[${a.kind === 'A' ? k : k}]=${dq(a.d.get(k))}`).join(' ');
      return `declare -${flags || 'a'} ${name}=(${body}${a.kind === 'A' && body ? ' ' : ''})`;
    }
    const v = sh.getVar(name);
    if (v === undefined) return null;
    return `declare -${flags || '-'} ${name}=${dq(v)}`;
  }

  async function declareImpl(ctx, args, cmd) {
    const sh = ctx.shell;
    const flags = new Set(); const names = [];
    let endFlags = false;
    for (const a of args) {
      if (!endFlags && a === '--') { endFlags = true; continue; }
      if (!endFlags && /^[-+][a-zA-Z]+$/.test(a)) { for (const c of a.slice(1)) { if (a[0] === '-') flags.add(c); else flags.delete(c); } }
      else names.push(a);
    }
    if (cmd === 'readonly') flags.add('r');
    if (cmd === 'local' && !sh.localStack.length) { ctx.err('bash: local: can only be used in a function\n'); return 1; }
    if (flags.has('f') || flags.has('F')) {
      const list = names.length ? names : Object.keys(sh.funcs).sort();
      let code = 0;
      for (const n of list) {
        if (!sh.funcs[n]) { code = 1; continue; }
        ctx.out(flags.has('F') ? `declare -f ${n}\n` : `${n} () \n{ \n    :\n}\n`);
      }
      return code;
    }
    if (flags.has('p') || (!names.length && cmd !== 'local')) {
      if (names.length) { let code = 0; for (const n of names) { const l = showVar(sh, n); if (l) ctx.out(l + '\n'); else { ctx.err(`bash: ${cmd}: ${n}: not found\n`); code = 1; } } return code; }
      const all = new Set([...Object.keys(sh.env), ...Object.keys(sh.arrays)]);
      const want = [...all].filter(n => !(n === '__ae')).sort();
      for (const n of want) {
        if (flags.has('r') && !sh.readonlyVars.has(n)) continue;
        if (flags.has('x') && !sh.exported.has(n)) continue;
        if (flags.has('a') && !(sh.arrays[n] && sh.arrays[n].kind === 'a')) continue;
        if (flags.has('A') && !(sh.arrays[n] && sh.arrays[n].kind === 'A')) continue;
        if (flags.has('i') && !sh.intVars.has(n)) continue;
        const l = showVar(sh, n); if (l) ctx.out(l + '\n');
      }
      return 0;
    }
    if (cmd === 'local' && !names.length) return 0;
    const isLocal = sh.localStack.length > 0 && (cmd === 'local' || (cmd !== 'readonly' && !flags.has('g')));
    const scope = isLocal ? sh.localStack[sh.localStack.length - 1] : null;
    let code = 0;
    for (const raw of names) {
      const m = /^([A-Za-z_]\w*)(\+?)(?:=(.*))?$/s.exec(raw);
      if (!m) { ctx.err(`bash: ${cmd}: \`${raw}': not a valid identifier\n`); code = 1; continue; }
      const [, name, plus, val] = m;
      const append = plus === '+';
      let lit = null;
      if (val !== undefined && val.startsWith('\u0001A')) lit = sh._lits[parseInt(val.slice(2), 10)];
      if (sh.readonlyVars.has(name) && (val !== undefined || flags.has('a') || flags.has('A'))) { ctx.err(`${sh._errPre()}${name}: readonly variable\n`); code = 1; continue; }
      const wantArr = flags.has('a') || flags.has('A') || lit;
      if (isLocal) {
        scope.__arrs = scope.__arrs || {};
        if (!(name in scope.__arrs)) scope.__arrs[name] = snapshotArr(sh.arrays[name]);
        if (!wantArr) { delete sh.arrays[name]; }
      }
      if (flags.has('i')) sh.intVars.add(name); else if (m && raw.length && cmd !== 'readonly' && flags.size && !flags.has('i') && false) sh.intVars.delete(name);
      if (wantArr) {
        const kind = flags.has('A') ? 'A' : 'a';
        if (lit) sh._assignArray(name, lit, append, kind);
        else if (!sh.arrays[name] || sh.arrays[name].kind !== kind) {
          const old = sh._scalarGet(name);
          sh.arrays[name] = { kind, d: new Map() };
          if (old !== undefined && kind === 'a') sh.arrays[name].d.set(0, old);
          delete sh.env[name];
          if (isLocal) delete scope[name];
        }
        if (val !== undefined && !lit && kind === 'a') sh.arrays[name].d.set(0, val);
      } else if (isLocal) {
        let v = val === undefined ? (Object.prototype.hasOwnProperty.call(scope, name) ? scope[name] : '') : val;
        if (val !== undefined && sh.intVars.has(name)) v = String(sh._arith(val));
        scope[name] = v;
      } else if (val !== undefined) {
        if (sh.setVar(name, val, append) === false) { code = 1; continue; }
      } else if (sh.env[name] === undefined && !sh.arrays[name]) sh.env[name] = '';
      if (flags.has('x')) sh.exported.add(name);
      if (flags.has('r')) sh.readonlyVars.add(name);
    }
    return code;
  }
  register('declare', (ctx, args) => declareImpl(ctx, args, 'declare'), 'declare - set variable values and attributes\n\nUsage: declare [-aAirx] [-p] [NAME[=VALUE] ...]\n\n  -a  indexed array   -A  associative array   -i  integer   -r  read-only   -x  export   -p  display');
  register('typeset', (ctx, args) => declareImpl(ctx, args, 'declare'), 'typeset - set variable values and attributes (see declare)');
  register('local', (ctx, args) => declareImpl(ctx, args, 'local'), 'local - define local variables in a function\n\nUsage: local [-a] [-A] [-i] NAME[=VALUE] ...\n\nA local variable exists only inside the function (and the functions it calls).');
  register('readonly', async (ctx, args) => {
    if (!args.length || args[0] === '-p') {
      const sh = ctx.shell;
      for (const n of [...sh.readonlyVars].sort()) { const l = showVar(sh, n); if (l) ctx.out(l + '\n'); }
      return 0;
    }
    return declareImpl(ctx, args, 'readonly');
  }, 'readonly - mark shell variables as unchangeable\n\nUsage: readonly NAME[=VALUE] ...\n\nAfter this, assigning to NAME (or unsetting it) is an error.');

  register('unset', async (ctx, args) => {
    const sh = ctx.shell;
    let fn = false, code = 0;
    for (const a of args) {
      if (a === '-v') { fn = false; continue; }
      if (a === '-f') { fn = true; continue; }
      if (fn) { delete sh.funcs[a]; continue; }
      if (sh.unsetVar(a) === false) code = 1;
    }
    return code;
  }, 'unset - unset values and attributes of shell variables\n\nUsage: unset [-v] [-f] NAME ...\n       unset ARRAY[INDEX]\n\n  -v  treat each NAME as a variable (the default)\n  -f  treat each NAME as a function');

  /* ---------------- set ---------------- */
  register('set', async (ctx, args) => {
    const sh = ctx.shell;
    if (!args.length) {
      for (const k of Object.keys(sh.env).sort()) if (k !== '__ae') ctx.out(`${k}=${/[^\w@%+=:,./-]/.test(sh.env[k]) ? q(sh.env[k]) : sh.env[k]}\n`);
      for (const [k, a] of Object.entries(sh.arrays)) ctx.out(showVar(sh, k).replace(/^declare -\w+ /, '') + '\n');
      return 0;
    }
    let i = 0;
    for (; i < args.length; i++) {
      const a = args[i];
      if (a === '--') { sh.positional = [sh.positional[0], ...args.slice(i + 1)]; return 0; }
      if (a === '-o' || a === '+o') {
        const nm = args[i + 1];
        if (nm === undefined) {
          for (const [n, f] of Object.entries(OPT_NAMES)) ctx.out(`${n.padEnd(15)}${sh.opts[f] ? 'on' : 'off'}\n`);
          return 0;
        }
        i++;
        if (!OPT_NAMES[nm]) { ctx.err(`bash: set: ${nm}: invalid option name\n`); return 1; }
        sh.opts[OPT_NAMES[nm]] = a === '-o';
        continue;
      }
      if (/^[-+][a-zA-Z]+$/.test(a)) {
        for (const c of a.slice(1)) {
          if (c === 'o') { const nm = args[++i]; if (!OPT_NAMES[nm]) { ctx.err(`bash: set: ${nm}: invalid option name\n`); return 1; } sh.opts[OPT_NAMES[nm]] = a[0] === '-'; continue; }
          if (!'euxfvCanmBH'.includes(c)) { ctx.err(`bash: set: ${a[0]}${c}: invalid option\nset: usage: set [-abefhkmnptuvxBCHP] [-o option-name] [--] [arg ...]\n`); return 2; }
          sh.opts[c] = a[0] === '-';
        }
        continue;
      }
      break;
    }
    if (i < args.length) sh.positional = [sh.positional[0], ...args.slice(i)];
    return 0;
  }, 'set - set or unset shell options and positional parameters\n\nUsage: set [-eux] [-o option] [--] [ARG ...]\n\n  -e          exit immediately if a command fails\n  -u          treat unset variables as an error\n  -x          print each command before running it\n  -o pipefail a pipeline fails if any command in it fails\n  +e, +u, +x  turn the option off again\n  set -- a b  set the positional parameters ($1 $2 ...)');

  /* ---------------- trap ---------------- */
  const normSig = (s) => {
    s = String(s).toUpperCase();
    if (/^\d+$/.test(s)) return SIGBYNUM[parseInt(s, 10)] || null;
    s = s.replace(/^SIG/, '');
    return (s in SIGS || PSEUDO.has(s)) ? s : null;
  };
  register('trap', async (ctx, args) => {
    const sh = ctx.shell;
    if (args[0] === '-l') {
      ctx.out(Object.entries(SIGS).filter(([k]) => k !== 'EXIT').map(([k, v]) => `${String(v).padStart(2)}) SIG${k}`).join('\t').replace(/(?:[^\t]*\t){4}[^\t]*/g, (m) => m + '\n').replace(/\t\n/g, '\n') + '\n');
      return 0;
    }
    if (!args.length || args[0] === '-p') {
      for (const [k, h] of Object.entries(sh.traps)) ctx.out(`trap -- ${q(h)} ${k === 'EXIT' || PSEUDO.has(k) ? k : 'SIG' + k}\n`);
      return 0;
    }
    let handler = args[0], sigs = args.slice(1);
    if (!sigs.length || (/^\d+$/.test(handler) && sigs.length === 0)) { sigs = args; handler = '-'; }
    let code = 0;
    for (const s of sigs) {
      const n = normSig(s);
      if (n === null) { ctx.err(`bash: trap: ${s}: invalid signal specification\n`); code = 1; continue; }
      if (handler === '-') delete sh.traps[n]; else sh.traps[n] = handler;
    }
    return code;
  }, 'trap - run a command when the shell receives a signal or an event\n\nUsage: trap \'COMMANDS\' SIGNAL...\n       trap - SIGNAL        remove the trap\n       trap -p              list traps\n\nSIGNAL can be EXIT (script ends), ERR (a command fails), INT (Ctrl-C), TERM, HUP, USR1 ...\nExample: trap \'rm -f "$tmp"; echo cleaned up\' EXIT');

  /* ---------------- getopts ---------------- */
  register('getopts', async (ctx, args) => {
    const sh = ctx.shell;
    if (args.length < 2) { ctx.err('bash: getopts: usage: getopts optstring name [arg ...]\n'); return 2; }
    let optstr = args[0]; const name = args[1];
    const params = args.length > 2 ? args.slice(2) : sh.positional.slice(1);
    const silent = optstr[0] === ':'; if (silent) optstr = optstr.slice(1);
    let optind = parseInt(sh.getVar('OPTIND') || '1', 10) || 1;
    if (optind !== sh._lastOptind) sh._optpos = 0;
    delete sh.env.OPTARG;
    const prog = sh.positional[0];
    const cur = params[optind - 1];
    const finish = (pos, opt, arg, ret) => { sh.env.OPTIND = String(optind); sh._lastOptind = optind; sh._optpos = pos; sh.setVar(name, opt); if (arg !== undefined) sh.env.OPTARG = arg; return ret; };
    if (cur === undefined || cur === '-' || cur[0] !== '-') return finish(0, '?', undefined, 1);
    if (cur === '--') { optind++; return finish(0, '?', undefined, 1); }
    let pos = sh._optpos || 1;
    const ch = cur[pos]; pos++;
    const spec = optstr.indexOf(ch);
    const adv = () => { if (pos >= cur.length) { optind++; pos = 0; } };
    if (spec === -1 || ch === ':') {
      adv();
      if (silent) return finish(pos, '?', ch, 0);
      ctx.err(`${prog}: illegal option -- ${ch}\n`);
      return finish(pos, '?', undefined, 0);
    }
    if (optstr[spec + 1] === ':') {
      let arg;
      if (pos < cur.length) { arg = cur.slice(pos); optind++; }
      else {
        optind++;
        if (params[optind - 1] === undefined) {
          pos = 0;
          if (silent) return finish(0, ':', ch, 0);
          ctx.err(`${prog}: option requires an argument -- ${ch}\n`);
          return finish(0, '?', undefined, 0);
        }
        arg = params[optind - 1]; optind++;
      }
      return finish(0, ch, arg, 0);
    }
    adv();
    return finish(pos, ch, undefined, 0);
  }, 'getopts - parse option arguments\n\nUsage: getopts OPTSTRING NAME [ARG ...]\n\nUsed in a while loop to walk through the options of a script:\n  while getopts "ab:" opt; do ... done\nA letter followed by ":" takes a value (left in $OPTARG). A leading ":" in OPTSTRING\nturns on silent error handling. $OPTIND is the index of the next argument.');

  /* ---------------- read / mapfile ---------------- */
  register('read', async (ctx, args) => {
    const sh = ctx.shell;
    let prompt = '', raw = false, silent = false, nchars = 0, arr = null, delim = '\n', exactN = false;
    const names = [];
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (/^-[a-zA-Z]+$/.test(a)) {
        for (let k = 1; k < a.length; k++) {
          const c = a[k];
          if ('pnNdtuia'.includes(c)) {
            const val = k + 1 < a.length ? a.slice(k + 1) : args[++i];
            if (c === 'p') prompt = val || ''; else if (c === 'n' || c === 'N') { nchars = parseInt(val, 10) || 0; exactN = c === 'N'; }
            else if (c === 'd') { delim = val; if (delim === '') delim = '\0'; } else if (c === 'a') arr = val;
            break;
          }
          if (c === 'r') raw = true; else if (c === 's') silent = true;
        }
      } else names.push(a);
    }
    if (!names.length && !arr) names.push('REPLY');
    let line = null;
    const fr = sh.stdinFrames[sh.stdinFrames.length - 1];
    if (fr) {
      if (fr.pos >= fr.text.length) return 1;
      const nl = fr.text.indexOf(delim, fr.pos);
      if (nl === -1) { line = fr.text.slice(fr.pos); fr.pos = fr.text.length; }
      else { line = fr.text.slice(fr.pos, nl); fr.pos = nl + delim.length; }
      if (nchars && line.length > nchars) { fr.pos -= (line.length - nchars) + (nl === -1 ? 0 : delim.length); line = line.slice(0, nchars); }
    } else {
      line = silent ? await ctx.term.readSecret(prompt) : await ctx.term.readLine(prompt);
      if (line === null || line === undefined) return 1;
      if (silent) ctx.out('\n');
    }
    if (nchars) line = line.slice(0, nchars);
    if (!raw) line = line.replace(/\\\n/g, '').replace(/\\(.)/g, '$1');
    void exactN;
    const ifsRaw = sh.getVar('IFS') === undefined ? ' \t\n' : String(sh.getVar('IFS'));
    if (names.length === 1 && names[0] === 'REPLY' && !arr) { sh.setVar('REPLY', line); return 0; }
    const esc = ifsRaw.replace(/[\\\]^-]/g, '\\$&');
    const white = ifsRaw.replace(/[^ \t\n]/g, '');
    const lead = new RegExp('^[' + (white || ' ').replace(/[\\\]^-]/g, '\\$&') + ']+');
    let rest = white ? line.replace(lead, '') : line;
    if (arr) {
      const parts = ifsRaw === '' ? [rest] : rest.split(new RegExp('[' + esc + ']+')).filter((x, k, all) => !(k === all.length - 1 && x === ''));
      sh.arrays[arr] = { kind: 'a', d: new Map(parts.map((x, k) => [k, x])) }; delete sh.env[arr];
      return 0;
    }
    const parts = [];
    for (let k = 0; k < names.length; k++) {
      if (k === names.length - 1) { parts.push(white ? rest.replace(new RegExp('[' + white.replace(/[\\\]^-]/g, '\\$&') + ']+$'), '') : rest); break; }
      const m = ifsRaw === '' ? null : new RegExp('^([^' + esc + ']*)[' + esc + ']*([\\s\\S]*)$').exec(rest);
      parts.push(m ? m[1] : rest); rest = m ? m[2] : '';
    }
    names.forEach((n, k) => sh.setVar(n, parts[k] === undefined ? '' : parts[k]));
    return 0;
  }, 'read - read a line from standard input\n\nUsage: read [-r] [-s] [-p PROMPT] [-n NCHARS] [-d DELIM] [-a ARRAY] [NAME ...]\n\nReads one line and splits it into the named variables (REPLY if none given).\n\n  -p PROMPT   display PROMPT before reading\n  -s          silent: do not echo (for passwords)\n  -r          do not treat backslash as an escape\n  -a ARRAY    store the words in an array\n  -d DELIM    stop at DELIM instead of a newline\n  -n NCHARS   return after NCHARS characters');

  const mapfileFn = async (ctx, args) => {
    const sh = ctx.shell;
    let strip = false, count = 0, skip = 0, delim = '\n', name = 'MAPFILE';
    const rest = [];
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (a === '-t') strip = true; else if (a === '-n') count = parseInt(args[++i], 10) || 0;
      else if (a === '-s') skip = parseInt(args[++i], 10) || 0; else if (a === '-d') delim = args[++i];
      else if (a === '-O' || a === '-u' || a === '-C' || a === '-c') i++;
      else if (a.startsWith('-')) continue; else rest.push(a);
    }
    if (rest.length) name = rest[0];
    let text = ctx.stdin;
    if (!text && !sh.stdinFrames.length && ctx.term && ctx.term.readAllInput) text = await ctx.term.readAllInput();
    const fr = sh.stdinFrames[sh.stdinFrames.length - 1];
    if (fr) { text = fr.text.slice(fr.pos); fr.pos = fr.text.length; }
    const parts = []; let cur = '';
    for (const ch of text || '') { cur += ch; if (ch === delim) { parts.push(cur); cur = ''; } }
    if (cur) parts.push(cur);
    let lines = parts.slice(skip); if (count) lines = lines.slice(0, count);
    if (strip) lines = lines.map(l => (l.endsWith(delim) ? l.slice(0, -delim.length) : l));
    sh.arrays[name] = { kind: 'a', d: new Map(lines.map((l, k) => [k, l])) }; delete sh.env[name];
    return 0;
  };
  register('mapfile', mapfileFn, 'mapfile - read lines from standard input into an array\n\nUsage: mapfile [-t] [-n COUNT] [-s SKIP] [ARRAY]\n\n  -t   remove the trailing newline from each line\nWithout ARRAY the lines go to MAPFILE. Example: mapfile -t lines < file.txt');
  register('readarray', mapfileFn, 'readarray - read lines from standard input into an array (same as mapfile)');

  /* ---------------- bash / sh ---------------- */
  const bashFn = async (ctx, args) => {
    const sh = ctx.shell;
    let i = 0, cmd = null, login = false, check = false; const shellOpts = {};
    for (; i < args.length; i++) {
      const a = args[i];
      if (a === '-c') { cmd = args[++i]; i++; break; }
      if (a === '-l' || a === '--login') { login = true; continue; }
      if (a === '-o' || a === '+o') { const nm = args[++i]; if (OPT_NAMES[nm]) shellOpts[OPT_NAMES[nm]] = a === '-o'; continue; }
      if (a === '--version') { ctx.out('GNU bash, version 5.1.16(1)-release (x86_64-pc-linux-gnu)\n'); return 0; }
      if (a === '--') { i++; break; }
      if (/^[-+][a-zA-Z]+$/.test(a)) { for (const c of a.slice(1)) { if (c === 'o') { const nm = args[++i]; if (OPT_NAMES[nm]) shellOpts[OPT_NAMES[nm]] = a[0] === '-'; } else if (c === 'n') check = true; else if ('euxfvC'.includes(c)) shellOpts[c] = a[0] === '-'; else if (c === 'l') login = true; else if (c === 'c' && cmd === null) { cmd = args[++i]; } } if (cmd !== null) { i++; break; } continue; }
      break;
    }
    if (cmd !== null) {
      const rest = args.slice(i);
      const name = rest[0] || 'bash';
      return sh.runScript(cmd, ctx.ctrl, name, rest.slice(1), { shellOpts, check });
    }
    if (i < args.length) {
      const file = args[i];
      const node = ctx.fs.lookup(ctx.fs.norm(file, ctx.cwd, ctx.env.HOME));
      if (!node) { ctx.err(`${ctx.argv0 || 'bash'}: ${file}: No such file or directory\n`); return 127; }
      if (node.type === 'dir') { ctx.err(`${ctx.argv0 || 'bash'}: ${file}: Is a directory\n`); return 126; }
      if (!ctx.fs.can(node, 'r', ctx.user)) { ctx.err(`${ctx.argv0 || 'bash'}: ${file}: Permission denied\n`); return 126; }
      return sh.runScript(node.content || '', ctx.ctrl, file, args.slice(i + 1), { shellOpts, check });
    }
    if (ctx.stdin) return sh.runScript(ctx.stdin, ctx.ctrl, 'bash', [], { shellOpts, check });
    await sh.startSession({ push: true, login });
    return 0;
  };
  const BASH_MAN = 'bash - GNU Bourne-Again SHell\n\nUsage: bash [OPTIONS] [-c COMMAND] [SCRIPT [ARGS]]\n       bash            start a new interactive shell (type exit to leave it)\n\n  -c COMMAND   run COMMAND and exit\n  SCRIPT       run the commands in the file SCRIPT\n  -n           read commands but do not run them (syntax check)\n  -x           print each command (after expansion) before running it\n  -e           exit as soon as a command fails\n  -u           treat unset variables as an error\n  -o pipefail  a pipeline fails if any command in it fails';
  register('bash', bashFn, BASH_MAN);
  register('sh', bashFn, 'sh - POSIX shell (here: the same as bash)\n\nUsage: sh [-c COMMAND] [SCRIPT [ARGS]]');

  /* ---------------- bc ---------------- */
  // Arbitrary-precision decimals: value = BigInt(int) / 10^scale
  const P10 = (n) => 10n ** BigInt(n);
  const D = (int, sc) => ({ i: int, s: sc });
  const norm = (a, sc) => (a.s === sc ? a.i : a.s < sc ? a.i * P10(sc - a.s) : a.i / P10(a.s - sc));
  const parseNum = (t) => { const [w, f = ''] = t.split('.'); return D(BigInt((w || '0') + f), f.length); };
  const fmtNum = (a) => {
    let neg = a.i < 0n; let abs = neg ? -a.i : a.i;
    let str = abs.toString().padStart(a.s + 1, '0');
    const w = str.slice(0, str.length - a.s), f = a.s ? str.slice(str.length - a.s) : '';
    let out = f ? `${w === '0' ? '' : w}.${f}` : w;
    if (out === '' || out === '.') out = '0';
    if (neg && /[1-9]/.test(out)) out = '-' + out;
    return out;
  };
  const toFloat = (a) => Number(a.i) / Number(P10(a.s));
  const fromFloat = (x, sc) => { const s = x.toFixed(Math.max(sc, 0)); const neg = s.startsWith('-'); const d = parseNum(neg ? s.slice(1) : s); return D(neg ? -d.i : d.i, d.s); };

  function bcRun(text, lib, out, err) {
    const vars = Object.create(null); let scale = lib ? 20 : 0; const funcs = {};
    const lines = text.replace(/\/\*[\s\S]*?\*\//g, '').split(/[\n;]/);
    const trunc = (a, sc) => D(norm(a, sc), sc);
    function parseExpr(src) {
      let i = 0;
      const ws = () => { while (src[i] === ' ' || src[i] === '\t') i++; };
      const prim = () => {
        ws();
        if (src[i] === '(') { i++; const v = expr(); ws(); i++; return v; }
        if (src[i] === '-') { i++; const v = unary(); return D(-v.i, v.s); }
        if (src[i] === '+') { i++; return unary(); }
        let m = /^(\d+\.?\d*|\.\d+)/.exec(src.slice(i));
        if (m) { i += m[0].length; return parseNum(m[0].startsWith('.') ? '0' + m[0] : m[0]); }
        m = /^([a-z_]\w*)\s*\(/.exec(src.slice(i));
        if (m) {
          i += m[0].length; const arg = expr(); ws(); i++;
          const fl = toFloat(arg);
          switch (m[1]) {
            case 'sqrt': { if (arg.i < 0n) throw new Error('square root of negative number'); const sc = Math.max(scale, arg.s); const scaled = norm(arg, 2 * sc); let x = BigInt(Math.floor(Math.sqrt(Number(scaled)))); if (x === 0n && scaled > 0n) x = 1n; for (let k = 0; k < 60; k++) { const nx = (x + scaled / x) / 2n; if (nx === x || nx === x + 1n || nx + 1n === x) { x = nx; break; } x = nx; } while (x * x > scaled) x--; while ((x + 1n) * (x + 1n) <= scaled) x++; return D(x, sc); }
            case 's': return fromFloat(Math.sin(fl), scale);
            case 'c': return fromFloat(Math.cos(fl), scale);
            case 'a': return fromFloat(Math.atan(fl), scale);
            case 'l': return fromFloat(Math.log(fl), scale);
            case 'e': return fromFloat(Math.exp(fl), scale);
            default: throw new Error(`Function ${m[1]} not defined.`);
          }
        }
        m = /^([a-z_]\w*)/.exec(src.slice(i));
        if (m) { i += m[0].length; if (m[1] === 'scale') return D(BigInt(scale), 0); const v = vars[m[1]]; return v || D(0n, 0); }
        throw new Error('syntax error');
      };
      const unary = () => prim();
      const pow = () => { const b = prim(); ws(); if (src[i] === '^') { i++; const e = pow(); const n = Number(norm(e, 0)); if (n >= 0) { let r = D(1n, 0); for (let k = 0; k < n; k++) r = D(r.i * b.i, r.s + b.s); const sc = Math.min(r.s, Math.max(scale, b.s)); return trunc(r, sc); } let r = D(1n, 0); for (let k = 0; k < -n; k++) r = D(r.i * b.i, r.s + b.s); const num = D(P10(r.s), r.s); const q = (num.i * P10(scale + r.s)) / r.i; return D(q, scale); } return b; };
      const mulOps = () => {
        let l = pow();
        for (;;) {
          ws(); const o = src[i];
          if (o !== '*' && o !== '/' && o !== '%') return l;
          i++; const r = pow();
          if (o === '*') { const full = D(l.i * r.i, l.s + r.s); l = trunc(full, Math.min(full.s, Math.max(scale, l.s, r.s))); }
          else {
            if (r.i === 0n) throw new Error('Divide by zero');
            // a/b at `scale` digits: (a * 10^(scale + b.s)) / (b * 10^a.s)
            const num = l.i * P10(scale + r.s), den = r.i * P10(l.s);
            const qv = num / den;
            if (o === '/') l = D(qv, scale);
            else { const qq = D(qv, scale); const prod = D(qq.i * r.i, qq.s + r.s); const sc = Math.max(l.s, prod.s); l = D(norm(l, sc) - norm(prod, sc), sc); }
          }
        }
      };
      const addOps = () => {
        let l = mulOps();
        for (;;) {
          ws(); const o = src[i];
          if (o !== '+' && o !== '-') return l;
          i++; const r = mulOps(); const sc = Math.max(l.s, r.s);
          l = D(norm(l, sc) + (o === '+' ? 1n : -1n) * norm(r, sc), sc);
        }
      };
      const cmp = () => {
        const l = addOps(); ws();
        const m = /^(==|!=|<=|>=|<|>)/.exec(src.slice(i));
        if (!m) return l; i += m[0].length; const r = addOps(); const sc = Math.max(l.s, r.s); const a = norm(l, sc), b = norm(r, sc);
        const t = { '==': a === b, '!=': a !== b, '<=': a <= b, '>=': a >= b, '<': a < b, '>': a > b }[m[1]];
        return D(t ? 1n : 0n, 0);
      };
      const expr = cmp;
      return { run: () => { const v = expr(); ws(); if (i < src.length) throw new Error('syntax error'); return v; }, expr, ws, pos: () => i };
    }
    for (const lineRaw of lines) {
      const line = lineRaw.trim(); if (!line) continue;
      if (line === 'quit') return 0;
      try {
        let m;
        if ((m = /^([a-z_]\w*)\s*=\s*(.+)$/.exec(line)) && !/^[=<>!]=/.test(line.slice(m[1].length).trim())) {
          const v = parseExpr(m[2]).run();
          if (m[1] === 'scale') scale = Number(norm(v, 0)); else vars[m[1]] = v;
          continue;
        }
        if ((m = /^print\s+(.*)$/.exec(line))) { out(m[1].replace(/^"|"$/g, '')); continue; }
        if (/^"[^"]*"$/.test(line)) { out(line.slice(1, -1)); continue; }
        const v = parseExpr(line).run();
        out(fmtNum(v) + '\n');
      } catch (e) { err(`(standard_in) 1: ${e.message}\n`); }
    }
    return 0;
  }
  register('bc', async (ctx, args) => {
    const lib = args.includes('-l') || args.includes('--mathlib');
    const files = args.filter(a => !a.startsWith('-'));
    let text = ctx.stdin || '';
    for (const f of files) { const nd = ctx.fs.lookup(ctx.fs.norm(f, ctx.cwd, ctx.env.HOME)); if (!nd) { ctx.err(`bc: cannot open file ${f}\n`); return 1; } text = nd.content + '\n' + text; }
    if (!text && !files.length && ctx.shell.stdinFrames.length === 0 && ctx.term && ctx.term.readAllInput) text = await ctx.term.readAllInput();
    if (args.includes('-q') || true) { /* the GNU banner is suppressed when input is piped */ }
    return bcRun(text, lib, (s) => ctx.out(s), (s) => ctx.err(s));
  }, 'bc - an arbitrary precision calculator language\n\nUsage: echo "EXPRESSION" | bc [-l]\n\n  scale=N   digits after the decimal point for division (default 0)\n  -l        load the math library (scale 20; s(), c(), a(), l(), e(), sqrt())\nExample: echo "scale=2; 10/3" | bc');
})();
