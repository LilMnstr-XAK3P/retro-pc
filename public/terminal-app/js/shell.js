/* Shell — a bash-compatible interpreter (see shell-parse.js for the grammar).
   Variables, expansions ($VAR ${..} $(..) $((..)) ~ globs {a,b}), pipelines,
   redirections, control flow, functions, scripts, job control (&, Ctrl+Z,
   jobs/bg/fg/kill) and aliases. Commands live in commands*.js / cmd-*.js. */
'use strict';

/* Control-flow signal (break/continue/return/exit) — thrown through the executor. */
class ShellCF {
  constructor(kind, n) { this.cf = kind; this.n = n === undefined ? 1 : n; this.code = n === undefined ? 0 : n; }
}

/* Hooks other modules use to add their own simulated system state. */
window.SYS_INIT = window.SYS_INIT || [];

const DECL_CMDS = new Set(['declare', 'typeset', 'local', 'readonly']);
const ERRABLE = new Set(['simple', 'pipeline', 'andor', 'arith', 'dbracket', 'subshell']);

class Shell {
  constructor(fs, term) {
    this.fs = fs;
    this.term = term;
    this.user = 'student';
    this.env = {
      USER: 'student', LOGNAME: 'student', HOME: '/home/student',
      HOSTNAME: 'linuxlab', SHELL: '/bin/bash', TERM: 'xterm-256color',
      PATH: '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin:/usr/games:/usr/local/games',
      PWD: '/home/student', OLDPWD: '/home/student', LANG: 'en_US.UTF-8',
      LC_ALL: undefined,
      XDG_SESSION_TYPE: 'tty', XDG_RUNTIME_DIR: '/run/user/1000',
      LS_COLORS: 'rs=0:di=01;34:ln=01;36', MAIL: '/var/mail/student',
    };
    for (const k of Object.keys(this.env)) if (this.env[k] === undefined) delete this.env[k];
    this.exported = new Set(Object.keys(this.env));
    this.cwd = '/home/student';
    this.aliases = { ll: 'ls -alF', la: 'ls -A', l: 'ls -CF' };
    this.funcs = {};
    this.localStack = [];
    this.positional = ['bash'];
    this.history = [];
    this.lastExit = 0;
    this.lastBgPid = '';
    this.startTime = Date.now();
    this.onCommandExecuted = null;   // hook: labs check progress here
    this.scriptDepth = 0;
    this.funcDepth = 0;
    this.arrays = {};                // name -> { kind: 'a' | 'A', d: Map }
    this.readonlyVars = new Set();
    this.intVars = new Set();
    this.opts = {};                  // set -e / -u / -x / -o pipefail ...
    this.traps = {};                 // EXIT / ERR / INT / ... handlers (script-local)
    this.funcNames = [];             // FUNCNAME stack
    this.noErr = 0;                  // >0 while errexit is suspended (conditions, && / || lists)
    this._optpos = 0;                // getopts: position inside a clustered option like -abc
    this.umask = 0o002; VFS.umask = 0o002;
    this.shellStack = [];            // nested interactive shells (bash / su -)
    this.shellPid = 1400 + Math.floor(Math.random() * 90);

    // ---- users & groups ----
    this.userdb = {
      root: { pw: 'root' },
      student: { pw: 'student' },
    };
    this.userStack = [];             // su pushes; exit pops
    this.fs.groupLookup = (u) => this.groupsOf(u);

    // ---- jobs ----
    this.jobs = [];                  // {id, pid, cmd, status, ctrl, promise}
    this.jobCounter = 0;
    this.nextPid = 2000 + Math.floor(Math.random() * 500);
    this.fgCtrl = null;
    this.fgLine = '';
    this.fgDetach = null;
    this.fgPromise = null;

    // ---- stream plumbing ----
    this.outSinks = [];
    this.errSinks = [];
    this.stdinFrames = [];

    // ---- container session (docker exec) ----
    this.containerCtx = null;

    // ---- simulated system state (used by labs) ----
    this.sys = this.defaultSysState();
    for (const init of window.SYS_INIT) { try { init(this); } catch (e) { console.error('SYS_INIT failed', e); } }
    this.ensureDeviceNodes();
  }

  defaultSysState() {
    const boot = Date.now() - 4523 * 1000;
    const ts = () => `[${((Date.now() - boot) / 1000).toFixed(6).padStart(12)}]`;
    return {
      bootTime: boot,
      runlevelPrev: 'N',
      runlevel: '5',
      systemLocale: 'LANG=en_US.UTF-8',
      usb: { present: false, device: 'sdb', partitions: [], luks: { formatted: false, opened: false } },
      dmesgLog: [
        `${ts()} Linux version 5.15.0-105-generic (buildd@lcy02-amd64-007) (gcc (Ubuntu 11.4.0-1ubuntu1~22.04) 11.4.0) #115-Ubuntu SMP`,
        `${ts()} Command line: BOOT_IMAGE=/boot/vmlinuz-5.15.0-105-generic root=UUID=1c9a8b7e-4f3d-4b2a-9e8f-7c6d5e4f3a2b ro quiet splash`,
        `${ts()} virtio_blk virtio1: [vda] 41943040 512-byte logical blocks (21.5 GB/20.0 GiB)`,
        `${ts()} virtio_blk virtio2: [vdb] 10485760 512-byte logical blocks (5.37 GB/5.00 GiB)`,
        `${ts()} EXT4-fs (vda1): mounted filesystem with ordered data mode. Quota mode: none.`,
      ],
      journal: [],
      packages: new Set(),
      docker: { pulled: new Set(), containers: {} },
    };
  }

  // device nodes are managed by the storage module when it is loaded
  ensureDeviceNodes() {
    if (window.Disks && Disks.syncDevNodes) Disks.syncDevNodes(this);
  }

  /* ---------- users & groups ---------- */

  groupsOf(user) {
    const groups = [];
    let primaryGid = null;
    const passwd = this.fs.lookup('/etc/passwd');
    if (passwd && passwd.content) {
      for (const l of passwd.content.split('\n')) {
        const f = l.split(':');
        if (f[0] === user) primaryGid = f[3];
      }
    }
    const groupF = this.fs.lookup('/etc/group');
    if (groupF && groupF.content) {
      for (const l of groupF.content.split('\n')) {
        const f = l.split(':');
        if (!f[0]) continue;
        const members = (f[3] || '').trim().split(',').filter(Boolean);
        if (members.includes(user) || (primaryGid !== null && f[2] === primaryGid)) {
          if (!groups.includes(f[0])) groups.push(f[0]);
        }
      }
    }
    return groups;
  }

  homeOf(user) {
    const passwd = this.fs.lookup('/etc/passwd');
    if (passwd && passwd.content) {
      for (const l of passwd.content.split('\n')) {
        const f = l.split(':');
        if (f[0] === user && f[5]) return f[5];
      }
    }
    return user === 'root' ? '/root' : '/home/' + user;
  }

  uidOf(user) {
    const passwd = this.fs.lookup('/etc/passwd');
    if (passwd && passwd.content) {
      for (const l of passwd.content.split('\n')) {
        const f = l.split(':');
        if (f[0] === user) return parseInt(f[2], 10);
      }
    }
    return user === 'root' ? 0 : 1000;
  }

  becomeUser(user) {
    this.user = user;
    this.env.USER = user;
    this.env.LOGNAME = user;
    this.env.HOME = this.homeOf(user);
    this.env.XDG_RUNTIME_DIR = '/run/user/' + this.uidOf(user);
    this.env.MAIL = '/var/mail/' + user;
  }

  /* ---------- prompt ---------- */
  promptText() {
    if (this.containerCtx && !this.containerCtx.prompt) {
      return { user: 'root', host: this.containerCtx.id.slice(0, 12), dir: this.cwd, sym: '#' };
    }
    const dir = this.cwd === this.env.HOME ? '~'
      : this.cwd.startsWith(this.env.HOME + '/') ? '~' + this.cwd.slice(this.env.HOME.length)
      : this.cwd;
    const sym = this.user === 'root' ? '#' : '$';
    return { user: this.user, host: this.env.HOSTNAME, dir, sym };
  }

  /* ---------- variables ---------- */

  _errPre() { return this.scriptDepth > 0 && this.scriptName ? `${this.scriptName}: line ${this.curLine || 1}: ` : 'bash: '; }

  _akeys(a) { return a.kind === 'a' ? [...a.d.keys()].sort((x, y) => x - y) : [...a.d.keys()]; }
  _avals(a) { return this._akeys(a).map(k => a.d.get(k)); }
  _subKey(a, sub) {
    if (a && a.kind === 'A') return String(sub);
    let n = this._arith(String(sub));
    if (n < 0) { const ks = a ? this._akeys(a) : []; n = (ks.length ? ks[ks.length - 1] + 1 : 0) + n; }
    return n;
  }
  _elemGet(name, sub) {
    if (name === 'FUNCNAME') return this.funcNames[this.funcNames.length - 1 - (+sub || 0)];
    if (sub === '@' || sub === '*') {
      const a = this.arrays[name];
      if (a) return this._avals(a).join(' ');
      const v = this.getVar(name); return v === undefined ? '' : String(v);
    }
    const a = this.arrays[name];
    if (!a) { const v = this._scalarGet(name); return (v !== undefined && this._arith(String(sub)) === 0) ? v : undefined; }
    return a.d.get(this._subKey(a, sub));
  }
  _elemSet(name, sub, val, append) {
    if (this.readonlyVars.has(name)) { this.emitErr(`${this._errPre()}${name}: readonly variable\n`); return false; }
    let a = this.arrays[name];
    if (!a) {
      a = this.arrays[name] = { kind: 'a', d: new Map() };
      const cur = this._scalarGet(name);
      if (cur !== undefined) { a.d.set(0, cur); delete this.env[name]; }
    }
    const k = this._subKey(a, sub);
    if (this.intVars.has(name)) val = String(this._arith(String(append ? (a.d.get(k) || 0) + '+' + val : val)));
    else if (append) val = String(a.d.get(k) === undefined ? '' : a.d.get(k)) + val;
    a.d.set(k, String(val));
    return true;
  }
  _scalarGet(name) {
    for (let i = this.localStack.length - 1; i >= 0; i--) {
      if (Object.prototype.hasOwnProperty.call(this.localStack[i], name)) return this.localStack[i][name];
    }
    return this.env[name];
  }

  getVar(name) {
    if (name.endsWith(']')) { const m = /^([A-Za-z_]\w*)\[(.*)\]$/s.exec(name); if (m) return this._elemGet(m[1], m[2]); }
    if (/^\d+$/.test(name)) return this.positional[+name];
    switch (name) {
      case '?': return String(this.lastExit);
      case '$': return String(this.shellPid);
      case '!': return String(this.lastBgPid || '');
      case '#': return String(this.positional.length - 1);
      case '@': case '*': return this.positional.slice(1).join(' ');
      case '-': return 'hB' + ['e', 'u', 'x', 'f', 'v', 'C', 'a'].filter(k => this.opts[k]).join('') + 'c'.slice(0, 0);
      case 'RANDOM': return String(Math.floor(Math.random() * 32768));
      case 'SECONDS': return String(Math.floor((Date.now() - this.startTime) / 1000));
      case 'UID': case 'EUID': return String(this.uidOf(this.user));
      case 'PPID': return '1';
      case 'BASH_VERSION': return '5.1.16(1)-release';
      case 'OSTYPE': return 'linux-gnu';
      case 'HOSTTYPE': return 'x86_64';
      case 'LINENO': return String(this.curLine || 0);
      case 'IFS': if (this.env.IFS === undefined) return ' \t\n'; break;
      case 'PWD': return this.cwd;
      case 'FUNCNAME': return this.funcNames.length ? this.funcNames[this.funcNames.length - 1] : undefined;
      case 'BASH_SOURCE': return this.scriptName;
      case '0': return this.positional[0];
    }
    for (let i = this.localStack.length - 1; i >= 0; i--) {
      if (Object.prototype.hasOwnProperty.call(this.localStack[i], name)) return this.localStack[i][name];
    }
    if (this.arrays[name]) return this.arrays[name].d.get(this.arrays[name].kind === 'a' ? 0 : '0');
    return this.env[name];
  }

  setVar(name, val, append) {
    if (name.endsWith(']')) { const m = /^([A-Za-z_]\w*)\[(.*)\]$/s.exec(name); if (m) return this._elemSet(m[1], m[2], val, append); }
    if (this.readonlyVars.has(name)) { this.emitErr(`${this._errPre()}${name}: readonly variable\n`); return false; }
    if (this.intVars.has(name)) val = String(this._arith(append ? `${this.getVar(name) || 0}+(${val})` : String(val)));
    else if (append) val = String(this.getVar(name) === undefined ? '' : this.getVar(name)) + val;
    if (this.arrays[name] && !this.localHas(name)) { this.arrays[name].d.set(this.arrays[name].kind === 'a' ? 0 : '0', String(val)); return true; }
    for (let i = this.localStack.length - 1; i >= 0; i--) {
      if (Object.prototype.hasOwnProperty.call(this.localStack[i], name)) { this.localStack[i][name] = val; return true; }
    }
    this.env[name] = val;
    if (name === 'PWD') this.cwd = val;
    return true;
  }

  localHas(name) {
    return this.localStack.some(sc => Object.prototype.hasOwnProperty.call(sc, name));
  }

  unsetVar(name) {
    if (name.endsWith(']')) {
      const m = /^([A-Za-z_]\w*)\[(.*)\]$/s.exec(name);
      if (m) { const a = this.arrays[m[1]]; if (a) a.d.delete(this._subKey(a, m[2])); return true; }
    }
    if (this.readonlyVars.has(name)) { this.emitErr(`${this._errPre()}unset: ${name}: cannot unset: readonly variable\n`); return false; }
    delete this.arrays[name]; this.intVars.delete(name);
    for (let i = this.localStack.length - 1; i >= 0; i--) {
      if (Object.prototype.hasOwnProperty.call(this.localStack[i], name)) { delete this.localStack[i][name]; return true; }
    }
    delete this.env[name];
    this.exported.delete(name);
    return true;
  }

  /* ---------- output plumbing ---------- */

  static stripColor(s) { return s.replace(/\x01\w+\x02/g, '').replace(/\x03/g, ''); }

  emit(s) {
    if (!s) return;
    if (this.outSinks.length) this.outSinks[this.outSinks.length - 1](s);
    else this.term.write(s);
  }

  emitErr(s) {
    if (!s) return;
    if (this.errSinks.length) this.errSinks[this.errSinks.length - 1](s);
    else this.term.write(s);
  }

  stdinText() {
    const fr = this.stdinFrames[this.stdinFrames.length - 1];
    return fr ? fr.text.slice(fr.pos) : '';
  }

  /* ---------- signals / job control ---------- */

  newCtrl() {
    return {
      killed: false, paused: false, _resumers: [],
      waitResume() {
        if (!this.paused) return Promise.resolve();
        return new Promise(r => this._resumers.push(r));
      },
      resume() {
        this.paused = false;
        this._resumers.splice(0).forEach(r => r());
      },
      kill() {
        this.killed = true;
        this.resume(); // wake anything paused so it can exit
      },
    };
  }

  addJob(cmd, ctrl, status = 'Running') {
    const live = this.jobs.filter(j => j.status === 'Running' || j.status === 'Stopped');
    this.jobCounter = live.length ? Math.max(...live.map(j => j.id)) + 1 : 1;     // bash reuses job numbers
    const job = { id: this.jobCounter, pid: this.nextPid++, cmd, ctrl, status };
    this.jobs.push(job);
    return job;
  }

  finishJob(job, code) {
    if (job.status === 'Done' || job.status === 'Killed') return;
    const killed = job.ctrl.killed;
    job.status = killed ? 'Killed' : 'Done';
    job.exitCode = code;
    const label = killed ? 'Terminated' : (code === 0 ? 'Done' : `Exit ${code}`);
    this.term.write(`\n[${job.id}]${this.jobMarker(job)}  ${label.padEnd(22)} ${job.cmd}\n`);
    if (this.term.renderInput) this.term.renderInput();
    setTimeout(() => { this.jobs = this.jobs.filter(j => j !== job); }, 100);
  }

  jobMarker(job) {
    const live = this.jobs.filter(j => j.status === 'Running' || j.status === 'Stopped');
    if (live.length && live[live.length - 1] === job) return '+';
    if (live.length > 1 && live[live.length - 2] === job) return '-';
    return live.includes(job) ? ' ' : '+';
  }

  findJob(spec) {
    if (!spec) {
      const stopped = this.jobs.filter(j => j.status === 'Stopped');
      if (stopped.length) return stopped[stopped.length - 1];
      const live = this.jobs.filter(j => j.status === 'Running');
      return live[live.length - 1] || null;
    }
    const s = String(spec).replace(/^%/, '');
    return this.jobs.find(j => String(j.id) === s || String(j.pid) === s) || null;
  }

  // Ctrl+Z from the terminal while a foreground command runs
  suspendForeground() {
    if (!this.fgCtrl || !this.fgDetach) return false;
    const ctrl = this.fgCtrl;
    ctrl.paused = true;
    const job = this.addJob(this.fgLine, ctrl, 'Stopped');
    if (this.fgPromise) {
      const fp = this.fgPromise;
      job.promise = fp.then(code => this.finishJob(job, code));
    }
    this.term.write(`^Z\n[${job.id}]+  Stopped                 ${job.cmd}\n`);
    const detach = this.fgDetach;
    this.fgDetach = null; this.fgCtrl = null; this.fgPromise = null;
    detach({ detached: true, job });
    return true;
  }

  // Ctrl+C from the terminal while a foreground command runs
  interruptForeground() {
    if (!this.fgCtrl) return false;
    this.term.write('^C\n');
    this.fgCtrl.kill();
    return true;
  }

  /* ================= expansion ================= */

  // Brace expansion on a RAW word: a{b,c}d -> abd acd ; {1..3} -> 1 2 3
  braceExpand(raw) {
    const P = ShellParse;
    let i = 0;
    while (i < raw.length) {
      const c = raw[i];
      if (c === '\\') { i += 2; continue; }
      if (c === "'") { i = P.skipSingle(raw, i + 1); continue; }
      if (c === '"') { i = P.skipDouble(raw, i + 1); continue; }
      if (c === '$' && raw[i + 1] === '{') { i = P.skipBrace(raw, i + 1); continue; }
      if (c === '$' && raw[i + 1] === '(') { i = P.skipParen(raw, i + 1); continue; }
      if (c === '{') {
        // find matching }, collecting top-level commas
        let depth = 0, j = i, commas = [], end = -1;
        while (j < raw.length) {
          const d = raw[j];
          if (d === '\\') { j += 2; continue; }
          if (d === "'") { j = P.skipSingle(raw, j + 1); continue; }
          if (d === '"') { j = P.skipDouble(raw, j + 1); continue; }
          if (d === '{') depth++;
          else if (d === '}') { depth--; if (depth === 0) { end = j; break; } }
          else if (d === ',' && depth === 1) commas.push(j);
          j++;
        }
        if (end === -1) { i++; continue; }
        const pre = raw.slice(0, i), post = raw.slice(end + 1);
        const inner = raw.slice(i + 1, end);
        if (commas.length) {
          const alts = [];
          let last = i + 1;
          for (const cpos of commas) { alts.push(raw.slice(last, cpos)); last = cpos + 1; }
          alts.push(raw.slice(last, end));
          const out = [];
          for (const a of alts) out.push(...this.braceExpand(pre + a + post));
          return out;
        }
        const sm = /^(-?\d+)\.\.(-?\d+)(?:\.\.(-?\d+))?$/.exec(inner);
        if (sm) {
          let a = parseInt(sm[1], 10), b = parseInt(sm[2], 10);
          const step = Math.abs(parseInt(sm[3] || '1', 10)) || 1;
          const pad = (/^-?0\d/.test(sm[1]) || /^-?0\d/.test(sm[2])) ? Math.max(sm[1].length, sm[2].length) : 0;
          const seq = [];
          if (a <= b) for (let v = a; v <= b; v += step) seq.push(v); else for (let v = a; v >= b; v -= step) seq.push(v);
          const out = [];
          for (const v of seq) out.push(...this.braceExpand(pre + (pad ? String(v).padStart(pad, '0') : String(v)) + post));
          return out;
        }
        const cm = /^([a-zA-Z])\.\.([a-zA-Z])$/.exec(inner);
        if (cm) {
          let a = cm[1].charCodeAt(0), b = cm[2].charCodeAt(0);
          const seq = [];
          if (a <= b) for (let v = a; v <= b; v++) seq.push(String.fromCharCode(v)); else for (let v = a; v >= b; v--) seq.push(String.fromCharCode(v));
          const out = [];
          for (const v of seq) out.push(...this.braceExpand(pre + v + post));
          return out;
        }
        i++;
        continue;
      }
      i++;
    }
    return [raw];
  }

  // Expand a RAW word into one or more fields (brace, tilde, $, command sub, split, glob)
  async expandWord(raw, st) {
    const out = [];
    for (const b of this.braceExpand(raw)) {
      const chars = await this._expandChars(b, 'word', st);
      out.push(...this._splitAndGlob(chars));
    }
    return out;
  }

  // Expand to exactly one string (assignments, redirect targets, case word, heredoc body)
  async expandString(raw, st, mode = 'assign') {
    const chars = await this._expandChars(raw, mode, st);
    return chars.filter(ch => !ch.sep).map(ch => ch.c).join('');
  }

  async _expandChars(raw, mode, st) {
    const out = [];
    const push = (s, q, x) => { for (const ch of s) out.push({ c: ch, q, x }); };
    const n = raw.length;
    let i = 0;
    while (i < n) {
      const c = raw[i];
      if (c === '\\') {
        const nx = raw[i + 1];
        if (mode === 'dq') {
          if (nx !== undefined && '$`"\\'.includes(nx)) { push(nx, true, false); i += 2; }
          else if (nx === '\n') i += 2;
          else { push('\\', true, false); i++; }
        } else if (nx === undefined) { push('\\', true, false); i++; }
        else if (nx === '\n') i += 2;
        else { push(nx, true, false); i += 2; }
        continue;
      }
      if (mode !== 'dq') {
        if (c === "'") {
          const e = raw.indexOf("'", i + 1);
          push(raw.slice(i + 1, e === -1 ? n : e), true, false);
          out.push({ c: '', q: true, x: false });
          i = (e === -1 ? n : e + 1); continue;
        }
        if (c === '"') {
          const e = ShellParse.skipDouble(raw, i + 1);
          const sub = await this._expandChars(raw.slice(i + 1, e - 1), 'dq', st);
          out.push(...sub);
          out.push({ c: '', q: true, x: false });
          i = e; continue;
        }
        if (c === '~' && (i === 0 || ((mode === 'assign' || /^[A-Za-z_]\w*\+?=/.test(raw)) && /[:=]/.test(raw[i - 1])))) {
          const m = /^~([A-Za-z0-9_.-]*)/.exec(raw.slice(i));
          const end = i + m[0].length;
          if (end >= n || raw[end] === '/' || ((mode === 'assign' || /^[A-Za-z_]\w*\+?=/.test(raw)) && raw[end] === ':')) {
            let home = null;
            if (!m[1]) home = this.env.HOME;
            else if (this.fs.lookup('/etc/passwd') && this.fs.lookup('/etc/passwd').content.split('\n').some(l => l.split(':')[0] === m[1])) home = this.homeOf(m[1]);
            if (home !== null) { push(home, true, false); i = end; continue; }
          }
        }
      }
      if (c === '$') {
        const r = await this._dollar(raw, i, mode, st);
        if (r) { out.push(...r.chars); i = r.next; continue; }
      }
      if (c === '`') {
        const e = ShellParse.skipBacktick(raw, i + 1);
        const text = await this.capture(raw.slice(i + 1, e - 1).replace(/\\([`$\\])/g, '$1'), st && st.ctrl);
        push(text, mode === 'dq', mode !== 'dq');
        i = e; continue;
      }
      push(c, mode === 'dq', false);
      i++;
    }
    return out;
  }

  async _dollar(raw, i, mode, st) {
    const n = raw.length;
    const nx = raw[i + 1];
    const dq = mode === 'dq';
    const mk = (s, quoted) => [...s].map(ch => ({ c: ch, q: quoted, x: !quoted }));
    if (nx === '(') {
      if (raw[i + 2] === '(') {                       // $(( arithmetic ))
        const e = ShellParse.skipParen(raw, i + 1);
        const expr = raw.slice(i + 3, e - 2);
        const v = this._arith(await this.expandString(expr, st, 'dq'));
        return { chars: mk(String(v), dq), next: e };
      }
      const e = ShellParse.skipParen(raw, i + 1);
      const text = await this.capture(raw.slice(i + 2, e - 1), st && st.ctrl);
      return { chars: mk(text, dq), next: e };
    }
    if (nx === '[') {
      const e = raw.indexOf(']', i);
      const v = this._arith(await this.expandString(raw.slice(i + 2, e), st, 'dq'));
      return { chars: mk(String(v), dq), next: e + 1 };
    }
    if (nx === "'" && !dq) {
      const e = ShellParse.skipSingle(raw, i + 2);
      return { chars: mk(this._ansiC(raw.slice(i + 2, e - 1)), true), next: e };
    }
    if (nx === '{') {
      const e = ShellParse.skipBrace(raw, i + 1);
      const body = raw.slice(i + 2, e - 1);
      const ar = await this._arrayParam(body, st, dq);
      if (ar) return { chars: ar, next: e };
      const val = await this._paramExpand(body, st);
      return { chars: mk(val, dq), next: e };
    }
    if (nx === '@' && dq) {
      const args = this.positional.slice(1);
      const chars = [];
      args.forEach((a, k) => { if (k) chars.push({ sep: true }); chars.push(...mk(a, true)); });
      return { chars, next: i + 2 };
    }
    if (nx === '*' && dq) {
      const ifs = this.getVar('IFS'); const sep = ifs === undefined ? ' ' : String(ifs).charAt(0);
      return { chars: mk(this.positional.slice(1).join(sep), true), next: i + 2 };
    }
    let m = /^[A-Za-z_]\w*/.exec(raw.slice(i + 1));
    if (m) { const v = this.getVar(m[0]); this._unbound(m[0], v); return { chars: mk(v === undefined ? '' : String(v), dq), next: i + 1 + m[0].length }; }
    if (nx !== undefined && /[0-9?$!#@*-]/.test(nx)) {
      const v = this.getVar(nx);
      if (/\d/.test(nx)) this._unbound(nx, v);
      return { chars: mk(v === undefined ? '' : String(v), dq), next: i + 2 };
    }
    return null;
  }

  // set -u: using an unset variable is an error that stops the script
  _unbound(name, v) {
    if (v !== undefined || !this.opts.u) return;
    this.emitErr(`${this._errPre()}${/^\d+$/.test(name) ? '$' + name : name}: unbound variable\n`);
    throw new ShellCF('exit', 1);
  }

  // ${arr[i]}  ${arr[@]}  ${#arr[@]}  ${!arr[@]}  ${arr[@]:1:2}  ${@:2}  — returns char records or null
  async _arrayParam(body, st, dq) {
    const mk = (s, quoted) => [...s].map(ch => ({ c: ch, q: quoted, x: !quoted }));
    const asWords = (vals, sub) => {
      if (sub === '*' && dq) { const ifs = this.getVar('IFS'); return mk(vals.join(ifs === undefined ? ' ' : String(ifs).charAt(0)), true); }
      if (dq) { const chars = []; vals.forEach((a, k) => { if (k) chars.push({ sep: true }); chars.push(...mk(a, true)); }); return chars; }
      return mk(vals.join(' '), false);
    };
    let m = /^([@*]):(.*)$/s.exec(body);
    if (m) {
      const sl = /^\s*(-?\w+)\s*(?::\s*(-?\w+))?\s*$/.exec(await this.expandString(m[2], st, 'dq'));
      if (!sl) return null;
      const off = this._arith(sl[1]); const all = this.positional;
      const start = off < 0 ? Math.max(0, all.length + off) : off;
      const vals = sl[2] === undefined ? all.slice(start) : all.slice(start, start + this._arith(sl[2]));
      return asWords(vals, m[1]);
    }
    m = /^([#!])?([A-Za-z_]\w*)\[(.+?)\](.*)$/s.exec(body);
    if (!m) return null;
    const [, pre, name, subRaw, rest] = m;
    const sub = subRaw === '@' || subRaw === '*' ? subRaw : await this.expandString(subRaw, st, 'assign');
    const arr = this.arrays[name];
    if (sub === '@' || sub === '*') {
      let vals;
      if (name === 'FUNCNAME') vals = [...this.funcNames].reverse();
      else if (arr) vals = pre === '!' ? this._akeys(arr).map(String) : this._avals(arr);
      else { const v = this.getVar(name); vals = v === undefined ? [] : [String(v)]; if (pre === '!') vals = ['0']; }
      if (pre === '#') return mk(String(vals.length), dq);
      if (pre !== '!' && rest) {
        const ex = await this.expandString(rest, st, 'dq');
        const sl = /^:\s*(-?\w+)\s*(?::\s*(-?\w+))?\s*$/.exec(ex);
        if (sl) {
          const off = this._arith(sl[1]); const start = off < 0 ? Math.max(0, vals.length + off) : off;
          vals = sl[2] === undefined ? vals.slice(start) : vals.slice(start, start + this._arith(sl[2]));
        } else {
          const out = [];
          for (const v of vals) { this.env.__ae = String(v); try { out.push(await this._paramExpand('__ae' + rest, st)); } finally { delete this.env.__ae; } }
          vals = out;
        }
      }
      return asWords(vals, sub);
    }
    let val = this._elemGet(name, sub);
    if (pre === '#') return mk(String(val === undefined ? 0 : String(val).length), dq);
    if (pre === '!') return null;
    if (rest) {
      if (val === undefined) delete this.env.__ae; else this.env.__ae = String(val);
      try { val = await this._paramExpand('__ae' + rest, st); } finally { delete this.env.__ae; }
    } else this._unbound(`${name}[${sub}]`, val);
    return mk(val === undefined ? '' : String(val), dq);
  }

  _ansiC(s) {
    return s.replace(/\\(n|t|r|\\|'|"|e|a|b|f|v|x[0-9a-fA-F]{1,2}|[0-7]{1,3})/g, (m, g) => {
      switch (g[0]) {
        case 'n': return '\n'; case 't': return '\t'; case 'r': return '\r'; case '\\': return '\\';
        case "'": return "'"; case '"': return '"'; case 'e': return '\x1b'; case 'a': return '\x07';
        case 'b': return '\b'; case 'f': return '\f'; case 'v': return '\v';
        case 'x': return String.fromCharCode(parseInt(g.slice(1), 16));
        default: return String.fromCharCode(parseInt(g, 8));
      }
    });
  }

  _arith(expr) {
    try {
      return ShellParse.evalArith(expr, (n) => this.getVar(n), (n, v) => this.setVar(n, v));
    } catch (e) {
      this.emitErr(`bash: ${expr.trim()}: ${e.message}\n`);
      return 0;
    }
  }

  async _paramExpand(body, st) {
    // ${#name}
    let m;
    if ((m = /^#([A-Za-z_]\w*|\d+|[@*])$/.exec(body))) {
      if (m[1] === '@' || m[1] === '*') return String(this.positional.length - 1);
      const v = this.getVar(m[1]); return String(v === undefined ? 0 : String(v).length);
    }
    if ((m = /^!([A-Za-z_]\w*)$/.exec(body))) { const ref = this.getVar(m[1]); if (ref === undefined) return ''; const rv = this.getVar(String(ref)); return rv === undefined ? '' : String(rv); }
    m = /^([A-Za-z_]\w*|\d+|[@*?$!#-])(.*)$/s.exec(body);
    if (!m) { this.emitErr(`${this._errPre()}\${${body}}: bad substitution\n`); return ''; }
    const name = m[1], rest = m[2];
    let v = this.getVar(name);
    const isSet = v !== undefined;
    v = isSet ? String(v) : '';
    if (!rest) { if (name !== '__ae') this._unbound(name, isSet ? v : undefined); return v; }
    const word = async (w) => this.expandString(w, st, 'dq');
    let om;
    if ((om = /^(:?)([-=+?])(.*)$/s.exec(rest))) {
      const colon = om[1] === ':', op = om[2], w = om[3];
      const empty = colon ? (!isSet || v === '') : !isSet;
      if (op === '-') return empty ? await word(w) : v;
      if (op === '+') return empty ? '' : await word(w);
      if (op === '=') { if (empty) { const nv = await word(w); this.setVar(name, nv); return nv; } return v; }
      if (op === '?') {
        if (empty) {
          this.emitErr(`bash: ${name}: ${w ? await word(w) : 'parameter null or not set'}\n`);
          throw new ShellCF('exit', 1);
        }
        return v;
      }
    }
    if ((om = /^(##?|%%?)(.*)$/s.exec(rest))) {
      const pat = await word(om[2]);
      const re = new RegExp('^(?:' + ShellParse.globToRegexSrc(pat) + ')$', 's');
      const longest = om[1].length === 2;
      if (om[1][0] === '#') {
        const lens = [];
        for (let k = 0; k <= v.length; k++) if (re.test(v.slice(0, k))) lens.push(k);
        if (!lens.length) return v;
        return v.slice(longest ? Math.max(...lens) : Math.min(...lens));
      }
      const starts = [];
      for (let k = 0; k <= v.length; k++) if (re.test(v.slice(k))) starts.push(k);
      if (!starts.length) return v;
      return v.slice(0, longest ? Math.min(...starts) : Math.max(...starts));
    }
    if ((om = /^\/(\/|#|%)?([^/]*)(?:\/(.*))?$/s.exec(rest))) {
      const pat = await word(om[2]);
      const rep = om[3] === undefined ? '' : await word(om[3]);
      if (!pat) return v;
      let src = ShellParse.globToRegexSrc(pat);
      if (om[1] === '#') src = '^' + src; else if (om[1] === '%') src = src + '$';
      try { return v.replace(new RegExp(src, om[1] === '/' ? 'gs' : 's'), () => rep); } catch (e) { return v; }
    }
    if ((om = /^:(-?\s*[^:]*)(?::(.*))?$/s.exec(rest))) {
      const off = this._arith(await word(om[1]));
      const o = off < 0 ? Math.max(0, v.length + off) : off;
      if (om[2] === undefined) return v.slice(o);
      const len = this._arith(await word(om[2]));
      return len < 0 ? v.slice(o, v.length + len) : v.slice(o, o + len);
    }
    if (rest === '^^') return v.toUpperCase();
    if (rest === ',,') return v.toLowerCase();
    if (rest === '^') return v.charAt(0).toUpperCase() + v.slice(1);
    if (rest === ',') return v.charAt(0).toLowerCase() + v.slice(1);
    this.emitErr(`bash: \${${body}}: bad substitution\n`);
    return '';
  }

  // IFS splitting + pathname expansion over {c,q,x} char records
  _splitAndGlob(chars) {
    const ifs = this.getVar('IFS') === undefined ? ' \t\n' : String(this.getVar('IFS'));
    const fields = [];
    let cur = null;
    const flush = () => { if (cur) { fields.push(cur); cur = null; } };
    for (const ch of chars) {
      if (ch.sep) { flush(); cur = []; continue; }
      if (!ch.q && ch.x && ifs.includes(ch.c)) { flush(); continue; }
      if (!cur) cur = [];
      cur.push(ch);
    }
    flush();
    const result = [];
    for (const f of fields) {
      const text = f.map(ch => ch.c).join('');
      const globby = f.some(ch => !ch.q && '*?['.includes(ch.c));
      if (!globby) {
        if (text === '' && !f.some(ch => ch.q)) continue;
        result.push(text); continue;
      }
      const pat = f.map(ch => (ch.q && /[*?[\\]/.test(ch.c)) ? '\\' + ch.c : ch.c).join('');
      const matches = this.globFS(pat);
      if (matches.length) result.push(...matches); else result.push(text);
    }
    return result;
  }

  globFS(pattern) {
    const P = ShellParse;
    const trailingSlash = pattern.length > 1 && pattern.endsWith('/');
    const pat = trailingSlash ? pattern.slice(0, -1) : pattern;
    const abs = pat.startsWith('/');
    const parts = pat.split('/').filter((p, idx) => !(p === '' && idx > 0));
    let bases = [abs ? '/' : ''];
    const unesc = (s) => s.replace(/\\(.)/g, '$1');
    const join = (b, nme) => b === '' ? nme : b === '/' ? '/' + nme : b + '/' + nme;
    for (let k = 0; k < parts.length; k++) {
      const part = parts[k];
      if (part === '') continue;
      const next = [];
      for (const base of bases) {
        const dirPath = this.fs.norm(base || '.', this.cwd, this.env.HOME);
        if (!P.hasGlob(part.replace(/\\./g, ''))) {
          const cand = join(base, unesc(part));
          const nd = this.fs.lookup(this.fs.norm(cand, this.cwd, this.env.HOME));
          if (nd) next.push(cand);
        } else {
          const dir = this.fs.lookup(dirPath);
          if (!dir || dir.type !== 'dir' || !this.fs.can(dir, 'r', this.user)) continue;
          for (const nme of Object.keys(dir.children).sort()) {
            if (nme.startsWith('.') && !part.startsWith('.')) continue;
            if (P.globMatch(part, nme)) next.push(join(base, nme));
          }
        }
      }
      bases = next;
    }
    bases = bases.filter(b => {
      const nd = this.fs.lookup(this.fs.norm(b, this.cwd, this.env.HOME));
      return nd && (!trailingSlash || nd.type === 'dir');
    });
    return bases.map(b => trailingSlash ? b + '/' : b);
  }

  /* ================= test expressions ([ ], test, [[ ]]) ================= */

  evalTest(args) {
    const fsx = this.fs;
    const node = (p) => fsx.lookup(fsx.norm(p, this.cwd, this.env.HOME));
    const unary = (op, a) => {
      switch (op) {
        case '-z': return a === '';
        case '-n': return a !== '';
        case '-e': return !!node(a);
        case '-f': { const nd = node(a); return !!nd && nd.type === 'file'; }
        case '-d': { const nd = node(a); return !!nd && nd.type === 'dir'; }
        case '-L': case '-h': { const nd = fsx.lookup(fsx.norm(a, this.cwd, this.env.HOME), false); return !!nd && nd.type === 'link'; }
        case '-s': { const nd = node(a); return !!nd && fsx.sizeOf(nd) > 0 && nd.type !== 'dir' || (!!nd && nd.type === 'dir'); }
        case '-r': { const nd = node(a); return !!nd && fsx.can(nd, 'r', this.user); }
        case '-w': { const nd = node(a); return !!nd && fsx.can(nd, 'w', this.user); }
        case '-x': { const nd = node(a); return !!nd && fsx.can(nd, 'x', this.user); }
        case '-O': { const nd = node(a); return !!nd && nd.owner === this.user; }
        case '-t': return false;
        case '-v': return this.getVar(a) !== undefined;
      }
      return null;
    };
    let pos = 0;
    const num = (s) => { const v = parseInt(s, 10); if (isNaN(v)) throw new Error(`${s}: integer expression expected`); return v; };
    const primary = () => {
      const t = args[pos];
      if (t === undefined) return false;
      if (t === '(') { pos++; const v = orExpr(); if (args[pos] === ')') pos++; return v; }
      if (t === '!') { pos++; return !primary(); }
      // binary: a OP b
      const op2 = args[pos + 1];
      if (op2 !== undefined && ['=', '==', '!=', '-eq', '-ne', '-lt', '-le', '-gt', '-ge', '<', '>', '-nt', '-ot'].includes(op2) && args[pos + 2] !== undefined) {
        const a = t, b = args[pos + 2]; pos += 3;
        switch (op2) {
          case '=': case '==': return a === b;
          case '!=': return a !== b;
          case '-eq': return num(a) === num(b); case '-ne': return num(a) !== num(b);
          case '-lt': return num(a) < num(b); case '-le': return num(a) <= num(b);
          case '-gt': return num(a) > num(b); case '-ge': return num(a) >= num(b);
          case '<': return a < b; case '>': return a > b;
          case '-nt': { const x = node(a), y = node(b); return !!x && (!y || x.mtime > y.mtime); }
          case '-ot': { const x = node(a), y = node(b); return !!y && (!x || x.mtime < y.mtime); }
        }
      }
      if (/^-[a-zA-Z]$/.test(t) && args[pos + 1] !== undefined) {
        const r = unary(t, args[pos + 1]);
        if (r !== null) { pos += 2; return r; }
      }
      pos++;
      return t !== '';
    };
    const andExpr = () => { let v = primary(); while (args[pos] === '-a') { pos++; const r = primary(); v = v && r; } return v; };
    const orExpr = () => { let v = andExpr(); while (args[pos] === '-o') { pos++; const r = andExpr(); v = v || r; } return v; };
    try {
      const r = orExpr();
      return r ? 0 : 1;
    } catch (e) {
      this.emitErr(`bash: [: ${e.message}\n`);
      return 2;
    }
  }

  async _dbracket(expr, st) {
    // tokenise: respect quotes, parentheses, &&, ||, !
    const toks = [];
    let i = 0;
    while (i < expr.length) {
      const c = expr[i];
      if (/\s/.test(c)) { i++; continue; }
      if (expr.startsWith('&&', i)) { toks.push({ op: '&&' }); i += 2; continue; }
      if (expr.startsWith('||', i)) { toks.push({ op: '||' }); i += 2; continue; }
      if (c === '(' || c === ')') { toks.push({ op: c }); i++; continue; }
      let j = i;
      while (j < expr.length && !/\s/.test(expr[j])) {
        if (expr[j] === "'") j = ShellParse.skipSingle(expr, j + 1);
        else if (expr[j] === '"') j = ShellParse.skipDouble(expr, j + 1);
        else if (expr[j] === '$' && expr[j + 1] === '(') j = ShellParse.skipParen(expr, j + 1);
        else if (expr[j] === '$' && expr[j + 1] === '{') j = ShellParse.skipBrace(expr, j + 1);
        else j++;
      }
      toks.push({ raw: expr.slice(i, j) });
      i = j;
    }
    let pos = 0;
    const val = async (raw) => this.expandString(raw, st, 'assign');
    const isPatternRaw = (raw) => !/^["']/.test(raw);
    const evalPrimary = async () => {
      const t = toks[pos];
      if (!t) return false;
      if (t.op === '(') { pos++; const v = await evalOr(); if (toks[pos] && toks[pos].op === ')') pos++; return v; }
      if (t.raw === '!') { pos++; return !(await evalPrimary()); }
      const a = toks[pos + 1], b = toks[pos + 2];
      if (a && a.raw && b && b.raw !== undefined && ['==', '=', '!=', '=~', '<', '>', '-eq', '-ne', '-lt', '-le', '-gt', '-ge', '-nt', '-ot'].includes(a.raw)) {
        pos += 3;
        const l = await val(t.raw), r = await val(b.raw);
        switch (a.raw) {
          case '==': case '=': return isPatternRaw(b.raw) ? ShellParse.globMatch(r, l) : l === r;
          case '!=': return isPatternRaw(b.raw) ? !ShellParse.globMatch(r, l) : l !== r;
          case '=~': {
            try {
              const re = new RegExp(r.replace(/\[:alpha:\]/g, 'A-Za-z').replace(/\[:digit:\]/g, '0-9').replace(/\[:alnum:\]/g, 'A-Za-z0-9').replace(/\[:upper:\]/g, 'A-Z').replace(/\[:lower:\]/g, 'a-z').replace(/\[:space:\]/g, '\\s').replace(/\[:punct:\]/g, '!-\\/:-@\\[-`{-~').replace(/\[:blank:\]/g, ' \\t'));
              const mm = re.exec(l);
              this.arrays.BASH_REMATCH = { kind: 'a', d: new Map(mm ? [...mm].map((g, k) => [k, g === undefined ? '' : g]) : []) };
              return !!mm;
            } catch (e) { return false; }
          }
          case '<': return l < r; case '>': return l > r;
          default: return this.evalTest([l, a.raw, r]) === 0;
        }
      }
      if (/^-[a-zA-Z]$/.test(t.raw) && toks[pos + 1] && toks[pos + 1].raw !== undefined) {
        const arg = await val(toks[pos + 1].raw);
        pos += 2;
        return this.evalTest([t.raw, arg]) === 0;
      }
      pos++;
      return (await val(t.raw)) !== '';
    };
    const evalAnd = async () => { let v = await evalPrimary(); while (toks[pos] && toks[pos].op === '&&') { pos++; const r = await evalPrimary(); v = v && r; } return v; };
    const evalOr = async () => { let v = await evalAnd(); while (toks[pos] && toks[pos].op === '||') { pos++; const r = await evalAnd(); v = v || r; } return v; };
    return (await evalOr()) ? 0 : 1;
  }

  /* ================= execution ================= */

  async _checkCtrl(st) {
    const ctrl = st && st.ctrl;
    if (!ctrl) return;
    if (ctrl.paused) await ctrl.waitResume();
    if (ctrl.killed && this.traps.INT !== undefined && !this._inTrap) {
      ctrl.killed = false; this.sigLine = 'INT';
      await this._runTrap('INT', st);
      return;
    }
    if (ctrl.killed) throw new ShellCF('kill', 130);
  }

  // Run source text; returns exit status. `st` = { ctrl, pid }.
  async _execSource(src, st, opts = {}) {
    let ast;
    try {
      ast = ShellParse.parse(src, { eofOk: true });
    } catch (e) {
      if (e instanceof ShellIncomplete || e instanceof ShellSyntaxError) {
        this._reportSyntax(e, src);
        return 2;
      }
      throw e;
    }
    return this._execNode(ast, st);
  }

  _reportSyntax(e, src) {
    const inScript = this.scriptDepth > 0 && this.scriptName;
    const lines = String(src).split('\n');
    if (e instanceof ShellIncomplete) {
      const n = lines.length + (String(src).endsWith('\n') ? 0 : 0);
      this.emitErr(inScript ? `${this.scriptName}: line ${n}: syntax error: unexpected end of file\n` : 'bash: syntax error: unexpected end of file\n');
      return;
    }
    const line = e.line || 1;
    if (inScript) {
      this.emitErr(`${this.scriptName}: line ${line}: ${e.message}\n`);
      if (e.token !== undefined && lines[line - 1] !== undefined) this.emitErr(`${this.scriptName}: line ${line}: \`${lines[line - 1].trim()}'\n`);
    } else this.emitErr(`bash: ${e.message}\n`);
  }

  _parseOrReport(src) {
    try { ShellParse.parse(src, { eofOk: false }); return true; }
    catch (e) { if (e instanceof ShellIncomplete || e instanceof ShellSyntaxError) { this._reportSyntax(e, src); throw new ShellCF('exit', 2); } throw e; }
  }

  async _execNode(node, st) {
    switch (node.type) {
      case 'list': return this._execList(node, st);
      case 'andor': return this._execAndOr(node, st);
      case 'pipeline': return this._execPipeline(node, st);
      case 'simple': return this._execSimple(node, st);
      case 'if': return this._withRedirs(node.redirs, st, () => this._execIf(node, st));
      case 'while': return this._withRedirs(node.redirs, st, () => this._execWhile(node, st));
      case 'for': return this._withRedirs(node.redirs, st, () => this._execFor(node, st));
      case 'cfor': return this._withRedirs(node.redirs, st, () => this._execCFor(node, st));
      case 'case': return this._withRedirs(node.redirs, st, () => this._execCase(node, st));
      case 'select': return this._withRedirs(node.redirs, st, () => this._execSelect(node, st));
      case 'group': return this._withRedirs(node.redirs, st, () => this._execNode(node.body, st));
      case 'subshell': return this._withRedirs(node.redirs, st, () => this._execSubshell(node, st));
      case 'funcdef': this.funcs[node.name] = node.body; this.lastExit = 0; return 0;
      case 'arith': { const v = this._arith(await this.expandString(node.expr, st, 'dq')); this.lastExit = v ? 0 : 1; return this.lastExit; }
      case 'dbracket': { this.lastExit = await this._dbracket(node.expr, st); return this.lastExit; }
    }
    return 0;
  }

  async _execList(list, st) {
    let code = 0;
    for (const item of list.items) {
      await this._checkCtrl(st);
      if (item.bg) {
        // `a & b` inside a list: run in the background as a job
        const ctrl = this.newCtrl();
        const cmdText = this._nodeText(item.node);
        const job = this.addJob(cmdText, ctrl);
        this.lastBgPid = job.pid;
        this.term.write(`[${job.id}] ${job.pid}\n`);
        job.promise = this._execNode(item.node, { ctrl, pid: job.pid })
          .then(c => this.finishJob(job, c || 0)).catch(() => this.finishJob(job, 1));
        code = 0;
        continue;
      }
      this._ignoreErr = false;
      code = await this._execNode(item.node, st);
      this.lastExit = code;
      if (code !== 0 && !this.noErr && ERRABLE.has(item.node.type) && !(item.node.type === 'andor' && this._ignoreErr) && !(item.node.type === 'pipeline' && item.node.neg)) {
        if (this.traps.ERR && !this._inTrap) await this._runTrap('ERR', st);
        if (this.opts.e && this.scriptDepth > 0) throw new ShellCF('exit', code);
      }
    }
    return code;
  }

  async _runTrap(sig, st) {
    const h = this.traps[sig];
    if (h === undefined || h === '' || this._inTrap) return;
    this._inTrap = true;
    const keep = this.lastExit;
    try { await this._execSource(h, st || { ctrl: null, pid: this.shellPid }); }
    catch (e) { if (!(e instanceof ShellCF) || e.cf === 'exit') throw e; }
    finally { this._inTrap = false; this.lastExit = keep; }
  }

  _nodeText(node) {
    if (node.type === 'simple') return node.words.join(' ');
    return 'job';
  }

  async _execAndOr(node, st) {
    const total = node.rest.length + 1;
    let ran = 1;
    this.noErr++;
    let code;
    try { code = await this._execNode(node.first, st); } finally { this.noErr--; }
    this.lastExit = code;
    for (let k = 0; k < node.rest.length; k++) {
      const r = node.rest[k];
      if (r.op === '&&' && code !== 0) continue;
      if (r.op === '||' && code === 0) continue;
      const last = k === node.rest.length - 1;
      if (!last) this.noErr++;
      try { code = await this._execNode(r.node, st); } finally { if (!last) this.noErr--; }
      ran = k + 2;
      this.lastExit = code;
    }
    this._ignoreErr = ran !== total;
    return code;
  }

  async _execPipeline(node, st) {
    let stdinText = null;
    let code = 0, pfail = 0;
    if (node.neg) this.noErr++;
    try {
    for (let s = 0; s < node.cmds.length; s++) {
      const cmd = node.cmds[s];
      const isLast = s === node.cmds.length - 1;
      let buf = '';
      let pushedFrame = false, pushedOut = false, pushedErr = false;
      if (stdinText !== null) { this.stdinFrames.push({ text: stdinText, pos: 0 }); pushedFrame = true; }
      if (!isLast) {
        const sink = (x) => { buf += Shell.stripColor(x); };
        this.outSinks.push(sink); pushedOut = true;
        if (cmd.pipeErrToo) { this.errSinks.push(sink); pushedErr = true; }
      }
      try {
        code = await this._execNode(cmd, st);
      } finally {
        if (pushedErr) this.errSinks.pop();
        if (pushedOut) this.outSinks.pop();
        if (pushedFrame) this.stdinFrames.pop();
      }
      stdinText = buf;
      if (code !== 0) pfail = code;
    }
    } finally { if (node.neg) this.noErr--; }
    if (this.opts.pipefail && pfail) code = pfail;
    if (node.neg) code = code === 0 ? 1 : 0;
    this.lastExit = code;
    return code;
  }

  // Apply redirections around `fn`. Redirects are opened in order, before running.
  async _withRedirs(redirs, st, fn) {
    if (!redirs || !redirs.length) return fn();
    let stdinText = null;
    const outT = { path: null, append: false, buf: '' };
    const errT = { path: null, append: false, buf: '' };
    let errToOut = false, outToErr = false;
    const open = async (target, append, label) => {
      if (target === '/dev/null') return { devnull: true };
      const p = this.fs.norm(target, this.cwd, this.env.HOME);
      const nd = this.fs.lookup(p);
      const info = this.fs.parentOf(p);
      if (nd && nd.type === 'dir') { this.emitErr(`bash: ${target}: Is a directory\n`); return null; }
      if (!info) { this.emitErr(`bash: ${target}: No such file or directory\n`); return null; }
      if (nd ? !this.fs.can(nd, 'w', this.user) : !this.fs.can(info.parent, 'w', this.user)) {
        this.emitErr(`bash: ${target}: Permission denied\n`); return null;
      }
      if (!nd) this.fs.writeFile(p, '', { owner: this.user, group: this.fs.defaultGroupFor ? this.fs.defaultGroupFor(this.user) : this.user });
      else if (!append) { nd.content = ''; nd.mtime = Date.now(); }
      return { path: p };
    };
    for (const r of redirs) {
      if (r.op === '<<') { stdinText = r.heredoc.quoted ? r.heredoc.body : await this.expandString(r.heredoc.body, st, 'dq'); continue; }
      const target = r.word !== undefined ? await this.expandString(r.word, st, 'assign') : '';
      if (r.op === '<<<') { stdinText = target + '\n'; continue; }
      if (r.op === '<') {
        const p = this.fs.norm(target, this.cwd, this.env.HOME);
        const nd = this.fs.lookup(p);
        if (!nd) { this.emitErr(`bash: ${target}: No such file or directory\n`); return 1; }
        if (nd.type === 'dir') { this.emitErr(`bash: ${target}: Is a directory\n`); return 1; }
        if (!this.fs.can(nd, 'r', this.user)) { this.emitErr(`bash: ${target}: Permission denied\n`); return 1; }
        stdinText = nd.content || '';
        continue;
      }
      if (r.op === '>&' || r.op === '<&') {
        if (target === '1' && (r.fd === 2)) { errToOut = true; continue; }
        if (target === '2' && (r.fd === undefined || r.fd === null || r.fd === 1)) { outToErr = true; continue; }
        if (target === '-') continue;
        if (/^\d+$/.test(target)) continue;
        // >&file means both to file
        const t = await open(target, false);
        if (!t) return 1;
        outT.path = t.path || null; outT.devnull = !!t.devnull; errToOut = true;
        continue;
      }
      if (r.op === '&>' || r.op === '&>>') {
        const t = await open(target, r.op === '&>>');
        if (!t) return 1;
        outT.path = t.path || null; outT.devnull = !!t.devnull; outT.append = r.op === '&>>'; errToOut = true;
        continue;
      }
      // > >>
      const t = await open(target, r.op === '>>');
      if (!t) return 1;
      const dest = (r.fd === 2) ? errT : outT;
      dest.path = t.path || null; dest.devnull = !!t.devnull; dest.append = r.op === '>>';
    }

    const toFile = !!(outT.path || outT.devnull);
    const errToFile = !!(errT.path || errT.devnull);
    let pushedFrame = false;
    if (stdinText !== null) { this.stdinFrames.push({ text: stdinText, pos: 0 }); pushedFrame = true; }
    if (toFile || outToErr) this.outSinks.push((s) => { outT.buf += Shell.stripColor(s); });
    if (errToFile) this.errSinks.push((s) => { errT.buf += s; });
    else if (errToOut) {
      // stderr follows stdout (to file buffer, or to whatever stdout currently feeds)
      if (toFile) this.errSinks.push((s) => { outT.buf += s; });
      else { const parent = this.outSinks[this.outSinks.length - 1]; this.errSinks.push(parent ? (s) => parent(s) : (s) => this.term.write(s)); }
    }
    if (outToErr) {
      // stdout goes where stderr goes
      this.outSinks.pop();
      const e = this.errSinks[this.errSinks.length - 1];
      this.outSinks.push(e ? (s) => e(s) : (s) => this.term.write(s));
    }
    let code;
    try {
      code = await fn();
    } finally {
      if (errToFile || errToOut) this.errSinks.pop();
      if (toFile || outToErr) this.outSinks.pop();
      if (pushedFrame) this.stdinFrames.pop();
    }
    const flush = (t) => {
      if (!t.path || !t.buf) return;
      const nd = this.fs.lookup(t.path);
      if (nd) { nd.content = (nd.content || '') + t.buf; nd.mtime = Date.now(); }
    };
    flush(outT); flush(errT);
    return code;
  }

  async _execIf(node, st) {
    for (const cl of node.clauses) {
      this.noErr++;
      let c;
      try { c = await this._execNode(cl.cond, st); } finally { this.noErr--; }
      this.lastExit = c;
      if (c === 0) return this._execNode(cl.body, st);
    }
    if (node.els) return this._execNode(node.els, st);
    this.lastExit = 0;
    return 0;
  }

  async _loopBody(body, st) {
    // returns 'break' | 'continue' | null
    try {
      await this._execNode(body, st);
      return null;
    } catch (e) {
      if (e instanceof ShellCF && (e.cf === 'break' || e.cf === 'continue')) {
        if (e.n > 1) throw new ShellCF(e.cf, e.n - 1);
        return e.cf;
      }
      throw e;
    }
  }

  async _execWhile(node, st) {
    let code = 0, guard = 0;
    for (;;) {
      await this._checkCtrl(st);
      this.noErr++;
      let c;
      try { c = await this._execNode(node.cond, st); } finally { this.noErr--; }
      this.lastExit = c;
      if (node.until ? c === 0 : c !== 0) break;
      if (++guard > 20000) { this.emitErr('bash: loop limit exceeded\n'); break; }
      const r = await this._loopBody(node.body, st);
      code = this.lastExit;
      if (r === 'break') break;
    }
    return code;
  }

  async _execFor(node, st) {
    let items;
    if (node.words === null) items = this.positional.slice(1);
    else { items = []; for (const w of node.words) items.push(...await this.expandWord(w, st)); }
    let code = 0;
    for (const item of items) {
      await this._checkCtrl(st);
      this.setVar(node.name, item);
      const r = await this._loopBody(node.body, st);
      code = this.lastExit;
      if (r === 'break') break;
    }
    return code;
  }

  async _execSelect(node, st) {
    let items;
    if (node.words === null) items = this.positional.slice(1);
    else { items = []; for (const w of node.words) items.push(...await this.expandWord(w, st)); }
    if (!items.length) return 0;
    const menu = () => {
      const w = String(items.length).length;
      let t = '';
      items.forEach((it, k) => { t += `${String(k + 1).padStart(w)}) ${it}\n`; });
      this.emitErr(t);
    };
    let code = 0, guard = 0;
    menu();
    for (;;) {
      await this._checkCtrl(st);
      if (++guard > 5000) break;
      const ps3 = this.getVar('PS3') === undefined ? '#? ' : String(this.getVar('PS3'));
      let line;
      const fr = this.stdinFrames[this.stdinFrames.length - 1];
      if (fr) {
        if (fr.pos >= fr.text.length) break;
        const nl = fr.text.indexOf('\n', fr.pos);
        if (nl === -1) { line = fr.text.slice(fr.pos); fr.pos = fr.text.length; } else { line = fr.text.slice(fr.pos, nl); fr.pos = nl + 1; }
        this.emitErr(ps3 + line + '\n');
      } else {
        line = await this.term.readLine(ps3);
        if (line === null || line === undefined) { this.emitErr('\n'); break; }
      }
      if (line === '') { menu(); continue; }
      this.setVar('REPLY', line);
      const n = /^\d+$/.test(line.trim()) ? parseInt(line, 10) : 0;
      this.setVar(node.name, n >= 1 && n <= items.length ? items[n - 1] : '');
      const r = await this._loopBody(node.body, st);
      code = this.lastExit;
      if (r === 'break') break;
    }
    return code;
  }

  async _execCFor(node, st) {
    const ev = async (s) => this._arith(await this.expandString(s, st, 'dq'));
    if (node.init.trim()) await ev(node.init);
    let code = 0, guard = 0;
    while (!node.cond.trim() || await ev(node.cond)) {
      await this._checkCtrl(st);
      if (++guard > 20000) break;
      const r = await this._loopBody(node.body, st);
      code = this.lastExit;
      if (r === 'break') break;
      if (node.step.trim()) await ev(node.step);
    }
    return code;
  }

  async _execCase(node, st) {
    const word = await this.expandString(node.word, st, 'assign');
    for (const cl of node.clauses) {
      for (const praw of cl.pats) {
        const pchars = await this._expandChars(praw, 'assign', st);
        const pat = pchars.filter(ch => !ch.sep).map(ch => (ch.q && /[*?[\]\\]/.test(ch.c) ? '\\' + ch.c : ch.c)).join('');
        if (ShellParse.globMatch(pat, word)) return this._execNode(cl.body, st);
      }
    }
    return 0;
  }

  async _execSubshell(node, st) {
    const snap = this._snapshot();
    try {
      return await this._execNode(node.body, st);
    } catch (e) {
      if (e instanceof ShellCF && e.cf === 'exit') return e.code;
      throw e;
    } finally {
      this._restore(snap);
    }
  }

  _snapshot() {
    return {
      env: { ...this.env }, exported: new Set(this.exported), cwd: this.cwd,
      pos: this.positional, funcs: { ...this.funcs }, user: this.user,
      arrays: Object.fromEntries(Object.entries(this.arrays).map(([k, a]) => [k, { kind: a.kind, d: new Map(a.d) }])),
    };
  }

  _restore(s) {
    for (const k of Object.keys(this.env)) delete this.env[k];
    Object.assign(this.env, s.env);
    this.exported = s.exported; this.cwd = s.cwd; this.positional = s.pos; this.funcs = s.funcs;
    if (s.arrays) this.arrays = s.arrays;
  }

  async _execSimple(node, st) {
    await this._checkCtrl(st);
    if (!this._inTrap) this.curLine = node.line || this.curLine;
    // ---- alias expansion on the first word ----
    let words = node.words;
    if (words.length && !this.childDepth && !/["'\\$`]/.test(words[0])) {
      const seen = new Set();
      while (words.length && this.aliases[words[0]] !== undefined && !seen.has(words[0])) {
        seen.add(words[0]);
        let toks;
        try { toks = ShellParse.lex(this.aliases[words[0]]).filter(t => t.t === 'word').map(t => t.raw); } catch (e) { break; }
        words = [...toks, ...words.slice(1)];
      }
    }

    return this._withRedirs(node.redirs, st, async () => {
      // ---- declare/local/readonly name=(...) : evaluate the array literal now, hand it over by ticket ----
      if (words.length > 1 && DECL_CMDS.has(words[0])) {
        words = [...words];
        for (let k = 1; k < words.length; k++) {
          const lm = /^([A-Za-z_]\w*)(\+?)=\((.*)\)$/s.exec(words[k]);
          if (lm) {
            this._lits = this._lits || [];
            this._lits.push(await this._arrayLiteral(lm[3], st, null));
            words[k] = `${lm[1]}${lm[2]}=\u0001A${this._lits.length - 1}`;
          }
        }
      }
      // ---- expand words ----
      const argv = [];
      for (const w of words) argv.push(...await this.expandWord(w, st));

      // ---- assignments ----
      const assigns = [];
      for (const a of node.assigns) {
        if (a.raw.startsWith('(') && a.raw.endsWith(')') && a.idx === null) { assigns.push({ name: a.name, lit: await this._arrayLiteral(a.raw.slice(1, -1), st, this.arrays[a.name] ? this.arrays[a.name].kind : 'a'), append: a.append }); continue; }
        const v = await this.expandString(a.raw, st, 'assign');
        assigns.push({ name: a.name, idx: a.idx === null || a.idx === undefined ? null : await this.expandString(a.idx, st, 'assign'), v, append: a.append });
      }
      if (this.opts.x) this._xtrace(assigns, argv);
      if (!argv.length) {
        let ok = true;
        for (const a of assigns) {
          if (a.lit) { if (!this._assignArray(a.name, a.lit, a.append)) ok = false; }
          else if (a.idx !== null) { if (!this._elemSet(a.name, a.idx, a.v, a.append)) ok = false; }
          else if (this.setVar(a.name, a.v, a.append) === false) ok = false;
        }
        return ok ? 0 : 1;
      }
      const plain = assigns.filter(a => !a.lit && a.idx === null);
      const saved = plain.map(a => [a.name, this.env[a.name], this.exported.has(a.name)]);
      for (const a of plain) { this.env[a.name] = a.append ? String(this.env[a.name] || '') + a.v : a.v; this.exported.add(a.name); }
      try {
        return await this._runArgv(argv, st);
      } finally {
        for (const [k, old, was] of saved) { if (old === undefined) delete this.env[k]; else this.env[k] = old; if (!was) this.exported.delete(k); }
      }
    });
  }

  _xtrace(assigns, argv) {
    const q = (w) => (/^[\w@%+=:,./-]+$/.test(w) ? w : (w === '' ? "''" : `'${w.replace(/'/g, "'\\''")}'`));
    const ps4 = this.getVar('PS4') === undefined ? '+ ' : String(this.getVar('PS4'));
    const lead = ps4.charAt(0).repeat(Math.max(1, this.funcDepth ? 1 : 1)) + ps4.slice(1);
    const parts = [...assigns.map(a => (a.lit ? `${a.name}=(...)` : `${a.name}${a.idx !== null ? '[' + a.idx + ']' : ''}=${q(a.v)}`)), ...argv.map(q)];
    if (parts.length) this.emitErr(lead + parts.join(' ') + '\n');
  }

  // elements of an array literal  ( a "b c" [3]=x $(cmd) )  ->  [{k, v}]; k === null means "next index"
  async _arrayLiteral(inner, st, kind) {
    let toks;
    try { toks = ShellParse.lex(inner, { eofOk: true }).filter(t => t.t === 'word'); } catch (e) { toks = []; }
    const out = [];
    for (const t of toks) {
      const km = /^\[([^\]]*)\]=(.*)$/s.exec(t.raw);
      if (km) { out.push({ k: await this.expandString(km[1], st, 'dq'), v: await this.expandString(km[2], st, 'assign') }); continue; }
      for (const w of await this.expandWord(t.raw, st)) out.push({ k: null, v: w });
    }
    if (kind === 'A') { // bash 5.1 also accepts key value pairs
      const pairs = []; for (let k = 0; k < out.length; k++) { if (out[k].k !== null) pairs.push(out[k]); else { pairs.push({ k: out[k].v, v: out[k + 1] ? out[k + 1].v : '' }); k++; } }
      return pairs;
    }
    return out;
  }

  _assignArray(name, lit, append, kind) {
    if (this.readonlyVars.has(name)) { this.emitErr(`${this._errPre()}${name}: readonly variable\n`); return false; }
    let a = this.arrays[name];
    if (!a || (kind && a.kind !== kind)) {
      const old = a ? null : this._scalarGet(name);
      a = this.arrays[name] = { kind: kind || 'a', d: new Map() };
      if (old !== undefined && append) a.d.set(0, old);
      delete this.env[name];
    } else if (!append) a.d = new Map();
    let next = 0;
    if (a.kind === 'a') { const ks = this._akeys(a); next = ks.length ? ks[ks.length - 1] + 1 : 0; }
    for (const e of lit) {
      if (a.kind === 'A') { a.d.set(String(e.k), e.v); continue; }
      let idx;
      if (e.k === null) idx = next; else idx = this._arith(String(e.k));
      a.d.set(idx, e.v); next = idx + 1;
    }
    return true;
  }

  async _runArgv(argv, st) {
    const name = argv[0];
    if (this.funcs[name]) return this._callFunc(name, argv.slice(1), st);
    let outBuf = '', errBuf = '';
    const flush = () => {
      if (errBuf) { let e = errBuf; errBuf = ''; if (this.scriptDepth > 0 && this.scriptName) e = e.replace(/^bash: (?!line \d+: )/gm, `${this.scriptName}: line ${this.curLine || 1}: `); this.emitErr(e); }
      if (outBuf) { const o = outBuf; outBuf = ''; this.emit(o); }
    };
    // Commands buffer their output; anything that talks to the terminal directly (prompts,
    // editors, streaming writes) first flushes what was printed so far, keeping the order real.
    const baseTerm = this.term;
    const FLUSHING = new Set(['readLine', 'readSecret', 'readAllInput', 'openEditor', 'write', 'writeln', 'writeHTML']);
    const termView = new Proxy(baseTerm, {
      get(target, prop) {
        const v = target[prop];
        if (typeof v !== 'function') return v;
        if (FLUSHING.has(prop)) return (...a) => { flush(); return v.apply(target, a); };
        return v.bind(target);
      },
      set(target, prop, val) { target[prop] = val; return true; },
    });
    const ctx = {
      fs: this.fs, shell: this, term: termView,
      env: this.env, user: this.user, cwd: this.cwd,
      stdin: this.stdinText(), ctrl: st && st.ctrl, pid: st && st.pid,
      out: (s) => { outBuf += s; },
      err: (s) => { errBuf += s; },
      interactive: this.outSinks.length === 0,
    };
    ctx.argv0 = name;
    let code;
    try {
      code = await this.runCommand(ctx, argv);
    } finally {
      flush();
    }
    this.lastExit = code;
    return code;
  }

  async _callFunc(name, args, st) {
    if (this.funcDepth > 200) { this.emitErr(`bash: ${name}: maximum function nesting level exceeded\n`); return 1; }
    const body = this.funcs[name];
    const savedPos = this.positional;
    this.positional = [savedPos[0], ...args];
    const scope = {};
    this.localStack.push(scope);
    this.funcNames.push(name);
    this.funcDepth++;
    try {
      const c = await this._execNode(body, st);
      return c;
    } catch (e) {
      if (e instanceof ShellCF && e.cf === 'return') return e.code;
      throw e;
    } finally {
      this.funcDepth--;
      this.funcNames.pop();
      this.localStack.pop();
      if (scope.__arrs) for (const [k, prev] of Object.entries(scope.__arrs)) { if (prev === null) delete this.arrays[k]; else this.arrays[k] = prev; }
      this.positional = savedPos;
    }
  }

  /* ================= entry points ================= */

  // true if `line` is a complete command (the terminal shows `> ` when false)
  isComplete(line) {
    try { ShellParse.parse(line); return true; }
    catch (e) { return !(e instanceof ShellIncomplete); }
  }

  async execLine(line, opts = {}) {
    let trimmed = line.trim();
    if (!trimmed) return 0;
    this.currentLine = trimmed;

    // history expansion: !! and !$
    if (/!!|!\$/.test(trimmed) && this.history.length && !/^\s*#/.test(trimmed)) {
      const last = this.history[this.history.length - 1];
      const lastArg = last.split(/\s+/).pop();
      const expanded = trimmed.replace(/!!/g, last).replace(/!\$/g, lastArg);
      if (expanded !== trimmed) { this.term.writeln(expanded); trimmed = expanded; }
    }

    if (opts.record !== false) {
      this.history.push(trimmed);
      const hist = this.fs.lookup(this.homeOf(this.user) + '/.bash_history');
      if (hist && hist.type === 'file') hist.content += trimmed + '\n';
    }

    // background job: trailing single '&' (not '&&')
    if (/(?:^|[^&])&\s*$/.test(trimmed) && !/\|&\s*$/.test(trimmed)) {
      const body = trimmed.replace(/&\s*$/, '').trim();
      if (!body) { this.term.writeln("bash: syntax error near unexpected token `&'"); return 2; }
      const ctrl = this.newCtrl();
      const job = this.addJob(body, ctrl);
      this.lastBgPid = job.pid;
      this.term.write(`[${job.id}] ${job.pid}\n`);
      job.promise = this._run(body, ctrl, job.pid)
        .then(code => this.finishJob(job, code))
        .catch(() => this.finishJob(job, 1));
      if (this.onCommandExecuted && opts.record !== false) {
        try { this.onCommandExecuted(trimmed, 0); } catch (e) { /* noop */ }
      }
      return 0;
    }

    // foreground, suspendable via Ctrl+Z
    const ctrl = this.newCtrl();
    this.fgCtrl = ctrl;
    this.fgLine = trimmed;
    let detachResolve;
    const detachPromise = new Promise(r => { detachResolve = r; });
    this.fgDetach = detachResolve;

    this.fgPromise = this._run(trimmed, ctrl, this.shellPid)
      .catch((e) => { this.term.writeln('bash: error: ' + ((e && e.message) || e)); return 1; });
    const raced = await Promise.race([
      this.fgPromise.then(code => ({ done: true, code })),
      detachPromise,
    ]);

    let code;
    if (raced.detached) {
      code = 148; // suspended
    } else {
      code = raced.code;
      this.fgCtrl = null; this.fgDetach = null; this.fgPromise = null;
    }
    this.lastExit = code;

    if (this.onCommandExecuted && opts.record !== false) {
      try { this.onCommandExecuted(trimmed, code); } catch (e) { /* lab checks never kill the shell */ }
    }
    return code;
  }

  // Parse + execute a line/script fragment with top-level error handling.
  async _run(line, ctrl, pid) {
    const st = { ctrl, pid };
    try {
      const code = await this._execSource(line, st);
      return code;
    } catch (e) {
      if (e instanceof ShellCF) {
        if (e.cf === 'kill') return e.code;
        if (e.cf === 'exit') return e.code;
        return e.code || 0;
      }
      throw e;
    }
  }

  async runCommand(ctx, argv) {
    if (!argv.length) return 0;
    const name = argv[0];

    if (/^\w+=/.test(name) && argv.length === 1) {
      const eq = name.indexOf('=');
      this.setVar(name.slice(0, eq), name.slice(eq + 1));
      return 0;
    }

    const cmd = window.Commands[name];
    if (cmd) {
      // every GNU-style tool answers --help with its usage text (and exit status 0)
      if (argv.length === 2 && argv[1] === '--help' && cmd.man && !['echo', 'printf', 'test', '[', ':', 'man', 'lab'].includes(name)) {
        const i = cmd.man.indexOf('Usage:');
        const body = i >= 0 ? cmd.man.slice(i) : cmd.man.split('\n').slice(1).join('\n').trim();
        ctx.out((body.startsWith('Usage:') ? body : `Usage: ${name} [OPTION]...\n${body}`) + '\n');
        return 0;
      }
      try {
        const r = await cmd.fn(ctx, argv.slice(1));
        return r || 0;
      } catch (e) {
        if (e instanceof ShellCF) throw e;
        if (e && e.signal) return 130;
        ctx.err(`${name}: internal error: ${e.message}\n`);
        return 1;
      }
    }

    // PATH lookup / explicit path to a script
    let node = null, display = name;
    if (name.includes('/')) {
      const p = this.fs.norm(name, this.cwd, this.env.HOME);
      node = this.fs.lookup(p);
      if (!node) { ctx.err(`bash: ${name}: No such file or directory\n`); return 127; }
    } else {
      for (const dir of (this.env.PATH || '').split(':')) {
        if (!dir) continue;
        const cand = this.fs.lookup(this.fs.norm(dir + '/' + name, '/', '/'));
        if (cand && cand.type === 'file') { node = cand; break; }
      }
      if (!node) { ctx.err(`${this.scriptDepth ? (this.scriptName || 'bash') + ': line ' + (this.curLine || 1) + ': ' : ''}${name}: command not found\n`); return 127; }
    }
    if (node.type === 'dir') { ctx.err(`bash: ${display}: Is a directory\n`); return 126; }
    if (!this.fs.can(node, 'x', this.user)) { ctx.err(`bash: ${display}: Permission denied\n`); return 126; }
    if (node.content && !node.content.startsWith('\x7fELF')) {
      const sheb = /^#!\s*(\S+)(?:\s+(\S+))?/.exec(node.content.split('\n', 1)[0] || '');
      const interp = sheb && (sheb[1] === '/usr/bin/env' ? sheb[2] : sheb[1]);
      if (interp && /(^|\/)python3?$/.test(interp)) return await window.Commands.python3.fn(ctx, [display, ...argv.slice(1)]);
      return await this.runScript(node.content, ctx.ctrl, display, argv.slice(1));
    }
    ctx.err(`bash: ${display}: cannot execute binary file: Exec format error\n`);
    return 126;
  }

  /* ---------- command substitution capture ---------- */

  async capture(line, ctrl) {
    let buf = '';
    this.outSinks.push(s => { buf += Shell.stripColor(s); });
    const snap = this._snapshot();
    const savedFrames = this.stdinFrames;
    const savedE = this.opts.e; this.opts.e = false;
    try {
      await this._execSource(line, { ctrl, pid: this.shellPid });
    } catch (e) {
      if (!(e instanceof ShellCF)) throw e;
    } finally {
      this.outSinks.pop();
      this.stdinFrames = savedFrames;
      this.opts.e = savedE;
      const keepExit = this.lastExit;
      this._restore(snap);
      this.lastExit = keepExit;
    }
    return buf.replace(/\n+$/, '');
  }

  /* ---------- scripts ---------- */

  // Run script text. opts.sourced -> run in the current shell (source / .)
  async runScript(content, ctrl, scriptName = 'script', args = [], opts = {}) {
    ctrl = ctrl || this.newCtrl();
    const st = { ctrl, pid: this.nextPid++ };
    const savedPos = this.positional;
    const savedName = this.scriptName;
    const snap = opts.sourced ? null : this._snapshot();
    if (!opts.sourced) this.positional = [scriptName, ...args];
    else if (args.length) this.positional = [savedPos[0], ...args];
    this.scriptDepth++;
    this.scriptName = scriptName;
    const saved = { opts: this.opts, traps: this.traps, ro: this.readonlyVars, ints: this.intVars, noErr: this.noErr, optind: this.env.OPTIND, funcNames: this.funcNames };
    if (!opts.sourced) {            // a script is a new shell process: options, traps and arrays are not inherited
      this.opts = { ...(opts.shellOpts || {}) }; this.traps = {}; this.readonlyVars = new Set(); this.intVars = new Set(); this.noErr = 0;
      this.arrays = {}; this.funcNames = []; this.env.OPTIND = '1'; this._optpos = 0;
      // a new process only inherits EXPORTED variables, and no functions or aliases
      for (const k of Object.keys(this.env)) if (!this.exported.has(k) && k !== 'OPTIND') delete this.env[k];
      this.funcs = {};
      this.childDepth = (this.childDepth || 0) + 1;
    }
    let code = 0;
    try {
      try {
        if (opts.check) { this._parseOrReport(content); code = 0; }
        else code = await this._execSource(content, st);
      } catch (e) {
        if (e instanceof ShellCF && (e.cf === 'exit' || e.cf === 'return')) code = e.code;
        else if (e instanceof ShellCF && e.cf === 'kill') code = 130;
        else throw e;
      }
      if (!opts.sourced && this.traps.EXIT !== undefined) {
        this.lastExit = code;
        try { await this._runTrap('EXIT', st); } catch (e) { if (e instanceof ShellCF && e.cf === 'exit') code = e.code; else if (!(e instanceof ShellCF)) throw e; }
      }
    } finally {
      this.scriptDepth--;
      this.scriptName = savedName;
      if (!opts.sourced) { this.childDepth--; this.opts = saved.opts; this.traps = saved.traps; this.readonlyVars = saved.ro; this.intVars = saved.ints; this.noErr = saved.noErr; this.funcNames = saved.funcNames; if (saved.optind === undefined) delete this.env.OPTIND; else this.env.OPTIND = saved.optind; }
      if (snap) { const keep = this.lastExit; this._restore(snap); this.lastExit = keep; }
      else this.positional = savedPos;
    }
    this.lastExit = code;
    return code;
  }

  // read & run a file in the current shell (used for ~/.bashrc at login)
  async sourceFile(path, silent = true) {
    const node = this.fs.lookup(this.fs.norm(path, this.cwd, this.env.HOME));
    if (!node || node.type !== 'file') return 1;
    let errBuf = '';
    if (silent) this.errSinks.push((s) => { errBuf += s; });
    try { return await this.runScript(node.content || '', null, path, [], { sourced: true }); }
    finally { if (silent) this.errSinks.pop(); }
  }
}

window.Shell = Shell;
window.ShellCF = ShellCF;
