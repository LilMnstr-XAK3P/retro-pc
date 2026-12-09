/* systemd: unit files that live in the real filesystem (/lib/systemd/system, /etc/systemd/system),
   enable/disable by symlink, a runtime state table, and systemctl / systemd-analyze / service.
   Services start real (simulated) processes in the process table and write to the journal.

   Other modules can add services at load time:
     SYSTEMD_VENDOR.push({ name:'docker.service', desc:'…', text:'[Unit]\n…', enabled:true, active:true, daemon:{ comm, args, user, ports:[{port:2375}] } }) */
'use strict';

window.SYSTEMD_VENDOR = window.SYSTEMD_VENDOR || [];

/* ============================ calendar expressions (OnCalendar=) ============================ */
const Cal = {
  DOW: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  SHORT: { minutely: '*-*-* *:*:00', hourly: '*-*-* *:00:00', daily: '*-*-* 00:00:00', weekly: 'Mon *-*-* 00:00:00', monthly: '*-*-01 00:00:00', quarterly: '*-01,04,07,10-01 00:00:00', semiannually: '*-01,07-01 00:00:00', yearly: '*-01-01 00:00:00', annually: '*-01-01 00:00:00' },

  field(tok, lo, hi, width) {
    if (tok === undefined || tok === '') throw new Error('empty');
    const vals = new Set();
    const pad = (n) => String(n).padStart(width, '0');
    let text = [];
    for (const part of tok.split(',')) {
      let m;
      if (part === '*') { for (let v = lo; v <= hi; v++) vals.add(v); text.push('*'); continue; }
      if ((m = /^(\*|\d+)(?:\.\.(\d+))?(?:\/(\d+))?$/.exec(part))) {
        const a = m[1] === '*' ? lo : parseInt(m[1], 10), b = m[2] !== undefined ? parseInt(m[2], 10) : (m[3] !== undefined ? hi : a), step = m[3] !== undefined ? parseInt(m[3], 10) : 1;
        if (a < lo || b > hi || a > b || step < 1) throw new Error('range');
        for (let v = a; v <= b; v += step) vals.add(v);
        text.push((m[1] === '*' ? '*' : pad(a)) + (m[2] !== undefined ? '..' + pad(b) : '') + (m[3] !== undefined ? '/' + m[3] : ''));
        continue;
      }
      throw new Error('bad field');
    }
    return { any: tok === '*', vals: [...vals].sort((x, y) => x - y), text: text.join(',') };
  },

  dowSet(tok) {
    const names = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
    const idx = (s) => { const i = names.indexOf(s.slice(0, 3).toLowerCase()); if (i < 0) throw new Error('bad weekday'); return i; };
    const set = new Set(); const txt = [];
    for (const part of tok.split(',')) {
      const r = part.split('..');
      if (r.length === 2) { let a = idx(r[0]); const b = idx(r[1]); for (let k = 0; k < 8; k++) { set.add(a); if (a === b) break; a = (a + 1) % 7; } txt.push(this.DOW[idx(r[0])] + '..' + this.DOW[b]); }
      else { set.add(idx(part)); txt.push(this.DOW[idx(part)]); }
    }
    return { set, text: txt.join(',') };
  },

  // -> { dow, year, month, day, hour, minute, second, normalized }   (throws on bad syntax)
  parse(specIn) {
    let spec = String(specIn).trim();
    if (!spec) throw new Error('empty');
    spec = this.SHORT[spec.toLowerCase()] || spec;
    let dowTok = null, dateTok = null, timeTok = null;
    for (const t of spec.split(/\s+/)) {
      if (t.includes(':')) { if (timeTok) throw new Error('two times'); timeTok = t; }
      else if (/^[A-Za-z]/.test(t)) { if (dowTok) throw new Error('two weekdays'); dowTok = t; }
      else if (/^[\d*]/.test(t) && t.includes('-')) { if (dateTok) throw new Error('two dates'); dateTok = t; }
      else throw new Error('bad token');
    }
    if (!timeTok && !dateTok && !dowTok) throw new Error('empty');
    const dp = (dateTok || '*-*-*').split('-');
    let [y, mo, d] = dp.length === 3 ? dp : dp.length === 2 ? ['*', dp[0], dp[1]] : [null];
    if (y === null) throw new Error('bad date');
    const tp = timeTok ? timeTok.split(':') : ['0', '0', '0'];
    if (tp.length < 2 || tp.length > 3) throw new Error('bad time');
    const h = tp[0], mi = tp[1], s = tp[2] === undefined ? '0' : tp[2];
    const out = {
      year: this.field(y, 1970, 2200, 4), month: this.field(mo, 1, 12, 2), day: this.field(d, 1, 31, 2),
      hour: this.field(h, 0, 23, 2), minute: this.field(mi, 0, 59, 2), second: this.field(s, 0, 59, 2), dow: null,
    };
    let dowText = '';
    if (dowTok) { const r = this.dowSet(dowTok); out.dow = r.set; dowText = r.text + ' '; }
    out.normalized = `${dowText}${out.year.text}-${out.month.text}-${out.day.text} ${out.hour.text}:${out.minute.text}:${out.second.text}`;
    return out;
  },

  fromParts(y, mo, d, h, mi, s, tz) {
    let guess = Date.UTC(y, mo - 1, d, h, mi, s);
    let off = Clock.parts(guess, tz).offsetMin;
    let ms = guess - off * 60000;
    const off2 = Clock.parts(ms, tz).offsetMin;
    if (off2 !== off) ms = guess - off2 * 60000;
    return ms;
  },

  next(c, after, tz) {
    const p0 = Clock.parts(after, tz);
    const nowSecs = p0.hour * 3600 + p0.minute * 60 + p0.second;
    const dt = new Date(Date.UTC(p0.year, p0.month - 1, p0.day));
    const has = (f, v) => f.any || f.vals.includes(v);
    for (let n = 0; n < 4000; n++, dt.setUTCDate(dt.getUTCDate() + 1)) {
      const y = dt.getUTCFullYear(), mo = dt.getUTCMonth() + 1, d = dt.getUTCDate();
      if (!has(c.year, y) || !has(c.month, mo) || !has(c.day, d) || (c.dow && !c.dow.has(dt.getUTCDay()))) continue;
      for (const h of c.hour.vals) for (const mi of c.minute.vals) for (const s of c.second.vals) {
        if (n === 0 && h * 3600 + mi * 60 + s <= nowSecs) continue;
        return this.fromParts(y, mo, d, h, mi, s, tz);
      }
    }
    return null;
  },
};
window.Cal = Cal;

/* ============================ unit file parsing ============================ */
function parseUnitText(text) {
  const sections = {};
  let cur = null, pending = '';
  for (let raw of String(text || '').split('\n')) {
    let line = raw.trim();
    if (pending) { line = pending + ' ' + line; pending = ''; }
    if (!line || line[0] === '#' || line[0] === ';') continue;
    if (line.endsWith('\\')) { pending = line.slice(0, -1).trim(); continue; }
    const m = /^\[([A-Za-z][\w-]*)\]$/.exec(line);
    if (m) { cur = m[1]; sections[cur] = sections[cur] || {}; continue; }
    if (!cur) continue;                                    // "Assignment outside of section. Ignoring."
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const k = line.slice(0, eq).trim(), v = line.slice(eq + 1).trim();
    if (v === '') sections[cur][k] = [];
    else (sections[cur][k] = sections[cur][k] || []).push(v);
  }
  return sections;
}

const Systemd = {
  DIRS: ['/etc/systemd/system', '/run/systemd/system', '/lib/systemd/system'],

  /* ---------- runtime state ---------- */
  sd(shell) {
    if (!shell.sys.sd) shell.sys.sd = { units: {}, loaded: {}, reloads: 0, target: 'multi-user.target', timers: {}, restartHandles: {} };
    return shell.sys.sd;
  },
  rt(shell, name) {
    const sd = this.sd(shell);
    return sd.units[name] || (sd.units[name] = { active: 'inactive', sub: 'dead', mainPid: 0, pids: [], since: 0, result: 'success', condFail: null, restarts: 0, exec: [] });
  },

  /* ---------- unit files ---------- */
  kindOf(name) { const m = /\.(\w+)$/.exec(name); return m ? m[1] : 'service'; },
  normName(n) { return /\.(service|timer|target|socket|mount|path|slice|scope|device|swap|automount)$/.test(n) ? n : n + '.service'; },

  fileFor(shell, name) {
    for (const d of this.DIRS) {
      const nd = shell.fs.lookup(`${d}/${name}`, false);
      if (nd) return { path: `${d}/${name}`, node: nd };
    }
    return null;
  },

  // resolve an alias (Alias=sshd.service) to the real unit name
  resolve(shell, nameIn) {
    const name = this.normName(nameIn);
    if (this.fileFor(shell, name)) return name;
    for (const u of this.allUnitNames(shell)) {
      const f = this.fileFor(shell, u);
      if (!f || f.node.type !== 'file') continue;
      if (/^\s*Alias\s*=.*\b/m.test(f.node.content || '') && new RegExp('^\\s*Alias\\s*=.*\\b' + name.replace(/\./g, '\\.') + '\\b', 'm').test(f.node.content)) return u;
    }
    return name;
  },

  allUnitNames(shell) {
    const names = new Set();
    for (const d of this.DIRS) {
      const dir = shell.fs.lookup(d);
      if (dir && dir.type === 'dir') for (const [n, nd] of Object.entries(dir.children)) if (nd.type !== 'dir' && /\.(service|timer|target|socket|mount|path|slice)$/.test(n)) names.add(n);
    }
    return [...names].sort();
  },

  isStub(name) { return window.SYSTEMD_VENDOR.some(v => v.unit === name); },
  vendorDef(name) { return window.SYSTEMD_VENDOR.find(v => v.name === name) || null; },

  info(shell, nameIn) {
    const name = this.resolve(shell, nameIn);
    const f = this.fileFor(shell, name);
    const o = { name, kind: this.kindOf(name), exists: !!f, masked: false, path: f ? f.path : null, parsed: {}, desc: name, text: '', dropins: [], def: this.vendorDef(name) };
    if (!f) return o;
    if (f.node.type === 'link' && f.node.target === '/dev/null') { o.masked = true; return o; }
    const node = f.node.type === 'link' ? shell.fs.lookup(f.path) : f.node;
    if (!node || node.type !== 'file') { o.exists = false; return o; }
    o.text = node.content || '';
    let parsed = parseUnitText(o.text);
    // drop-ins
    for (const d of this.DIRS) {
      const dd = shell.fs.lookup(`${d}/${name}.d`);
      if (dd && dd.type === 'dir') for (const [n, nd] of Object.entries(dd.children).sort()) if (n.endsWith('.conf') && nd.type === 'file') {
        o.dropins.push(`${d}/${name}.d/${n}`);
        const extra = parseUnitText(nd.content);
        for (const [sec, kv] of Object.entries(extra)) { parsed[sec] = parsed[sec] || {}; for (const [k, v] of Object.entries(kv)) parsed[sec][k] = v.length === 0 ? [] : (k.startsWith('Exec') && !(parsed[sec][k] || []).length) ? v : (k.startsWith('Exec') ? v : v); }
      }
    }
    parsed.Unit = parsed.Unit || {};
    o.parsed = parsed;
    o.desc = (parsed.Unit.Description || [name])[0];
    o.sig = o.text.length + ':' + (node.mtime || 0) + ':' + o.dropins.length;
    return o;
  },

  /* ---------- enablement (symlinks) ---------- */
  wantsDirs(shell) {
    const dir = shell.fs.lookup('/etc/systemd/system');
    return dir ? Object.entries(dir.children).filter(([n, nd]) => nd.type === 'dir' && /\.(wants|requires)$/.test(n)).map(([n]) => '/etc/systemd/system/' + n) : [];
  },
  enabledLinks(shell, name) {
    const out = [];
    for (const d of this.wantsDirs(shell)) { const l = shell.fs.lookup(`${d}/${name}`, false); if (l) out.push(`${d}/${name}`); }
    // aliases / default.target style links directly in /etc/systemd/system
    return out;
  },
  fileState(shell, nameIn) {
    const inf = this.info(shell, nameIn);
    if (!inf.exists) return null;
    if (inf.masked) return 'masked';
    const inst = inf.parsed.Install;
    if (this.enabledLinks(shell, inf.name).length) return 'enabled';
    if (inf.path.startsWith('/etc/systemd/system') && inf.kind === 'service' && !inst) return 'static';
    if (!inst || (!(inst.WantedBy || []).length && !(inst.RequiredBy || []).length && !(inst.Alias || []).length)) return 'static';
    return 'disabled';
  },

  /* ---------- journal helper ---------- */
  log(shell, unit, msg, o = {}) {
    const ident = o.ident || 'systemd';
    return Journal.add(shell, { unit, ident, pid: o.pid === undefined ? (ident === 'systemd' ? 1 : shell.nextPid++) : o.pid, prio: o.prio === undefined ? 6 : o.prio, msg, facility: o.facility || 'daemon' });
  },

  /* ---------- who is listening where (used by ss / netstat / port checks) ---------- */
  listeners(shell) {
    const out = [];
    for (const [name, rt] of Object.entries(this.sd(shell).units)) {
      if (rt.active !== 'active' || !rt.ports) continue;
      for (const p of rt.ports) out.push({ ...p, unit: name, pid: rt.mainPid, comm: (Procs.get(shell, rt.mainPid) || {}).comm || name, user: (Procs.get(shell, rt.mainPid) || {}).user || 'root' });
    }
    for (const l of (shell.sys.extraListeners || [])) out.push(l);
    return out;
  },
  portHolder(shell, port, exceptUnit) { return this.listeners(shell).find(l => l.port === port && l.unit !== exceptUnit) || null; },

  /* ---------- running things as a user (used for ExecStart of oneshots, at, cron) ---------- */
  async runAs(shell, user, line, o = {}) {
    const snap = shell._snapshot();
    const saved = { user: shell.user, hook: shell.onCommandExecuted, umask: shell.umask, vumask: VFS.umask, frames: shell.stdinFrames, lastExit: shell.lastExit, sudoTs: shell.sudoTs, sudoUser: shell.sudoUser, scriptDepth: shell.scriptDepth };
    let buf = '';
    const sink = (s) => { buf += Shell.stripColor(s); };
    shell.onCommandExecuted = null;
    shell.becomeUser(user);
    shell.cwd = o.cwd || '/';
    shell.umask = o.umask === undefined ? 0o022 : o.umask; VFS.umask = shell.umask;
    shell.stdinFrames = [];
    shell.outSinks.push(sink); shell.errSinks.push(sink);
    let code = 0;
    try { code = await shell._execSource(line, { ctrl: shell.newCtrl(), pid: shell.nextPid++ }); }
    catch (e) { code = (e && e.code) || 1; if (!(e instanceof ShellCF)) buf += String(e && e.message) + '\n'; }
    finally {
      shell.outSinks.pop(); shell.errSinks.pop();
      shell.stdinFrames = saved.frames;
      shell._restore(snap);
      shell.user = saved.user; shell.onCommandExecuted = saved.hook; shell.umask = saved.umask; VFS.umask = saved.vumask;
      shell.sudoTs = saved.sudoTs; shell.sudoUser = saved.sudoUser; shell.scriptDepth = saved.scriptDepth;
      shell.lastExit = saved.lastExit;
    }
    return { out: buf, code: typeof code === 'number' ? code : 0 };
  },

  /* ---------- starting / stopping ---------- */
  spawnDaemon(shell, name, inf, def, boot) {
    const rt = this.rt(shell, name);
    const sd = this.sd(shell);
    const pid = () => (boot ? { pid: (sd.sysPid = (sd.sysPid || 660) + 7) } : {});
    const main = Procs.spawn(shell, { ...pid(), user: def.user || 'root', comm: def.comm, args: def.args, ppid: 1, unit: name, handleHup: def.handleHup !== false, cputime: 0, mem: def.mem || 0.2, vsz: def.vsz, rss: def.rss });
    rt.mainPid = main.pid; rt.pids = [main.pid];
    for (const ch of (def.children || [])) { const c = Procs.spawn(shell, { ...pid(), user: ch.user || def.user || 'root', comm: ch.comm || def.comm, args: ch.args || def.args, ppid: main.pid, unit: name, mem: 0.1 }); rt.pids.push(c.pid); }
    rt.ports = ((def.dynPorts && def.dynPorts(shell)) || def.ports || []).map(p => ({ proto: p.proto || 'tcp', addr: p.addr || '0.0.0.0', port: p.port, v6only: !!p.v6only }));
    return main;
  },

  fail(shell, name, inf, result, msgs) {
    const rt = this.rt(shell, name);
    rt.active = 'failed'; rt.sub = 'failed'; rt.result = result; rt.since = Clock.now(shell); rt.mainPid = 0; rt.pids = []; rt.ports = null;
    for (const m of (msgs || [])) this.log(shell, name, m.msg, m);
    this.log(shell, name, `${name}: Failed with result '${result}'.`, { prio: 3 });
    this.log(shell, name, `Failed to start ${inf.desc}.`, { prio: 3 });
    return { err: `Job for ${name} failed because ${result === 'signal' ? 'a fatal signal was delivered to the control process' : 'the control process exited with error code'}.\nSee "systemctl status ${name}" and "journalctl -xeu ${name}" for details.`, code: 1 };
  },

  parseExec(line) {
    let l = String(line).trim(), ignore = false;
    while (/^[-@+!:]/.test(l)) { if (l[0] === '-') ignore = true; l = l.slice(1); }
    return { cmd: l, ignore };
  },

  looksLong(content) { return /\bwhile\b|\buntil\b|sleep\s+(infinity|\d{3,})|tail\s+-f|\bnc\b|http\.server|\bexec\b|\bfor\s*\(\(|inotifywait/.test(content || ''); },

  async startUnit(shell, nameIn, o = {}) {
    const inf = this.info(shell, nameIn);
    const name = inf.name;
    if (!inf.exists) return { err: `Unit ${name} not found.`, code: 5 };
    if (inf.masked) return { err: `Unit ${name} is masked.`, code: 1 };
    const rt = this.rt(shell, name);
    const sd = this.sd(shell);
    sd.loaded[name] = sd.loaded[name] || inf.sig;
    if (rt.active === 'active' && !o.force) return { ok: true, already: true };
    const now = Clock.now(shell);
    const U = inf.parsed.Unit, S = inf.parsed.Service || {};
    // dependencies
    for (const dep of [...(U.Requires || []), ...(U.Wants || [])].join(' ').split(/\s+/).filter(Boolean)) {
      const di = this.info(shell, dep);
      if (di.exists && !di.masked && this.rt(shell, di.name).active !== 'active' && !/target$/.test(di.name)) await this.startUnit(shell, di.name);
    }
    if (inf.kind === 'target') { rt.active = 'active'; rt.sub = 'active'; rt.since = now; return { ok: true }; }
    if (inf.kind === 'timer') {
      const trg = (inf.parsed.Timer || {});
      if (!trg.OnCalendar && !trg.OnBootSec && !trg.OnStartupSec && !trg.OnActiveSec && !trg.OnUnitActiveSec && !trg.OnUnitInactiveSec) {
        this.log(shell, name, `${name}: Timer unit lacks value setting. Refusing.`, { prio: 4 });
        rt.active = 'failed'; rt.sub = 'failed'; rt.result = 'resources';
        return { err: `Job for ${name} failed.\nSee "systemctl status ${name}" and "journalctl -xeu ${name}" for details.`, code: 1 };
      }
      rt.active = 'active'; rt.sub = 'waiting'; rt.since = now; rt.activatedAt = now; rt.lastTrigger = rt.lastTrigger || undefined;
      rt.nextFire = this.timerNext(shell, name);
      this.log(shell, name, `Started ${inf.desc}.`);
      return { ok: true };
    }
    if (inf.kind === 'socket') { rt.active = 'active'; rt.sub = 'listening'; rt.since = now; return { ok: true }; }
    if (inf.kind !== 'service') { rt.active = 'active'; rt.sub = 'running'; rt.since = now; return { ok: true }; }

    // ----- services -----
    const def = inf.def && inf.def.daemon;
    for (const cond of (U.ConditionPathExists || [])) {
      const neg = cond.startsWith('!'); const path = cond.replace(/^!/, '');
      const exists = !!shell.fs.lookup(path);
      if (neg ? exists : !exists) { rt.active = 'inactive'; rt.sub = 'dead'; rt.condFail = { text: `ConditionPathExists=${cond} was not met`, at: now }; return { ok: true, skipped: true }; }
    }
    rt.condFail = null;
    this.log(shell, name, `Starting ${inf.desc}...`);
    const type = (S.Type || ['simple'])[0];
    const user = (S.User || [def && def.user || 'root'])[0];
    if (def) {
      if (def.check) {
        const problem = def.check(shell, this);
        if (problem) return this.fail(shell, name, inf, 'exit-code', problem.map(m => (typeof m === 'string' ? { msg: m, ident: def.comm, prio: 3 } : m)).concat([{ msg: `${name}: Control process exited, code=exited, status=${def.failStatus || 1}/FAILURE`, prio: 3 }]));
      }
      for (const p of ((def.dynPorts && def.dynPorts(shell)) || def.ports || [])) {
        const holder = this.portHolder(shell, p.port, name);
        if (holder) return this.fail(shell, name, inf, 'exit-code', [{ msg: (def.bindError ? def.bindError(p) : `bind() to 0.0.0.0:${p.port} failed (98: Address already in use)`), ident: def.comm, prio: 3 }, { msg: `${name}: Main process exited, code=exited, status=1/FAILURE`, prio: 3 }]);
      }
      if (type === 'oneshot') {
        rt.active = 'active'; rt.sub = (S.RemainAfterExit || ['no'])[0] === 'yes' ? 'exited' : 'dead'; if (rt.sub === 'dead') rt.active = 'inactive';
        rt.since = now; rt.mainPid = 0; rt.result = 'success';
      } else {
        const main = this.spawnDaemon(shell, name, inf, def);
        rt.active = 'active'; rt.sub = 'running'; rt.since = now; rt.result = 'success'; rt.exitStatus = null;
        rt.startedPid = main.pid;
      }
      for (const m of (def.startLog || [])) this.log(shell, name, m, { ident: def.comm, pid: rt.mainPid || null });
      this.log(shell, name, type === 'oneshot' ? `Finished ${inf.desc}.` : `Started ${inf.desc}.`);
      if (def.onStart) def.onStart(shell, this);
      return { ok: true };
    }

    // services shipped with the system whose real work is not simulated (apt-daily, fstrim, logrotate …)
    if (this.isStub(name)) {
      rt.active = 'inactive'; rt.sub = 'dead'; rt.since = now; rt.lastRun = now; rt.result = 'success'; rt.exitStatus = '0/SUCCESS';
      this.log(shell, name, `Finished ${inf.desc}.`);
      return { ok: true };
    }
    // user-defined unit: really run ExecStart
    const execs = S.ExecStart || [];
    if (!execs.length) {
      this.log(shell, name, `${name}: Service has no ExecStart=, ExecStop=, or SuccessAction=. Refusing.`, { prio: 3 });
      rt.active = 'failed'; rt.sub = 'failed'; rt.result = 'resources'; rt.since = now;
      return { err: `Failed to start ${name}: Unit ${name} has a bad unit file setting.\nSee system logs and 'systemctl status ${name}' for details.`, code: 1 };
    }
    const runLines = [...(S.ExecStartPre || []).map(l => ({ l, pre: true })), ...execs.map(l => ({ l }))];
    const main = this.parseExec(execs[0]);
    const execPath = main.cmd.split(/\s+/)[0];
    const resolvable = execPath.includes('/') ? !!shell.fs.lookup(execPath) : (window.Commands[execPath] || (shell.env.PATH || '').split(':').some(d => shell.fs.lookup(d + '/' + execPath)));
    const scriptNode = execPath.includes('/') ? shell.fs.lookup(execPath) : null;
    const longRunning = type !== 'oneshot' && (type === 'forking' || this.looksLong(scriptNode && scriptNode.content) || /\b(sleep|tail|nc|python3? -m http\.server|yes)\b/.test(main.cmd) && !/^\s*sleep\s+\d{1,2}\s*$/.test(main.cmd) || (!scriptNode && !window.Commands[execPath] && resolvable));
    if (!resolvable) {
      this.log(shell, name, `${name}: Failed to locate executable ${execPath}: No such file or directory`, { prio: 3 });
      this.log(shell, name, `${name}: Failed at step EXEC spawning ${execPath}: No such file or directory`, { prio: 3, ident: 'systemd' });
      const r = this.fail(shell, name, inf, 'exit-code', [{ msg: `${name}: Main process exited, code=exited, status=203/EXEC`, prio: 3 }]);
      rt.exitStatus = '203/EXEC';
      return r;
    }
    if (scriptNode && scriptNode.type === 'file' && !(scriptNode.mode & 0o111)) {
      this.log(shell, name, `${name}: Failed at step EXEC spawning ${execPath}: Permission denied`, { prio: 3 });
      const r = this.fail(shell, name, inf, 'exit-code', [{ msg: `${name}: Main process exited, code=exited, status=203/EXEC`, prio: 3 }]);
      rt.exitStatus = '203/EXEC';
      return r;
    }
    if (longRunning) {
      const proc = Procs.spawn(shell, { user, comm: execPath.split('/').pop(), args: main.cmd, ppid: 1, unit: name, mem: 0.1, restart: /^(always|on-failure)$/.test((S.Restart || [''])[0]) });
      rt.mainPid = proc.pid; rt.pids = [proc.pid]; rt.active = 'active'; rt.sub = 'running'; rt.since = now; rt.result = 'success'; rt.exitStatus = null;
      this.log(shell, name, `Started ${inf.desc}.`);
      return { ok: true };
    }
    // short-lived: run it now and record the outcome (oneshot, or a simple service that exits right away)
    let lastCode = 0;
    rt.exec = [];
    for (const r of runLines) {
      const ex = this.parseExec(r.l);
      const res = await this.runAs(shell, user, ex.cmd, { cwd: (S.WorkingDirectory || ['/'])[0] });
      for (const ln of res.out.split('\n').filter(Boolean)) this.log(shell, name, ln, { ident: ex.cmd.split(/\s+/)[0].split('/').pop(), pid: shell.nextPid++ });
      rt.exec.push({ kind: r.pre ? 'ExecStartPre' : 'ExecStart', cmd: ex.cmd, pid: shell.nextPid - 1, code: res.code });
      lastCode = res.code;
      if (res.code !== 0 && !ex.ignore) {
        rt.exitStatus = `${res.code}/FAILURE`;
        const f = this.fail(shell, name, inf, 'exit-code', [{ msg: `${name}: Main process exited, code=exited, status=${res.code}/FAILURE`, prio: 3 }]);
        return f;
      }
    }
    rt.since = now; rt.result = 'success'; rt.mainPid = 0; rt.exitStatus = '0/SUCCESS';
    const remain = (S.RemainAfterExit || ['no'])[0] === 'yes';
    rt.active = remain ? 'active' : 'inactive'; rt.sub = remain ? 'exited' : 'dead';
    rt.lastRun = now;
    this.log(shell, name, `${name}: Deactivated successfully.`);
    this.log(shell, name, type === 'oneshot' ? `Finished ${inf.desc}.` : `Started ${inf.desc}.`);
    return { ok: true };
  },

  stopUnit(shell, nameIn) {
    const inf = this.info(shell, nameIn);
    const name = inf.name;
    if (!inf.exists) return { err: `Unit ${name} not loaded.`, code: 5 };
    const rt = this.rt(shell, name);
    if (rt.active !== 'active' && rt.active !== 'failed') return { ok: true };
    if (rt.active === 'failed') { return { ok: true }; }
    this.log(shell, name, `Stopping ${inf.desc}...`);
    for (const pid of [...rt.pids].reverse()) { const p = Procs.get(shell, pid); if (p) Procs.remove(shell, pid); }
    if (inf.def && inf.def.daemon && inf.def.daemon.onStop) inf.def.daemon.onStop(shell);
    if (inf.def && inf.def.daemon && inf.def.daemon.stopLog) this.log(shell, name, inf.def.daemon.stopLog, { ident: inf.def.daemon.comm, pid: rt.mainPid });
    rt.active = 'inactive'; rt.sub = 'dead'; rt.mainPid = 0; rt.pids = []; rt.ports = null; rt.since = Clock.now(shell); rt.result = 'success';
    if (inf.kind === 'service') this.log(shell, name, `${name}: Deactivated successfully.`);
    this.log(shell, name, `Stopped ${inf.desc}.`);
    return { ok: true };
  },

  /* called by Procs.signal when a unit's process was killed */
  onProcessDied(shell, p, sigName) {
    const name = p.unit;
    const rt = this.rt(shell, name);
    const inf = this.info(shell, name);
    rt.pids = rt.pids.filter(x => x !== p.pid);
    if (p.pid !== rt.mainPid) return;
    for (const pid of rt.pids) Procs.remove(shell, pid);        // children go with the master
    rt.pids = []; rt.ports = null;
    const S = inf.parsed.Service || {};
    const restart = (S.Restart || [inf.def && inf.def.daemon && inf.def.daemon.restart || 'no'])[0];
    const handlesTerm = !!(inf.def && inf.def.daemon);
    const clean = handlesTerm && (sigName === 'TERM' || sigName === 'INT' || sigName === 'HUP');
    rt.mainPid = 0;
    if (clean) {
      this.log(shell, name, `Received signal ${SIGNALS[sigName]}; terminating.`, { ident: inf.def.daemon.comm, pid: p.pid });
      rt.active = 'inactive'; rt.sub = 'dead'; rt.result = 'success'; rt.since = Clock.now(shell);
      this.log(shell, name, `${name}: Deactivated successfully.`); this.log(shell, name, `Stopped ${inf.desc}.`);
      return;
    }
    rt.active = 'failed'; rt.sub = 'failed'; rt.result = 'signal'; rt.since = Clock.now(shell); rt.exitStatus = `${sigName}`;
    this.log(shell, name, `${name}: Main process exited, code=killed, status=${SIGNALS[sigName]}/${sigName}`, { prio: 4 });
    this.log(shell, name, `${name}: Failed with result 'signal'.`, { prio: 4 });
    if (restart === 'always' || restart === 'on-failure' || restart === 'on-abnormal' || restart === 'on-abort') {
      rt.restarts++;
      const sd = this.sd(shell);
      clearTimeout(sd.restartHandles[name]);
      sd.restartHandles[name] = setTimeout(async () => {
        this.log(shell, name, `${name}: Scheduled restart job, restart counter is at ${rt.restarts}.`);
        const keep = rt.restarts;
        rt.active = 'inactive'; rt.sub = 'dead';
        await this.startUnit(shell, name);
        rt.restarts = keep;
      }, 100);
    }
  },

  onSignalHup(shell, p) {
    const inf = p.unit ? this.info(shell, p.unit) : null;
    const d = inf && inf.def && inf.def.daemon;
    if (d && d.hupLog) this.log(shell, p.unit, d.hupLog, { ident: d.comm, pid: p.pid });
    if (d && d.onHup) d.onHup(shell);
  },

  async daemonReload(shell) {
    const sd = this.sd(shell);
    sd.reloads++;
    for (const n of this.allUnitNames(shell)) { const inf = this.info(shell, n); sd.loaded[n] = inf.sig; }
    this.log(shell, null, 'Reloading.', { ident: 'systemd', pid: 1 });
  },
  changedOnDisk(shell, name) {
    const sd = this.sd(shell);
    const inf = this.info(shell, name);
    return !!(sd.loaded[inf.name] && inf.sig && sd.loaded[inf.name] !== inf.sig);
  },

  /* ---------- enable / disable / mask ---------- */
  enable(shell, nameIn) {
    const inf = this.info(shell, nameIn);
    if (!inf.exists) return { err: `Failed to enable unit: Unit file ${this.normName(nameIn)} does not exist.`, code: 1 };
    if (inf.masked) return { err: `Failed to enable unit: Unit file ${inf.path} is masked.`, code: 1 };
    const inst = inf.parsed.Install;
    const targets = inst ? [...(inst.WantedBy || []).join(' ').split(/\s+/), ...(inst.RequiredBy || []).join(' ').split(/\s+/)].filter(Boolean) : [];
    if (!inst || !targets.length) {
      if (inst && (inst.Alias || []).length) return { out: '', code: 0 };
      return { err: `The unit files have no installation config (WantedBy=, RequiredBy=, Also=,\nAlias= settings in the [Install] section, and DefaultInstance= for template\nunits). This means they are not meant to be enabled using systemctl.\n\nPossible reasons for having this kind of units are:\n• A unit may be statically enabled by being symlinked from another unit's\n  .wants/ or .requires/ directory.\n• A unit's purpose may be to act as a helper for some other unit which has\n  a requirement dependency on it.\n• A unit may be started when needed via activation (socket, path, timer,\n  D-Bus, udev, scripted systemctl call, ...).\n• In case of template units, the unit is meant to be enabled with some\n  instance name specified.`, code: inf.kind === 'service' || inf.kind === 'timer' ? 0 : 0, warn: true };
    }
    let out = '';
    for (const t of targets) {
      const dir = `/etc/systemd/system/${t}.wants`;
      if (!shell.fs.lookup(dir)) shell.fs.mkdir(dir, { owner: 'root', group: 'root', mode: 0o755 });
      const link = `${dir}/${inf.name}`;
      if (shell.fs.lookup(link, false)) continue;
      shell.fs.symlink(link, inf.path, { owner: 'root', group: 'root', mode: 0o777 });
      out += `Created symlink ${link} → ${inf.path}.\n`;
    }
    return { out, code: 0 };
  },
  disable(shell, nameIn) {
    const inf = this.info(shell, nameIn);
    if (!inf.exists) return { err: `Failed to disable unit: Unit file ${this.normName(nameIn)} does not exist.`, code: 1 };
    let out = '';
    for (const l of this.enabledLinks(shell, inf.name)) { shell.fs.remove(l); out += `Removed ${l}.\n`; }
    return { out, code: 0 };
  },
  mask(shell, nameIn) {
    const name = this.resolve(shell, nameIn);
    const link = `/etc/systemd/system/${name}`;
    const existing = shell.fs.lookup(link, false);
    if (existing && existing.type === 'link' && existing.target === '/dev/null') return { out: '', code: 0 };
    if (existing) return { err: `Failed to mask unit: File ${link} already exists and is a regular file.`, code: 1 };
    if (!this.fileFor(shell, name)) return { err: `Failed to mask unit: Unit file ${name} does not exist.`, code: 1 };
    shell.fs.symlink(link, '/dev/null', { owner: 'root', group: 'root', mode: 0o777 });
    return { out: `Created symlink ${link} → /dev/null.\n`, code: 0 };
  },
  unmask(shell, nameIn) {
    const name = this.resolve(shell, nameIn);
    const link = `/etc/systemd/system/${name}`;
    const existing = shell.fs.lookup(link, false);
    if (existing && existing.type === 'link' && existing.target === '/dev/null') { shell.fs.remove(link); return { out: `Removed ${link}.\n`, code: 0 }; }
    return { out: '', code: 0 };
  },

  /* ---------- time helpers ---------- */
  stamp(shell, ms) { return Clock.format('%a %Y-%m-%d %H:%M:%S %Z', ms, Clock.tz(shell)); },
  ago(ms) {
    const s = Math.max(0, Math.round(ms / 1000));
    if (s < 60) return `${s}s`;
    if (s < 3600) return `${Math.floor(s / 60)}min${s % 60 ? ' ' + (s % 60) + 's' : ''}`;
    if (s < 86400) return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}min`;
    const d = Math.floor(s / 86400);
    return `${d} day${d > 1 ? 's' : ''} ${Math.floor((s % 86400) / 3600)}h`;
  },
  left(ms) {
    const s = Math.max(0, Math.round(ms / 1000));
    if (s < 60) return `${s}s`;
    if (s < 3600) return `${Math.floor(s / 60)}min ${s % 60}s`.replace(/ 0s$/, '');
    if (s < 86400) return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}min`;
    const d = Math.floor(s / 86400);
    return `${d} day${d > 1 ? 's' : ''} ${Math.floor((s % 86400) / 3600)}h`;
  },

  /* next time a timer unit fires (ms) or null */
  timerNext(shell, name) {
    const inf = this.info(shell, name);
    const T = inf.parsed.Timer || {};
    const rt = this.rt(shell, name);
    const now = Clock.now(shell);
    const cands = [];
    const tz = Clock.tz(shell);
    for (const spec of (T.OnCalendar || [])) { try { const n = Cal.next(Cal.parse(spec), now, tz); if (n) cands.push(n); } catch (e) { /* invalid spec */ } }
    const dur = (s) => { const m = String(s).match(/(\d+(?:\.\d+)?)\s*(us|ms|s|sec|second|seconds|m|min|minute|minutes|h|hr|hour|hours|d|day|days|w|week|weeks)?/g); if (!m) return null; let t = 0; for (const part of m) { const mm = /(\d+(?:\.\d+)?)\s*([a-z]*)/.exec(part); const mult = { '': 1, us: 0.000001, ms: 0.001, s: 1, sec: 1, second: 1, seconds: 1, m: 60, min: 60, minute: 60, minutes: 60, h: 3600, hr: 3600, hour: 3600, hours: 3600, d: 86400, day: 86400, days: 86400, w: 604800, week: 604800, weeks: 604800 }[mm[2]]; if (mult === undefined) return null; t += parseFloat(mm[1]) * mult; } return t * 1000; };
    const bootDurs = (T.OnBootSec || []).concat(T.OnStartupSec || []).map(dur).filter(x => x !== null);
    const base = rt.lastTrigger || (bootDurs.length ? shell.sys.bootTime + Math.min(...bootDurs) : (rt.activatedAt || now));
    if (!rt.lastTrigger) for (const d of bootDurs) { const at = shell.sys.bootTime + d; if (at > now) cands.push(at); }
    if (!rt.lastTrigger && rt.activatedAt) for (const s of (T.OnActiveSec || [])) { const d = dur(s); if (d !== null) cands.push(rt.activatedAt + d); }
    for (const s of (T.OnUnitActiveSec || []).concat(T.OnUnitInactiveSec || [])) { const d = dur(s); if (d !== null) cands.push(Math.max(base + d, now + 1000)); }
    return cands.length ? Math.min(...cands) : null;
  },
  timerTarget(shell, name) {
    const inf = this.info(shell, name);
    return ((inf.parsed.Timer || {}).Unit || [name.replace(/\.timer$/, '.service')])[0];
  },
};
window.Systemd = Systemd;

/* ============================ vendor units ============================ */
(function () {
  const svc = (o) => {
    const L = ['[Unit]', `Description=${o.desc}`];
    if (o.docs) L.push(`Documentation=${o.docs.join(' ')}`);
    if (o.after) L.push(`After=${o.after}`);
    if (o.cond) L.push(`ConditionPathExists=${o.cond}`);
    if (o.unitExtra) L.push(...o.unitExtra);
    L.push('', '[Service]');
    if (o.env) L.push(`EnvironmentFile=${o.env}`);
    for (const p of (o.pre || [])) L.push(`ExecStartPre=${p}`);
    L.push(`ExecStart=${o.exec}`);
    if (o.reload) L.push(`ExecReload=${o.reload}`);
    if (o.stop) L.push(`ExecStop=${o.stop}`);
    if (o.pidfile) L.push(`PIDFile=${o.pidfile}`);
    L.push(`Type=${o.type || 'simple'}`);
    if (o.restart) L.push(`Restart=${o.restart}`);
    if (o.remain) L.push('RemainAfterExit=yes');
    if (o.user) L.push(`User=${o.user}`);
    if (o.svcExtra) L.push(...o.svcExtra);
    if (o.wantedBy !== null) L.push('', '[Install]', `WantedBy=${o.wantedBy || 'multi-user.target'}`);
    if (o.alias) L.push(`Alias=${o.alias}`);
    return L.join('\n') + '\n';
  };
  const timer = (desc, cal, svcName, extra = []) => ({ desc, text: `[Unit]\nDescription=${desc}\n\n[Timer]\n${cal.map(c => 'OnCalendar=' + c).join('\n')}\n${extra.join('\n')}${extra.length ? '\n' : ''}\n[Install]\nWantedBy=timers.target\n` });
  const V = window.SYSTEMD_VENDOR;
  const add = (o) => V.push(o);

  add({ name: 'ssh.service', desc: 'OpenBSD Secure Shell server', enabled: true, active: true, preset: 'enabled',
    text: svc({ desc: 'OpenBSD Secure Shell server', docs: ['man:sshd(8)', 'man:sshd_config(5)'], after: 'network.target auditd.service', cond: '!/etc/ssh/sshd_not_to_be_run', env: '-/etc/default/ssh', pre: ['/usr/sbin/sshd -t'], exec: '/usr/sbin/sshd -D $SSHD_OPTS', reload: '/usr/sbin/sshd -t\nExecReload=/bin/kill -HUP $MAINPID', type: 'notify', restart: 'on-failure', alias: 'sshd.service', svcExtra: ['RestartPreventExitStatus=255', 'KillMode=process', 'RuntimeDirectory=sshd', 'RuntimeDirectoryMode=0755'] }),
    daemon: { comm: 'sshd', args: 'sshd: /usr/sbin/sshd -D [listener] 0 of 10-100 startups', user: 'root', ports: [{ port: 22 }, { port: 22, addr: '::', proto: 'tcp6', v6only: true }], mem: 0.2, restart: 'on-failure',
      startLog: ['Server listening on 0.0.0.0 port 22.', 'Server listening on :: port 22.'], hupLog: 'Received SIGHUP; restarting.', stopLog: 'Received signal 15; terminating.',
      bindError: (p) => `error: Bind to port ${p.port} on 0.0.0.0 failed: Address already in use.`,
      check: (sh) => { const sf = sh.fs.lookup('/etc/ssh/sshd_config'); const bad = sf && sf.content.split('\n').map((l, i) => ({ l: l.trim(), i: i + 1 })).find(x => x.l && !x.l.startsWith('#') && window.SSHD_CHECK && SSHD_CHECK(x.l)); return bad ? [`/etc/ssh/sshd_config line ${bad.i}: ${window.SSHD_CHECK(bad.l)}`, '/etc/ssh/sshd_config: terminating, 1 bad configuration options'] : null; } } });
  add({ name: 'cron.service', desc: 'Regular background program processing daemon', enabled: true, active: true, preset: 'enabled',
    text: svc({ desc: 'Regular background program processing daemon', docs: ['man:cron(8)'], env: '-/etc/default/cron', exec: '/usr/sbin/cron -f -P', restart: 'on-failure', svcExtra: ['IgnoreSIGPIPE=false', 'KillMode=process', 'SyslogFacility=cron'] }),
    daemon: { comm: 'cron', args: '/usr/sbin/cron -f -P', user: 'root', restart: 'on-failure', startLog: ['(CRON) INFO (pidfile fd = 3)', '(CRON) INFO (Running @reboot jobs)'], vsz: 6692, rss: 2900, mem: 0.1 } });
  add({ name: 'rsyslog.service', desc: 'System Logging Service', enabled: true, active: true, preset: 'enabled',
    text: svc({ desc: 'System Logging Service', docs: ['man:rsyslogd(8)', 'man:rsyslog.conf(5)', 'https://www.rsyslog.com/doc/'], unitExtra: ['Requires=syslog.socket'], exec: '/usr/sbin/rsyslogd -n -iNONE', type: 'notify', restart: 'on-failure', alias: 'syslog.service', svcExtra: ['StandardOutput=null'] }),
    daemon: { comm: 'rsyslogd', args: '/usr/sbin/rsyslogd -n -iNONE', user: 'syslog', restart: 'on-failure', hupLog: 'rsyslogd was HUPed', startLog: ['[origin software="rsyslogd" swVersion="8.2112.0" x-pid="PID" x-info="https://www.rsyslog.com"] start'] } });
  add({ name: 'systemd-timesyncd.service', desc: 'Network Time Synchronization', enabled: true, active: true, preset: 'enabled',
    text: svc({ desc: 'Network Time Synchronization', docs: ['man:systemd-timesyncd.service(8)'], unitExtra: ['ConditionCapability=CAP_SYS_TIME', 'ConditionVirtualization=!container'], exec: '!!/lib/systemd/systemd-timesyncd', type: 'notify', restart: 'always', wantedBy: 'sysinit.target', alias: 'dbus-org.freedesktop.timesync1.service' }),
    daemon: { comm: 'systemd-timesyn', args: '/lib/systemd/systemd-timesyncd', user: 'systemd-timesync', restart: 'always' } });
  add({ name: 'systemd-journald.service', desc: 'Journal Service', enabled: 'static', active: true, preset: 'static',
    text: svc({ desc: 'Journal Service', docs: ['man:systemd-journald.service(8)', 'man:journald.conf(5)'], exec: '/lib/systemd/systemd-journald', type: 'notify', restart: 'always', wantedBy: null }),
    daemon: { comm: 'systemd-journal', args: '/lib/systemd/systemd-journald', user: 'root', restart: 'always' } });
  add({ name: 'systemd-logind.service', desc: 'User Login Management', enabled: 'static', active: true, preset: 'static',
    text: svc({ desc: 'User Login Management', docs: ['man:sd-login(3)', 'man:systemd-logind.service(8)', 'man:logind.conf(5)'], exec: '/lib/systemd/systemd-logind', type: 'notify', restart: 'always', wantedBy: null }),
    daemon: { comm: 'systemd-logind', args: '/lib/systemd/systemd-logind', user: 'root', restart: 'always' } });
  add({ name: 'ufw.service', desc: 'Uncomplicated firewall', enabled: true, active: true, preset: 'enabled', exited: true,
    text: svc({ desc: 'Uncomplicated firewall', docs: ['man:ufw(8)'], unitExtra: ['DefaultDependencies=no', 'Before=network.target'], exec: '/lib/ufw/ufw-init start quiet', stop: '/lib/ufw/ufw-init stop', type: 'oneshot', remain: true }),
    daemon: { comm: 'ufw-init', args: '/lib/ufw/ufw-init start quiet' } });
  add({ name: 'apparmor.service', desc: 'Load AppArmor profiles', enabled: true, active: true, preset: 'enabled', exited: true,
    text: svc({ desc: 'Load AppArmor profiles', docs: ['man:apparmor(7)', 'https://gitlab.com/apparmor/apparmor/wikis/home/'], exec: '/lib/apparmor/apparmor.systemd reload', reload: '/lib/apparmor/apparmor.systemd reload', stop: '/lib/apparmor/apparmor.systemd teardown', type: 'oneshot', remain: true, wantedBy: 'sysinit.target' }),
    daemon: { comm: 'apparmor', args: '/lib/apparmor/apparmor.systemd reload' } });
  add({ name: 'atd.service', desc: 'Deferred execution scheduler', enabled: true, active: true, preset: 'enabled',
    text: svc({ desc: 'Deferred execution scheduler', docs: ['man:atd(8)'], after: 'remote-fs.target nss-user-lookup.target', exec: '/usr/sbin/atd -f $OPTS', restart: 'on-failure', env: '-/etc/default/atd', svcExtra: ['IgnoreSIGPIPE=false', 'KillMode=process'] }),
    daemon: { comm: 'atd', args: '/usr/sbin/atd -f', user: 'root', restart: 'on-failure', vsz: 8460, rss: 1700, mem: 0 } });
  add({ name: 'unattended-upgrades.service', desc: 'Unattended Upgrades Shutdown', enabled: true, active: true, preset: 'enabled',
    text: svc({ desc: 'Unattended Upgrades Shutdown', docs: ['man:unattended-upgrade(8)'], after: 'local-fs.target', exec: '/usr/share/unattended-upgrades/unattended-upgrade-shutdown --wait-for-signal', type: 'simple' }),
    daemon: { comm: 'unattended-upgr', args: '/usr/bin/python3 /usr/share/unattended-upgrades/unattended-upgrade-shutdown --wait-for-signal', user: 'root' } });
  add({ name: 'apache2.service', desc: 'The Apache HTTP Server', enabled: false, active: false, preset: 'enabled',
    text: svc({ desc: 'The Apache HTTP Server', docs: ['https://httpd.apache.org/docs/2.4/'], after: 'network.target remote-fs.target nss-lookup.target', exec: '/usr/sbin/apachectl start', stop: '/usr/sbin/apachectl graceful-stop', reload: '/usr/sbin/apachectl graceful', type: 'forking', pidfile: '/run/apache2/apache2.pid', svcExtra: ['Environment=APACHE_STARTED_BY_SYSTEMD=true', 'PrivateTmp=true', 'Restart=on-abort'] }),
    daemon: { comm: 'apache2', args: '/usr/sbin/apache2 -k start', user: 'root', ports: [{ port: 80, addr: '::', proto: 'tcp6' }], restart: 'on-abort', failStatus: 1,
      children: [{ user: 'www-data' }, { user: 'www-data' }], bindError: (p) => `(98)Address already in use: AH00072: make_sock: could not bind to address [::]:${p.port}`,
      startLog: [] } });
  add({ name: 'nginx.service', desc: 'A high performance web server and a reverse proxy server', enabled: true, active: false, failed: true, preset: 'enabled',
    text: svc({ desc: 'A high performance web server and a reverse proxy server', docs: ['man:nginx(8)'], after: 'network-online.target remote-fs.target nss-lookup.target', unitExtra: ['Wants=network-online.target'], pre: ["/usr/sbin/nginx -t -q -g 'daemon on; master_process on;'"], exec: "/usr/sbin/nginx -g 'daemon on; master_process on;'", reload: "/usr/sbin/nginx -g 'daemon on; master_process on;' -s reload", type: 'forking', pidfile: '/run/nginx.pid', svcExtra: ['TimeoutStopSec=5', 'KillMode=mixed'] }),
    daemon: { comm: 'nginx', args: 'nginx: master process /usr/sbin/nginx -g daemon on; master_process on;', user: 'root', ports: [{ port: 8080 }], children: [{ user: 'www-data', args: 'nginx: worker process' }],
      check: (sh) => {
        const cfg = sh.fs.lookup('/etc/nginx/sites-enabled/default');
        const bad = cfg && cfg.type === 'file' && cfg.content.split('\n').map((l, i) => ({ l: l.trim(), i: i + 1 })).find(x => /^servr_name|^listn\b|^root[^ ]/.test(x.l));
        if (bad) return [{ msg: `[emerg] unknown directive "${bad.l.split(/\s+/)[0]}" in /etc/nginx/sites-enabled/default:${bad.i}`, ident: 'nginx', prio: 3 }, { msg: 'configuration file /etc/nginx/nginx.conf test failed', ident: 'nginx', prio: 3 }];
        return null;
      } } });
  add({ name: 'rsync.service', desc: 'fast remote file copy program daemon', enabled: false, active: false, preset: 'enabled',
    text: svc({ desc: 'fast remote file copy program daemon', docs: ['man:rsync(1)', 'man:rsyncd.conf(5)'], cond: '/etc/rsyncd.conf', after: 'network.target', exec: '/usr/bin/rsync --daemon --no-detach', svcExtra: ['RestartSec=1', 'ProtectSystem=full'], restart: 'on-failure' }),
    daemon: { comm: 'rsync', args: '/usr/bin/rsync --daemon --no-detach', user: 'root', ports: [{ port: 873 }], restart: 'on-failure' } });
  add({ name: 'dbus.service', desc: 'D-Bus System Message Bus', enabled: 'static', active: true, preset: 'static',
    text: svc({ desc: 'D-Bus System Message Bus', docs: ['man:dbus-daemon(1)'], after: 'dbus.socket', exec: '/usr/bin/dbus-daemon --system --address=systemd: --nofork --nopidfile --systemd-activation --syslog-only', reload: '/usr/bin/dbus-send --print-reply --system --type=method_call --dest=org.freedesktop.DBus / org.freedesktop.DBus.ReloadConfig', type: 'notify', wantedBy: null }),
    daemon: { comm: 'dbus-daemon', args: '@dbus-daemon --system --address=systemd: --nofork --nopidfile --systemd-activation --syslog-only', user: 'messagebus' } });
  add({ name: 'ModemManager.service', desc: 'Modem Manager', enabled: true, active: true, preset: 'enabled',
    text: svc({ desc: 'Modem Manager', after: 'polkit.service', exec: '/usr/sbin/ModemManager', type: 'dbus', restart: 'on-abort', svcExtra: ['BusName=org.freedesktop.ModemManager1'], alias: 'dbus-org.freedesktop.ModemManager1.service' }),
    daemon: { comm: 'ModemManager', args: '/usr/sbin/ModemManager', user: 'root', restart: 'on-abort', mem: 0.3, rss: 12000 } });
  add({ name: 'snapd.service', desc: 'Snap Daemon', enabled: true, active: true, preset: 'enabled',
    text: svc({ desc: 'Snap Daemon', after: 'snapd.socket', exec: '/usr/lib/snapd/snapd', type: 'notify', restart: 'always' }),
    daemon: { comm: 'snapd', args: '/usr/lib/snapd/snapd', user: 'root', restart: 'always', mem: 1.0, rss: 40000 } });
  add({ name: 'systemd-networkd.service', desc: 'Network Configuration', enabled: true, active: true, preset: 'enabled',
    text: svc({ desc: 'Network Configuration', docs: ['man:systemd-networkd.service(8)'], exec: '!!/lib/systemd/systemd-networkd', type: 'notify', restart: 'on-failure', wantedBy: 'multi-user.target' }),
    daemon: { comm: 'systemd-network', args: '/lib/systemd/systemd-networkd', user: 'systemd-network', restart: 'on-failure' } });
  add({ name: 'systemd-resolved.service', desc: 'Network Name Resolution', enabled: true, active: true, preset: 'enabled',
    text: svc({ desc: 'Network Name Resolution', docs: ['man:systemd-resolved.service(8)'], exec: '!!/lib/systemd/systemd-resolved', type: 'notify', restart: 'always', wantedBy: 'multi-user.target', alias: 'dbus-org.freedesktop.resolve1.service' }),
    daemon: { comm: 'systemd-resolve', args: '/lib/systemd/systemd-resolved', user: 'systemd-resolve', restart: 'always', ports: [{ port: 53, addr: '127.0.0.53' }] } });

  add({ name: 'apt-daily.timer', ...timer('Daily apt download activities', ['*-*-* 6,18:00'], 'apt-daily.service', ['RandomizedDelaySec=12h', 'Persistent=true']), enabled: true, active: true, preset: 'enabled', unit: 'apt-daily.service', svcText: svc({ desc: 'Daily apt download activities', exec: '/usr/lib/apt/apt.systemd.daily update', type: 'oneshot', wantedBy: null }) });
  add({ name: 'apt-daily-upgrade.timer', ...timer('Daily apt upgrade and clean activities', ['*-*-* 6:00'], 'apt-daily-upgrade.service', ['RandomizedDelaySec=60m', 'Persistent=true']), enabled: true, active: true, preset: 'enabled', unit: 'apt-daily-upgrade.service', svcText: svc({ desc: 'Daily apt upgrade and clean activities', exec: '/usr/lib/apt/apt.systemd.daily install', type: 'oneshot', wantedBy: null }) });
  add({ name: 'fstrim.timer', ...timer('Discard unused blocks once a week', ['weekly'], 'fstrim.service', ['AccuracySec=1h', 'Persistent=true']), enabled: true, active: true, preset: 'enabled', unit: 'fstrim.service', svcText: svc({ desc: 'Discard unused blocks on filesystems from /etc/fstab', exec: '/sbin/fstrim -A -v', type: 'oneshot', wantedBy: null }) });
  add({ name: 'logrotate.timer', ...timer('Daily rotation of log files', ['daily'], 'logrotate.service', ['AccuracySec=1h', 'Persistent=true']), enabled: true, active: true, preset: 'enabled', unit: 'logrotate.service', svcText: svc({ desc: 'Rotate log files', exec: '/usr/sbin/logrotate /etc/logrotate.conf', type: 'oneshot', wantedBy: null }) });
  add({ name: 'man-db.timer', ...timer('Daily man-db regeneration', ['daily'], 'man-db.service', ['AccuracySec=12h', 'Persistent=true']), enabled: true, active: true, preset: 'enabled', unit: 'man-db.service', svcText: svc({ desc: 'Daily man-db regeneration', exec: '/usr/bin/mandb --quiet', type: 'oneshot', wantedBy: null }) });
  add({ name: 'systemd-tmpfiles-clean.timer', desc: 'Daily Cleanup of Temporary Directories', enabled: 'static', active: true, preset: 'static',
    text: '[Unit]\nDescription=Daily Cleanup of Temporary Directories\nDocumentation=man:tmpfiles.d(5) man:systemd-tmpfiles(8)\n\n[Timer]\nOnBootSec=15min\nOnUnitActiveSec=1d\n', unit: 'systemd-tmpfiles-clean.service', svcText: svc({ desc: 'Cleanup of Temporary Directories', exec: 'systemd-tmpfiles --clean', type: 'oneshot', wantedBy: null }) });
  add({ name: 'e2scrub_all.timer', ...timer('Periodic ext4 Online Metadata Check for All Filesystems', ['Sun *-*-* 03:10:00'], 'e2scrub_all.service', ['Persistent=true']), enabled: true, active: true, preset: 'enabled', unit: 'e2scrub_all.service', svcText: svc({ desc: 'Online ext4 Metadata Check for All Filesystems', exec: '/usr/sbin/e2scrub_all', type: 'oneshot', wantedBy: null }) });
  add({ name: 'motd-news.timer', ...timer('Message of the Day', ['00,12:00'], 'motd-news.service', ['RandomizedDelaySec=12h', 'Persistent=true']), enabled: true, active: true, preset: 'enabled', unit: 'motd-news.service', svcText: svc({ desc: 'Message of the Day', exec: '/usr/lib/ubuntu-advantage/motd-news', type: 'oneshot', wantedBy: null }) });

  const tgt = (name, desc, extra) => add({ name, desc, enabled: 'static', active: true, preset: 'static', target: true, text: `[Unit]\nDescription=${desc}\n${extra || ''}` });
  tgt('basic.target', 'Basic System', 'Documentation=man:systemd.special(7)\nRequires=sysinit.target\nWants=sockets.target timers.target paths.target slices.target\nAfter=sysinit.target sockets.target paths.target slices.target\n');
  tgt('sysinit.target', 'System Initialization', 'Documentation=man:systemd.special(7)\nConflicts=emergency.service emergency.target\nWants=local-fs.target swap.target\nAfter=local-fs.target swap.target emergency.service emergency.target\n');
  tgt('network.target', 'Network', 'Documentation=man:systemd.special(7)\n');
  tgt('network-online.target', 'Network is Online', 'Documentation=man:systemd.special(7)\nAfter=network.target\n');
  tgt('multi-user.target', 'Multi-User System', 'Documentation=man:systemd.special(7)\nRequires=basic.target\nConflicts=rescue.service rescue.target\nAfter=basic.target rescue.service rescue.target\nAllowIsolate=yes\n');
  tgt('graphical.target', 'Graphical Interface', 'Documentation=man:systemd.special(7)\nRequires=multi-user.target\nWants=display-manager.service\nConflicts=rescue.service rescue.target\nAfter=multi-user.target rescue.service rescue.target display-manager.service\nAllowIsolate=yes\n');
  tgt('rescue.target', 'Rescue Mode', 'Documentation=man:systemd.special(7)\nRequires=sysinit.target rescue.service\nAfter=sysinit.target rescue.service\nAllowIsolate=yes\n');
  tgt('emergency.target', 'Emergency Mode', 'Documentation=man:systemd.special(7)\nRequires=emergency.service\nAfter=emergency.service\nAllowIsolate=yes\n');
  tgt('timers.target', 'Timer Units', 'Documentation=man:systemd.special(7)\n');
  tgt('sockets.target', 'Socket Units', 'Documentation=man:systemd.special(7)\n');
  tgt('paths.target', 'Path Units', 'Documentation=man:systemd.special(7)\n');
  tgt('local-fs.target', 'Local File Systems', 'Documentation=man:systemd.special(7)\n');
  tgt('remote-fs.target', 'Remote File Systems', 'Documentation=man:systemd.special(7)\n');
  tgt('swap.target', 'Swaps', 'Documentation=man:systemd.special(7)\n');
  tgt('getty.target', 'Login Prompts', 'Documentation=man:systemd.special(7)\n');
  tgt('nss-lookup.target', 'Host and Network Name Lookups', 'Documentation=man:systemd.special(7)\n');
  tgt('reboot.target', 'System Reboot', 'Documentation=man:systemd.special(7)\nAllowIsolate=yes\n');
  tgt('poweroff.target', 'System Power Off', 'Documentation=man:systemd.special(7)\nAllowIsolate=yes\n');
  tgt('shutdown.target', 'System Shutdown', 'Documentation=man:systemd.special(7)\n');
})();

/* ---- the vendor files go into the filesystem when the machine is built ---- */
window.FS_SEEDS = window.FS_SEEDS || [];
window.FS_SEEDS.push(function seedSystemd(fs, mk, mkfile) {
  const link = (path, target) => fs.symlink(path, target, { owner: 'root', group: 'root', mode: 0o777 });
  mk('/lib/systemd/system'); mk('/etc/systemd/system'); mk('/etc/systemd/system/multi-user.target.wants'); mk('/etc/systemd/system/timers.target.wants'); mk('/etc/systemd/system/sysinit.target.wants');
  mk('/run/systemd/system'); mk('/etc/tmpfiles.d'); mk('/usr/lib/tmpfiles.d');
  for (const v of window.SYSTEMD_VENDOR) {
    if (v.pkg && window.Pkg && !Pkg.defaultInstalled(v.pkg)) continue;
    mkfile(`/lib/systemd/system/${v.name}`, v.text, { mode: 0o644 });
    if (v.svcText) mkfile(`/lib/systemd/system/${v.unit}`, v.svcText, { mode: 0o644 });
    const inst = /WantedBy=([^\n]+)/.exec(v.text);
    if (v.enabled === true && inst) for (const t of inst[1].split(/\s+/)) {
      mk(`/etc/systemd/system/${t}.wants`);
      link(`/etc/systemd/system/${t}.wants/${v.name}`, `/lib/systemd/system/${v.name}`);
    }
  }
  // default target: a server boots to multi-user
  link('/etc/systemd/system/default.target', '/lib/systemd/system/multi-user.target');
  // a broken nginx site, so there is a real failed unit to investigate
  mk('/etc/nginx'); mk('/etc/nginx/sites-available'); mk('/etc/nginx/sites-enabled');
  mkfile('/etc/nginx/nginx.conf', 'user www-data;\nworker_processes auto;\npid /run/nginx.pid;\ninclude /etc/nginx/modules-enabled/*.conf;\n\nevents {\n\tworker_connections 768;\n}\n\nhttp {\n\tsendfile on;\n\tinclude /etc/nginx/mime.types;\n\tdefault_type application/octet-stream;\n\taccess_log /var/log/nginx/access.log;\n\terror_log /var/log/nginx/error.log;\n\tinclude /etc/nginx/sites-enabled/*;\n}\n', { mode: 0o644 });
  mkfile('/etc/nginx/sites-available/default', 'server {\n\tlisten 8080 default_server;\n\tservr_name _;\n\troot /var/www/html;\n\tindex index.html;\n\tlocation / {\n\t\ttry_files $uri $uri/ =404;\n\t}\n}\n', { mode: 0o644 });
  link('/etc/nginx/sites-enabled/default', '/etc/nginx/sites-available/default');
  mk('/var/www'); mk('/var/www/html'); mk('/var/log/nginx');
  mkfile('/var/www/html/index.html', '<!DOCTYPE html>\n<html>\n<head><title>Welcome</title></head>\n<body><h1>It works!</h1></body>\n</html>\n', { mode: 0o644 });
  mkfile('/usr/lib/tmpfiles.d/tmp.conf', '# Clear tmp directories separately, to make them easier to override\nq /tmp 1777 root root 10d\nq /var/tmp 1777 root root 30d\n', { mode: 0o644 });
  mkfile('/usr/lib/tmpfiles.d/var.conf', 'd /var/log 0755 root root -\nd /var/cache 0755 root root -\nd /var/lib 0755 root root -\nd /var/spool 0755 root root -\n', { mode: 0o644 });
});

/* ---- runtime state when the machine boots ---- */
window.SYS_INIT.push(function seedUnits(shell) {
  const sd = Systemd.sd(shell);
  const boot = shell.sys.bootTime;
  for (const v of window.SYSTEMD_VENDOR) {
    if (v.pkg && window.Pkg && !Pkg.defaultInstalled(v.pkg)) continue;
    const inf = Systemd.info(shell, v.name);
    sd.loaded[v.name] = inf.sig;
    if (v.svcText) { const si = Systemd.info(shell, v.unit); sd.loaded[v.unit] = si.sig; }
    const rt = Systemd.rt(shell, v.name);
    if (v.target) { rt.active = 'active'; rt.sub = 'active'; rt.since = boot + 12000; continue; }
    if (/\.timer$/.test(v.name)) { rt.active = v.active ? 'active' : 'inactive'; rt.sub = v.active ? 'waiting' : 'dead'; rt.since = boot + 12000; rt.activatedAt = boot + 12000; rt.nextFire = Systemd.timerNext(shell, v.name); continue; }
    if (v.failed) {
      rt.active = 'failed'; rt.sub = 'failed'; rt.result = 'exit-code'; rt.since = boot + 400000; rt.exitStatus = '1/FAILURE';
      continue;                     // its journal lines are seeded by journal.js
    }
    if (!v.active) continue;
    const d = v.daemon;
    const existing = Procs.list(shell).find(p => p.unit === v.name);
    rt.since = boot + ((existing ? (existing.start - boot) : 12000));
    rt.active = 'active'; rt.sub = v.exited ? 'exited' : 'running'; rt.result = 'success';
    if (v.exited) continue;
    if (existing) { rt.mainPid = existing.pid; rt.pids = Procs.list(shell).filter(p => p.unit === v.name).map(p => p.pid); }
    else Systemd.spawnDaemon(shell, v.name, Systemd.info(shell, v.name), d, true);
    rt.ports = (d.ports || []).map(p => ({ proto: p.proto || 'tcp', addr: p.addr || '0.0.0.0', port: p.port, v6only: !!p.v6only }));
  }
});
