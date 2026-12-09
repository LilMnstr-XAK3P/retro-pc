/* Processes: a real process table (system daemons, your shell, background jobs and anything a
   lab starts), plus ps top kill killall pgrep pkill pidof nice renice nohup uptime free and the
   checksum tools. `kill` obeys signals and ownership like Linux does. */
'use strict';

const SIGNALS = { HUP: 1, INT: 2, QUIT: 3, ILL: 4, TRAP: 5, ABRT: 6, BUS: 7, FPE: 8, KILL: 9, USR1: 10, SEGV: 11, USR2: 12, PIPE: 13, ALRM: 14, TERM: 15, STKFLT: 16, CHLD: 17, CONT: 18, STOP: 19, TSTP: 20, TTIN: 21, TTOU: 22 };
const SIGNAL_NAMES = Object.fromEntries(Object.entries(SIGNALS).map(([k, v]) => [v, k]));

const Procs = {
  table(shell) { return shell.sys.procs; },

  // o: { user, comm, args, ppid, tty, state, nice, cpu, mem, vsz, rss, start, unit, tag, ignoreTerm, handleHup, restart, pid }
  spawn(shell, o) {
    const pid = o.pid || shell.nextPid++;
    const p = {
      pid, ppid: o.ppid === undefined ? 1 : o.ppid, user: o.user || 'root', comm: o.comm, args: o.args || o.comm,
      tty: o.tty || '?', state: o.state || 'S', nice: o.nice || 0, cpu: o.cpu || 0, mem: o.mem === undefined ? 0.1 : o.mem,
      vsz: o.vsz || 12000 + (pid % 90) * 100, rss: o.rss || 3000 + (pid % 70) * 40, start: o.start || Clock.now(shell),
      cputime: o.cputime || 0, unit: o.unit || null, tag: o.tag || null, ignoreTerm: !!o.ignoreTerm, handleHup: !!o.handleHup, restart: !!o.restart,
      ctrl: o.ctrl || null, job: o.job || null,
    };
    shell.sys.procs.set(pid, p);
    return p;
  },
  remove(shell, pid) { shell.sys.procs.delete(pid); },
  removeTag(shell, tag) { for (const [pid, p] of [...shell.sys.procs]) if (p.tag === tag) shell.sys.procs.delete(pid); },
  list(shell) { return [...shell.sys.procs.values()].sort((a, b) => a.pid - b.pid); },
  get(shell, pid) { return shell.sys.procs.get(pid) || null; },

  // what ps shows in the S column
  stateOf(p) { return p.job ? (p.job.status === 'Stopped' ? 'T' : (p.baseState || 'S')) : p.state; },

  // deliver a signal; returns { ok, err, died }
  signal(shell, p, sig, actor) {
    if (actor !== 'root' && p.user !== actor) return { err: 'Operation not permitted' };
    if (sig === 0) return { ok: true };
    (shell.sys.sigLog = shell.sys.sigLog || []).push({ pid: p.pid, comm: p.comm, sig, by: actor });
    if (shell.sys.sigLog.length > 200) shell.sys.sigLog.shift();
    // init, kernel threads and the login shell shrug off everything we throw at them here
    if (p.pid === 1 || p.ppid === 2 || p.ppid === 0 || p.pid === shell.shellPid) return { ok: true };
    const name = SIGNAL_NAMES[sig];
    if (sig === 18) {                                    // SIGCONT
      if (p.job) { p.job.status = 'Running'; } else p.state = p.baseState || 'S';
      if (p.ctrl) p.ctrl.resume();
      return { ok: true };
    }
    if (sig === 19 || sig === 20 || sig === 21 || sig === 22) {   // STOP, TSTP, TTIN, TTOU
      if (p.job) p.job.status = 'Stopped'; else p.state = 'T';
      if (p.ctrl) p.ctrl.paused = true;
      return { ok: true };
    }
    if (sig === 17 || sig === 23 || sig === 28) return { ok: true };   // CHLD, URG, WINCH: ignored by default
    if (sig === 1 && p.handleHup) { if (window.Systemd) Systemd.onSignalHup(shell, p); return { ok: true }; }
    if (sig !== 9 && p.ignoreTerm) return { ok: true };                // caught and ignored; only KILL is unstoppable
    if (p.job) p.job.sig = name;
    if (p.ctrl) p.ctrl.kill();
    this.remove(shell, p.pid);
    if (p.unit && window.Systemd) Systemd.onProcessDied(shell, p, name);
    return { ok: true, died: true };
  },
};
window.Procs = Procs;

/* ---------------- seed the machine: daemons, kernel threads, the student's session ---------------- */
window.SYS_INIT.push(function seedProcesses(shell) {
  shell.sys.procs = new Map();
  const boot = shell.sys.bootTime;
  const at = (s) => boot + s * 1000;
  const sp = (o) => Procs.spawn(shell, { start: at(o.t || 5), ...o });
  sp({ pid: 1, ppid: 0, comm: 'systemd', args: '/sbin/init', cputime: 3, mem: 0.3, vsz: 168400, rss: 13092, t: 0 });
  for (const [pid, name] of [[2, 'kthreadd'], [3, 'rcu_gp'], [4, 'rcu_par_gp'], [6, 'kworker/0:0H-events_highpri'], [9, 'mm_percpu_wq'], [10, 'ksoftirqd/0'], [11, 'rcu_sched'], [12, 'migration/0']]) {
    sp({ pid, ppid: pid === 2 ? 0 : 2, comm: name, args: `[${name}]`, vsz: 0, rss: 0, mem: 0, t: 0 });
  }
  sp({ pid: 301, comm: 'systemd-journal', args: '/lib/systemd/systemd-journald', unit: 'systemd-journald.service', mem: 0.8, vsz: 53200, rss: 33000, t: 3 });
  sp({ pid: 330, comm: 'systemd-udevd', args: '/lib/systemd/systemd-udevd', mem: 0.2, vsz: 25960, rss: 7400, t: 4 });
  sp({ pid: 455, user: 'systemd-timesync', comm: 'systemd-timesyn', args: '/lib/systemd/systemd-timesyncd', unit: 'systemd-timesyncd.service', t: 6 });
  sp({ pid: 590, user: 'syslog', comm: 'rsyslogd', args: '/usr/sbin/rsyslogd -n -iNONE', unit: 'rsyslog.service', handleHup: true, mem: 0.1, t: 7 });
  sp({ pid: 603, comm: 'systemd-logind', args: '/lib/systemd/systemd-logind', mem: 0.2, vsz: 15412, rss: 7600, t: 8 });
  sp({ pid: 611, comm: 'cron', args: '/usr/sbin/cron -f -P', unit: 'cron.service', t: 8, vsz: 6692, rss: 2900 });
  sp({ pid: 618, comm: 'sshd', args: 'sshd: /usr/sbin/sshd -D [listener] 0 of 10-100 startups', unit: 'ssh.service', handleHup: true, mem: 0.2, vsz: 15440, rss: 8300, t: 9 });
  sp({ pid: 640, comm: 'unattended-upgr', args: '/usr/bin/python3 /usr/share/unattended-upgrades/unattended-upgrade-shutdown --wait-for-signal', mem: 0.8, vsz: 108112, rss: 22400, t: 12 });
  sp({ pid: 700, comm: 'agetty', args: '/sbin/agetty -o -p -- \\u --noclear tty1 linux', tty: 'tty1', vsz: 6160, rss: 1000, mem: 0, t: 12 });
  sp({ pid: 1102, comm: 'sshd', args: 'sshd: student [priv]', mem: 0.3, vsz: 17120, rss: 9300, t: 95 });
  sp({ pid: 1180, user: 'student', comm: 'systemd', args: '/lib/systemd/systemd --user', mem: 0.3, vsz: 18200, rss: 9500, t: 96 });
  sp({ pid: 1210, user: 'student', comm: 'sshd', args: 'sshd: student@pts/0', ppid: 1102, mem: 0.2, vsz: 17348, rss: 6300, t: 96 });
  sp({ pid: shell.shellPid, ppid: 1210, user: 'student', comm: 'bash', args: '-bash', tty: 'pts/0', mem: 0.1, vsz: 10064, rss: 5248, t: 96, state: 'S' });
});

/* ---------------- bridge background jobs into the process table ---------------- */
(function () {
  const addJob = Shell.prototype.addJob;
  Shell.prototype.addJob = function (cmd, ctrl, status) {
    const job = addJob.call(this, cmd, ctrl, status);
    // look through wrappers (sudo, nice, nohup) so ps shows the real program, owner and niceness at once
    const toks = cmd.trim().split(/\s+/);
    let nice = 0, owner = this.user, k = 0;
    for (; k < toks.length; k++) {
      if (toks[k] === 'sudo') { owner = 'root'; while (toks[k + 1] && toks[k + 1].startsWith('-')) k += (toks[k + 1] === '-u' ? 2 : 1); }
      else if (toks[k] === 'nohup') continue;
      else if (toks[k] === 'nice') {
        nice = 10;
        if (toks[k + 1] === '-n' && /^-?\d+$/.test(toks[k + 2] || '')) { nice = parseInt(toks[k + 2], 10); k += 2; }
        else if (/^-\d+$/.test(toks[k + 1] || '')) { nice = parseInt(toks[k + 1].slice(1), 10); k += 1; }
        if (owner !== 'root') nice = Math.max(0, nice);
      } else break;
    }
    const first = (toks[k] || toks[0]).split('/').pop();
    const burn = /\/dev\/zero|\byes\b|sha\d+sum|md5sum/.test(cmd);
    job.proc = Procs.spawn(this, { pid: job.pid, ppid: this.shellPid, user: owner, comm: first, args: toks.slice(k).join(' ') || cmd, tty: 'pts/0', state: burn ? 'R' : 'S', nice: Math.min(19, nice), cpu: burn ? 99.9 : 0, mem: 0, ctrl, job, vsz: 5600, rss: 900 });
    job.proc.baseState = burn ? 'R' : 'S';
    return job;
  };
  const finishJob = Shell.prototype.finishJob;
  Shell.prototype.finishJob = function (job, code) {
    if (job.status === 'Done' || job.status === 'Killed') return;
    Procs.remove(this, job.pid);
    return finishJob.call(this, job, code);
  };
})();

/* ================= kill / killall / pkill / pgrep / pidof ================= */

(function () {
  const parseSignal = (s) => {
    if (/^\d+$/.test(s)) return SIGNAL_NAMES[parseInt(s, 10)] || parseInt(s, 10) === 0 ? parseInt(s, 10) : null;
    const n = s.replace(/^SIG/i, '').toUpperCase();
    return SIGNALS[n] !== undefined ? SIGNALS[n] : null;
  };

  register('kill', async (ctx, args) => {
    const sh = ctx.shell;
    let sig = 15, i = 0;
    if (args[0] === '-l' || args[0] === '-L') {
      if (args[1]) { const n = parseInt(args[1], 10); ctx.out((SIGNAL_NAMES[n] || '') + '\n'); return SIGNAL_NAMES[n] ? 0 : 1; }
      const names = Object.entries(SIGNALS).sort((a, b) => a[1] - b[1]);
      ctx.out(names.map(([n, v]) => `${String(v).padStart(2)}) SIG${n}`).reduce((acc, s, k) => acc + s.padEnd(16) + ((k + 1) % 5 === 0 ? '\n' : ''), '') + '\n');
      return 0;
    }
    if (args[0] === '-s' || args[0] === '-n') { const v = parseSignal(args[1] || ''); if (v === null) { ctx.err(`bash: kill: ${args[1]}: invalid signal specification\n`); return 1; } sig = v; i = 2; }
    else if (/^-\w+$/.test(args[0] || '')) { const v = parseSignal(args[0].slice(1)); if (v === null) { ctx.err(`bash: kill: ${args[0].slice(1)}: invalid signal specification\n`); return 1; } sig = v; i = 1; }
    const targets = args.slice(i);
    if (!targets.length) { ctx.err('kill: usage: kill [-s sigspec | -n signum | -sigspec] pid | jobspec ... or kill -l [sigspec]\n'); return 2; }
    let code = 0;
    for (const t of targets) {
      let pid;
      if (t.startsWith('%')) {
        const job = sh.findJob(t);
        if (!job) { ctx.err(`bash: kill: ${t}: no such job\n`); code = 1; continue; }
        pid = job.pid;
      } else if (/^-?\d+$/.test(t)) pid = parseInt(t, 10);
      else { ctx.err(`bash: kill: ${t}: arguments must be process or job IDs\n`); code = 1; continue; }
      if (pid === sh.shellPid && sig && SIGNAL_NAMES[sig] && sh.traps && sh.traps[SIGNAL_NAMES[sig]] !== undefined) { await sh._runTrap(SIGNAL_NAMES[sig], { ctrl: ctx.ctrl, pid: ctx.pid }); continue; }
      const p = Procs.get(sh, pid);
      if (!p) { ctx.err(`bash: kill: (${pid}) - No such process\n`); code = 1; continue; }
      const r = Procs.signal(sh, p, sig, ctx.user);
      if (r.err) { ctx.err(`bash: kill: (${pid}) - ${r.err}\n`); code = 1; }
    }
    return code;
  }, 'kill - send a signal to a process\n\nUsage: kill [-s SIGNAL | -SIGNAL] PID|%JOB...\n       kill -l\n\nWithout a signal, kill sends SIGTERM (15), which asks a process to exit cleanly.\n\n   -9, -KILL   SIGKILL: cannot be caught or ignored — the last resort\n   -15, -TERM  SIGTERM: polite termination request (the default)\n   -1,  -HUP   SIGHUP: many daemons re-read their configuration\n   -19, -STOP  pause the process       -18, -CONT  resume it\n\n%1 refers to job number 1 (see jobs) rather than a process ID. You can only signal your own processes unless you use sudo.');

  const matchProcs = (ctx, pattern, o) => {
    let re;
    try { re = new RegExp(o.exact ? '^(' + pattern + ')$' : pattern); } catch (e) { return null; }
    const out = [];
    for (const p of Procs.list(ctx.shell)) {
      if (/^\[/.test(p.args)) continue;
      const subject = o.full ? p.args : p.comm.slice(0, 15);
      if (!re.test(subject)) continue;
      if (o.user && p.user !== o.user) continue;
      out.push(p);
    }
    return out;
  };

  const procOpts = (args, valueFlags) => {
    const o = { flags: new Set(), vals: {}, rest: [] };
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (/^-[A-Za-z]/.test(a) && !/^-\d/.test(a)) {
        for (let k = 1; k < a.length; k++) { const c = a[k]; if (valueFlags.includes(c)) { o.vals[c] = a.length > k + 1 ? a.slice(k + 1) : args[++i]; break; } o.flags.add(c); }
      } else o.rest.push(a);
    }
    return o;
  };

  register('pgrep', async (ctx, args) => {
    const o = procOpts(args, 'uP');
    if (!o.rest.length) { ctx.err('pgrep: no matching criteria specified\nTry `pgrep --help\' for more information.\n'); return 2; }
    const r = matchProcs(ctx, o.rest[0], { full: o.flags.has('f'), exact: o.flags.has('x'), user: o.vals.u });
    if (r === null) { ctx.err('pgrep: regular expression error\n'); return 2; }
    let list = r;
    if (o.flags.has('n')) list = list.slice(-1); if (o.flags.has('o')) list = list.slice(0, 1);
    if (o.flags.has('c')) { ctx.out(list.length + '\n'); return list.length ? 0 : 1; }
    for (const p of list) ctx.out(o.flags.has('a') ? `${p.pid} ${p.args}\n` : o.flags.has('l') ? `${p.pid} ${p.comm}\n` : `${p.pid}\n`);
    return list.length ? 0 : 1;
  }, 'pgrep - look up processes by name\n\nUsage: pgrep [OPTION] PATTERN\n\n  -l   list the process name as well as the ID\n  -a   list the full command line\n  -f   match against the full command line, not just the process name\n  -x   match the name exactly\n  -u USER   only processes of USER\n  -c   print only a count');

  register('pkill', async (ctx, args) => {
    let sig = 15;
    let rest = args.slice();
    if (rest[0] && /^-(\d+|[A-Za-z]+)$/.test(rest[0]) && parseSignal(rest[0].slice(1)) !== null && !/^-[fxuolna]+$/.test(rest[0])) { sig = parseSignal(rest[0].slice(1)); rest = rest.slice(1); }
    const o = procOpts(rest, 'u');
    if (!o.rest.length) { ctx.err('pkill: no matching criteria specified\nTry `pkill --help\' for more information.\n'); return 2; }
    const r = matchProcs(ctx, o.rest[0], { full: o.flags.has('f'), exact: o.flags.has('x'), user: o.vals.u });
    if (r === null) { ctx.err('pkill: regular expression error\n'); return 2; }
    if (!r.length) return 1;
    let code = 0;
    for (const p of r) { const res = Procs.signal(ctx.shell, p, sig, ctx.user); if (res.err) { ctx.err(`pkill: killing pid ${p.pid} failed: ${res.err}\n`); code = 1; } }
    return code;
  }, 'pkill - send a signal to processes by name\n\nUsage: pkill [-SIGNAL] [OPTION] PATTERN\n\nSends SIGTERM (15) to every matching process, like kill would. Use  pgrep PATTERN  first to see what will match.\n\n  -9 / -KILL   send SIGKILL instead   -f   match the full command line   -u USER   only that user\'s processes');

  register('killall', async (ctx, args) => {
    let sig = 15, rest = args.slice();
    if (rest[0] && /^-/.test(rest[0]) && parseSignal(rest[0].replace(/^-/, '').replace(/^s$/, '')) !== null) { sig = parseSignal(rest[0].slice(1)); rest = rest.slice(1); }
    if (!rest.length) { ctx.err('Usage: killall [OPTION]... [--] NAME...\n'); return 1; }
    let code = 0;
    for (const name of rest) {
      const procs = Procs.list(ctx.shell).filter(p => p.comm === name && p.pid !== ctx.pid);
      if (!procs.length) { ctx.err(`${name}: no process found\n`); code = 1; continue; }
      for (const p of procs) { const r = Procs.signal(ctx.shell, p, sig, ctx.user); if (r.err) { ctx.err(`${name}(${p.pid}): ${r.err}\n`); code = 1; } }
    }
    return code;
  }, 'killall - kill processes by name\n\nUsage: killall [-SIGNAL] NAME...\n\nSends a signal (default SIGTERM) to all processes running the named command.');

  register('pidof', async (ctx, args) => {
    const pids = [];
    for (const n of args.filter(a => !a.startsWith('-'))) for (const p of Procs.list(ctx.shell)) if (p.comm === n || p.args.split(' ')[0].split('/').pop() === n) pids.push(p.pid);
    if (!pids.length) return 1;
    ctx.out(pids.reverse().join(' ') + '\n');
    return 0;
  }, 'pidof - find the process ID of a running program\n\nUsage: pidof NAME...');
})();

/* ================= ps / top ================= */

(function () {
  const fmtClock = (ms, shell) => Clock.format('%H:%M', ms, Clock.tz(shell));
  const startField = (p, shell) => {
    const age = Clock.now(shell) - p.start;
    return age > 86400000 ? Clock.format('%b%d', p.start, Clock.tz(shell)) : fmtClock(p.start, shell);
  };
  const cpuTime = (p) => { const s = Math.round(p.cputime); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  const cpuTimeLong = (p) => { const s = Math.round(p.cputime); return `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
  const stat = (p) => {
    let s = Procs.stateOf(p);
    if (p.pid === 1 || /^(sshd|cron|rsyslogd|systemd-journal|systemd-logind|agetty)$/.test(p.comm) && p.ppid === 1) s += 's';
    if (p.nice > 0) s += 'N'; else if (p.nice < 0) s += '<';
    if (p.comm === 'bash' && p.tty.startsWith('pts')) s = 'Ss';
    return s;
  };
  const userCol = (u) => u.length > 8 ? u.slice(0, 7) + '+' : u;

  // processes spawned by the commands after `ps` in the current pipeline (so `ps aux | grep x` shows grep itself)
  function pipelineSelf(ctx) {
    const sh = ctx.shell;
    const line = sh.currentLine || '';
    const out = [];
    const m = /\bps\b[^|]*\|(.*)$/.exec(line);
    const base = sh.nextPid;
    out.push({ pid: base, ppid: sh.shellPid, user: ctx.user, comm: 'ps', args: ('ps ' + (ctx.psArgs || '')).trim(), tty: 'pts/0', state: 'R', nice: 0, cpu: 0, mem: 0, vsz: 10252, rss: 3376, start: Clock.now(sh), cputime: 0 });
    if (m) m[1].split('|').forEach((seg, i) => {
      const a = seg.trim().replace(/[;&].*$/, '').trim();
      if (!a) return;
      out.push({ pid: base + 1 + i, ppid: sh.shellPid, user: ctx.user, comm: a.split(/\s+/)[0], args: a, tty: 'pts/0', state: 'S', nice: 0, cpu: 0, mem: 0, vsz: 9272, rss: 2504, start: Clock.now(sh), cputime: 0 });
    });
    sh.nextPid += out.length;
    return out;
  }

  register('ps', async (ctx, argsIn) => {
    const sh = ctx.shell;
    ctx.psArgs = argsIn.join(' ');
    const std = new Set(), bsd = new Set(), vals = {};
    let sortKey = null;
    for (let i = 0; i < argsIn.length; i++) {
      const a = argsIn[i];
      if (a.startsWith('--')) {
        const eq = a.indexOf('='); const name = eq === -1 ? a.slice(2) : a.slice(2, eq);
        const val = () => (eq === -1 ? argsIn[++i] : a.slice(eq + 1));
        if (name === 'sort') sortKey = val();
        else if (name === 'user') vals.u = val(); else if (name === 'pid') vals.p = val(); else if (name === 'format') vals.o = val();
        else if (name === 'forest') std.add('forest'); else if (name === 'no-headers') std.add('noheader');
        continue;
      }
      if (a.startsWith('-') && a.length > 1) {
        for (let k = 1; k < a.length; k++) {
          const c = a[k];
          if ('uUpCog'.includes(c) || c === 't') { vals[c] = a.length > k + 1 ? a.slice(k + 1) : argsIn[++i]; break; }
          std.add(c);
        }
      } else if (/^[a-zA-Z]+$/.test(a) && /^[auxwefjlvrTUh]+$/.test(a)) { for (const c of a) bsd.add(c); }
      else if (/^[\d,]+$/.test(a)) { vals.p = a; }
      else { ctx.err('error: garbage option\n\nUsage:\n ps [options]\n\n Try \'ps --help <simple|list|output|threads|misc|all>\'\n  or \'ps --help <s|l|o|t|m|a>\'\n for additional help text.\n'); return 1; }
    }
    // BSD style `-aux` typed with a dash: behave like aux
    if (std.has('a') && std.has('u') && std.has('x') && !vals.u) { for (const c of 'aux') bsd.add(c); std.delete('a'); std.delete('u'); std.delete('x'); }
    const stateOf = (p) => Procs.stateOf(p);
    const mine = (p) => p.user === ctx.user;
    const hasTty = (p) => p.tty !== '?';
    let procs = Procs.list(sh).concat(pipelineSelf(ctx));
    const picked = new Set();
    let anySelector = false;
    const pick = (fn) => { anySelector = true; for (const p of procs) if (fn(p)) picked.add(p); };
    if (std.has('e') || std.has('A') || (bsd.has('a') && bsd.has('x'))) pick(() => true);
    else {
      if (bsd.has('a')) pick(hasTty);
      else if (bsd.has('x')) pick(mine);
      if (std.has('a')) pick(hasTty);
    }
    if (vals.p) { const ids = String(vals.p).split(',').map(Number); pick(p => ids.includes(p.pid)); }
    if (vals.C) { const names = String(vals.C).split(','); pick(p => names.includes(p.comm)); }
    if (vals.u || vals.U) { const us = String(vals.u || vals.U).split(','); pick(p => us.includes(p.user)); }
    if (!anySelector) pick(p => mine(p) && p.tty === 'pts/0');
    procs = procs.filter(p => picked.has(p));

    if (sortKey) {
      const keys = sortKey.split(',').map(k => ({ desc: k.startsWith('-'), key: k.replace(/^[-+]/, '') }));
      const kf = { pid: p => p.pid, ppid: p => p.ppid, '%cpu': p => p.cpu, pcpu: p => p.cpu, '%mem': p => p.mem, pmem: p => p.mem, rss: p => p.rss, vsz: p => p.vsz, ni: p => p.nice, nice: p => p.nice, comm: p => p.comm, cmd: p => p.args, user: p => p.user, time: p => p.cputime, start: p => p.start };
      procs.sort((a, b) => { for (const k of keys) { const f = kf[k.key] || kf.pid; const x = f(a), y = f(b); if (x !== y) return (x < y ? -1 : 1) * (k.desc ? -1 : 1); } return 0; });
    } else procs.sort((a, b) => a.pid - b.pid);

    const header = !std.has('noheader');
    const line = (s) => ctx.out(s + '\n');
    // custom columns
    if (vals.o) {
      const cols = String(vals.o).split(/[,\s]+/).filter(Boolean);
      const etime = (p) => { const s = Math.floor((Clock.now(sh) - p.start) / 1000); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };
      const defs = { pid: ['PID', p => p.pid, 'r', 7], ppid: ['PPID', p => p.ppid, 'r', 7], user: ['USER', p => userCol(p.user), 'l', 8], uid: ['UID', p => sh.uidOf(p.user), 'r', 5],
        comm: ['COMMAND', p => p.comm, 'l', 0], args: ['COMMAND', p => p.args, 'l', 0], cmd: ['CMD', p => p.args, 'l', 0], command: ['COMMAND', p => p.args, 'l', 0],
        ni: ['NI', p => p.nice, 'r', 3], nice: ['NI', p => p.nice, 'r', 3], pri: ['PRI', p => 20 - p.nice, 'r', 3],
        '%cpu': ['%CPU', p => p.cpu.toFixed(1), 'r', 4], pcpu: ['%CPU', p => p.cpu.toFixed(1), 'r', 4], '%mem': ['%MEM', p => p.mem.toFixed(1), 'r', 4], pmem: ['%MEM', p => p.mem.toFixed(1), 'r', 4],
        vsz: ['VSZ', p => p.vsz, 'r', 6], rss: ['RSS', p => p.rss, 'r', 5], stat: ['STAT', p => stat(p), 'l', 4], s: ['S', p => stateOf(p), 'l', 1], state: ['S', p => stateOf(p), 'l', 1],
        tty: ['TT', p => p.tty, 'l', 8], tt: ['TT', p => p.tty, 'l', 8], time: ['TIME', p => cpuTimeLong(p), 'r', 8], etime: ['ELAPSED', etime, 'r', 11], start: ['STARTED', p => startField(p, sh), 'r', 8], lstart: ['STARTED', p => Clock.format('%a %b %e %H:%M:%S %Y', p.start, Clock.tz(sh)), 'l', 24] };
      const get = (c) => { const [k, t] = c.split('='); const d = defs[k.toLowerCase()]; return d ? { d, title: t } : null; };
      const used = cols.map(get);
      const bad = used.findIndex(x => !x);
      if (bad !== -1) { ctx.err(`error: unknown user-defined format specifier "${cols[bad].split('=')[0]}"\n\nUsage:\n ps [options]\n\n Try \'ps --help <simple|list|output|threads|misc|all>\'\n  or \'ps --help <s|l|o|t|m|a>\'\n for additional help text.\n`); return 1; }
      const w = used.map(({ d }, i) => (i === used.length - 1 && d[2] === 'l') ? 0 : Math.max(d[3], d[0].length, ...procs.map(p => String(d[1](p)).length)));
      const cell = (txt, d, i) => d[2] === 'r' ? String(txt).padStart(w[i]) : (i === used.length - 1 ? String(txt) : String(txt).padEnd(w[i]));
      if (header && !used.every(u => u.title === '')) line(used.map(({ d, title }, i) => cell(title !== undefined ? title : d[0], d, i)).join(' ').replace(/\s+$/, ''));
      for (const p of procs) line(used.map(({ d }, i) => cell(d[1](p), d, i)).join(' ').replace(/\s+$/, ''));
      return 0;
    }
    if (bsd.has('u')) {
      if (header) line('USER         PID %CPU %MEM    VSZ   RSS TTY      STAT START   TIME COMMAND');
      for (const p of procs) line(`${userCol(p.user).padEnd(8)} ${String(p.pid).padStart(7)} ${p.cpu.toFixed(1).padStart(4)} ${p.mem.toFixed(1).padStart(4)} ${String(p.vsz).padStart(6)} ${String(p.rss).padStart(5)} ${p.tty.padEnd(8)} ${stat(p).padEnd(4)} ${startField(p, sh).padEnd(5)} ${cpuTime(p).padStart(6)} ${p.args}`);
      return 0;
    }
    if (std.has('f') || std.has('F')) {
      if (header) line('UID          PID    PPID  C STIME TTY          TIME CMD');
      for (const p of procs) line(`${userCol(p.user).padEnd(8)} ${String(p.pid).padStart(7)} ${String(p.ppid).padStart(7)} ${String(Math.round(p.cpu)).padStart(2)} ${startField(p, sh).padEnd(5)} ${p.tty.padEnd(8)} ${cpuTimeLong(p).padStart(8)} ${p.args}`);
      return 0;
    }
    if (std.has('l') || bsd.has('l')) {
      if (header) line('F S   UID     PID    PPID  C PRI  NI ADDR SZ WCHAN  TTY          TIME CMD');
      for (const p of procs) line(`4 ${stateOf(p)} ${String(sh.uidOf(p.user)).padStart(5)} ${String(p.pid).padStart(7)} ${String(p.ppid).padStart(7)} ${String(Math.round(p.cpu)).padStart(2)} ${String(80 - p.nice).padStart(3)} ${String(p.nice).padStart(3)} -  ${String(Math.round(p.vsz / 4)).padStart(5)} -      ${p.tty.padEnd(8)} ${cpuTimeLong(p).padStart(8)} ${p.comm}`);
      return 0;
    }
    if (bsd.size) {
      if (header) line('    PID TTY      STAT   TIME COMMAND');
      for (const p of procs) line(`${String(p.pid).padStart(7)} ${p.tty.padEnd(8)} ${stat(p).padEnd(4)} ${cpuTime(p).padStart(6)} ${p.args}`);
      return 0;
    }
    if (header) line('    PID TTY          TIME CMD');
    for (const p of procs) line(`${String(p.pid).padStart(7)} ${p.tty.padEnd(8)} ${cpuTimeLong(p).padStart(8)} ${p.comm}`);
    return 0;
  }, 'ps - report a snapshot of the current processes\n\nUsage: ps [options]\n\n  ps               your processes in this terminal\n  ps aux           every process, with the owner, CPU and memory use  (BSD style, no dash)\n  ps -ef           every process, full format, with parent PIDs        (standard style)\n  ps -u USER       processes of one user\n  ps -p PID        one process\n  ps -o pid,ni,cmd choose the columns\n  ps --sort=-%cpu  sort, highest CPU first\n\nSTAT: R running, S sleeping, T stopped, Z zombie; N = low priority (nice), s = session leader.\nTo find one process: ps aux | grep NAME   (the grep itself will also show up!)');

  register('top', async (ctx, args) => {
    const sh = ctx.shell;
    const procs = Procs.list(sh).filter(p => !/^\[/.test(p.args));
    const tasks = procs.length + 50;
    const load = Procs.load(sh);
    const up = Math.floor((Clock.now(sh) - sh.sys.bootTime) / 60000);
    ctx.out(`top - ${Clock.format('%H:%M:%S', Clock.now(sh), Clock.tz(sh))} up ${up >= 60 ? Math.floor(up / 60) + ':' + String(up % 60).padStart(2, '0') : up + ' min'},  1 user,  load average: ${load.map(x => x.toFixed(2)).join(', ')}\n`);
    ctx.out(`Tasks: ${String(tasks).padStart(3)} total,   ${procs.filter(p => p.state === 'R').length + 1} running, ${String(tasks - 2).padStart(3)} sleeping,   ${procs.filter(p => p.state === 'T').length} stopped,   0 zombie\n`);
    const busy = procs.reduce((a, p) => a + p.cpu, 0);
    ctx.out(`%Cpu(s): ${Math.min(99, busy).toFixed(1).padStart(4)} us,  0.3 sy,  0.0 ni, ${(99.7 - Math.min(99, busy)).toFixed(1).padStart(4)} id,  0.0 wa,  0.0 hi,  0.0 si,  0.0 st\n`);
    const mem = Procs.memory(sh);
    ctx.out(`MiB Mem :${mem.total.toFixed(1).padStart(8)} total,${mem.free.toFixed(1).padStart(8)} free,${mem.used.toFixed(1).padStart(8)} used,${mem.cache.toFixed(1).padStart(8)} buff/cache\n`);
    ctx.out(`MiB Swap:${mem.swapTotal.toFixed(1).padStart(8)} total,${mem.swapFree.toFixed(1).padStart(8)} free,${(mem.swapTotal - mem.swapFree).toFixed(1).padStart(8)} used.${mem.avail.toFixed(1).padStart(9)} avail Mem \n\n`);
    ctx.out('    PID USER      PR  NI    VIRT    RES    SHR S  %CPU  %MEM     TIME+ COMMAND\n');
    const sorted = procs.slice().sort((a, b) => b.cpu - a.cpu || b.mem - a.mem || a.pid - b.pid).slice(0, 12);
    for (const p of sorted) ctx.out(`${String(p.pid).padStart(7)} ${userCol(p.user).padEnd(9)} ${String(20 + p.nice).padStart(2)} ${String(p.nice).padStart(3)} ${String(p.vsz).padStart(7)} ${String(p.rss).padStart(6)} ${String(Math.round(p.rss / 3)).padStart(6)} ${p.state} ${p.cpu.toFixed(1).padStart(5)} ${p.mem.toFixed(1).padStart(5)} ${(Math.floor(p.cputime / 60) + ':' + String(Math.floor(p.cputime % 60)).padStart(2, '0') + '.00').padStart(9)} ${p.comm}\n`);
    ctx.out('\n(this lab shows one snapshot; on a real system top keeps updating until you press q)\n');
    return 0;
  }, 'top - display Linux processes\n\nUsage: top\n\nA live, sorted view of what the machine is doing: load, memory, and the busiest processes.\nPress q to quit on a real system; here you get a single snapshot.');

  /* ---- system-wide figures used by uptime / free / top ---- */
  Procs.load = (shell) => {
    const burning = Procs.list(shell).filter(p => p.cpu > 50).length;
    return [0.08 + burning * 0.92, 0.12 + burning * 0.55, 0.09 + burning * 0.3].map(x => Math.round(x * 100) / 100);
  };
  Procs.memory = (shell) => {
    const total = 3938.0;
    const used = 380 + Procs.list(shell).reduce((a, p) => a + p.rss / 1024, 0) * 0.35;
    const cache = 760;
    const swap = (window.Disks && Disks.swapInfo) ? Disks.swapInfo(shell) : { total: 0, used: 0 };
    return { total, used, free: total - used - cache, cache, avail: total - used - 80, swapTotal: swap.total / 1048576, swapFree: (swap.total - swap.used) / 1048576 };
  };

  register('uptime', async (ctx, args) => {
    const sh = ctx.shell;
    const mins = Math.floor((Clock.now(sh) - sh.sys.bootTime) / 60000);
    let up;
    if (mins < 60) up = `${mins} min`; else if (mins < 1440) up = `${String(Math.floor(mins / 60)).padStart(2)}:${String(mins % 60).padStart(2, '0')}`; else up = `${Math.floor(mins / 1440)} days, ${Math.floor((mins % 1440) / 60)}:${String(mins % 60).padStart(2, '0')}`;
    if (args.includes('-p') || args.includes('--pretty')) { ctx.out(`up ${Math.floor(mins / 60) ? Math.floor(mins / 60) + ' hour' + (Math.floor(mins / 60) > 1 ? 's, ' : ', ') : ''}${mins % 60} minute${mins % 60 === 1 ? '' : 's'}\n`); return 0; }
    if (args.includes('-s') || args.includes('--since')) { ctx.out(Clock.format('%F %T', sh.sys.bootTime, Clock.tz(sh)) + '\n'); return 0; }
    const load = Procs.load(sh);
    ctx.out(` ${Clock.format('%H:%M:%S', Clock.now(sh), Clock.tz(sh))} up ${up},  1 user,  load average: ${load.map(x => x.toFixed(2)).join(', ')}\n`);
    return 0;
  }, 'uptime - tell how long the system has been running\n\nUsage: uptime [-p] [-s]\n\nShows the current time, how long the system has been up, how many users are logged in,\nand the load averages for the last 1, 5 and 15 minutes (the average number of processes\nwanting the CPU).');

  register('free', async (ctx, args) => {
    const m = Procs.memory(ctx.shell);
    const hum = args.includes('-h') || args.includes('--human');
    const unit = args.includes('-m') ? 'm' : args.includes('-g') ? 'g' : args.includes('-k') ? 'k' : args.includes('-b') ? 'b' : null;
    const fmt = (mib) => {
      if (hum) { if (mib >= 1024) return (mib / 1024).toFixed(1) + 'Gi'; if (mib >= 1) return Math.round(mib) + 'Mi'; if (mib === 0) return '0B'; return Math.round(mib * 1024) + 'Ki'; }
      if (unit === 'm') return String(Math.round(mib));
      if (unit === 'g') return String(Math.round(mib / 1024));
      if (unit === 'b') return String(Math.round(mib * 1048576));
      return String(Math.round(mib * 1024));
    };
    const w = hum ? 11 : 12;
    const row = (name, a) => `${name.padEnd(8)}${a.map(x => String(x).padStart(w)).join('')}\n`;
    ctx.out(`${' '.repeat(8)}${['total', 'used', 'free', 'shared', 'buff/cache', 'available'].map(h => h.padStart(w)).join('')}\n`);
    ctx.out(row('Mem:', [fmt(m.total), fmt(m.used), fmt(m.free), hum ? '1.0Mi' : fmt(1), fmt(m.cache), fmt(m.avail)]));
    ctx.out(row('Swap:', [fmt(m.swapTotal), fmt(m.swapTotal - m.swapFree), fmt(m.swapFree)].map(x => x)).replace(/\s+$/, '') + '\n');
    return 0;
  }, 'free - display amount of free and used memory in the system\n\nUsage: free [-h] [-m]\n\n  -h, --human   show sizes in human-readable units (Mi, Gi)\n  -m / -g       show sizes in mebibytes / gibibytes\n\n"available" is what applications can use without swapping. Swap is disk space used as overflow memory.');

  /* ================= nice / renice / nohup ================= */

  register('nice', async (ctx, args) => {
    let n = 10, i = 0;
    if (!args.length) { ctx.out('0\n'); return 0; }
    if (args[0] === '-n' || args[0] === '--adjustment') { n = parseInt(args[1], 10); i = 2; }
    else if (/^--adjustment=/.test(args[0])) { n = parseInt(args[0].split('=')[1], 10); i = 1; }
    else if (/^-?\d+$/.test(args[0]) && args[0].startsWith('-') && /^-\d+$/.test(args[0])) { n = parseInt(args[0].slice(1), 10); i = 1; }
    else if (/^--\d+$/.test(args[0])) { n = -parseInt(args[0].slice(2), 10); i = 1; }
    if (isNaN(n)) { ctx.err(`nice: invalid adjustment '${args[1] || args[0]}'\nTry 'nice --help' for more information.\n`); return 125; }
    const cmd = args.slice(i);
    if (!cmd.length) { ctx.out(Math.max(-20, Math.min(19, n)) + '\n'); return 0; }
    if (n < 0 && ctx.user !== 'root') { ctx.err('nice: cannot set niceness: Permission denied\n'); }
    n = ctx.user !== 'root' ? Math.max(0, n) : Math.max(-20, n);
    n = Math.min(19, n);
    const p = ctx.pid ? Procs.get(ctx.shell, ctx.pid) : null;
    if (p && p.job) { p.nice = n; p.comm = cmd[0].split('/').pop(); }
    return ctx.shell.runCommand({ ...ctx }, cmd);
  }, 'nice - run a program with modified scheduling priority\n\nUsage: nice [-n ADJUST] COMMAND [ARG]...\n\nThe "niceness" runs from -20 (most favorable) to 19 (least favorable). A higher number makes the program\n"nicer" to others, so it gets less CPU. Default adjustment is 10. Only root can lower the number below 0.');

  register('renice', async (ctx, args) => {
    let n = null, mode = 'p';
    const ids = [];
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (a === '-n' || a === '--priority') n = parseInt(args[++i], 10);
      else if (a === '-p' || a === '--pid') mode = 'p'; else if (a === '-u' || a === '--user') mode = 'u'; else if (a === '-g') mode = 'g';
      else if (/^[-+]?\d+$/.test(a) && n === null && i === 0) n = parseInt(a, 10);
      else if (/^\d+$/.test(a) || mode === 'u') ids.push(a);
    }
    if (n === null || isNaN(n) || !ids.length) { ctx.err('Usage:\n renice [-n] <priority> [-p|--pid] <pid>...\n renice [-n] <priority>  -g|--pgrp <pgid>...\n renice [-n] <priority>  -u|--user <user>...\n'); return 1; }
    let code = 0;
    for (const id of ids) {
      const targets = mode === 'u' ? Procs.list(ctx.shell).filter(p => p.user === id) : [Procs.get(ctx.shell, parseInt(id, 10))];
      if (!targets[0]) { ctx.err(`renice: failed to get priority for ${id} (process ID): No such process\n`); code = 1; continue; }
      for (const p of targets) {
        if (ctx.user !== 'root' && p.user !== ctx.user) { ctx.err(`renice: failed to set priority for ${p.pid} (process ID): Permission denied\n`); code = 1; continue; }
        if (ctx.user !== 'root' && n < p.nice) { ctx.err(`renice: failed to set priority for ${p.pid} (process ID): Permission denied\n`); code = 1; continue; }
        const old = p.nice; p.nice = Math.max(-20, Math.min(19, n));
        ctx.out(`${p.pid} (process ID) old priority ${old}, new priority ${p.nice}\n`);
      }
    }
    return code;
  }, 'renice - alter priority of running processes\n\nUsage: renice -n PRIORITY -p PID...\n\nChanges the niceness of processes that are already running. Anyone may make their own process nicer (a higher number);\nonly root (sudo) may lower the number to give a process more CPU.');

  register('nohup', async (ctx, args) => {
    if (!args.length) { ctx.err('nohup: missing operand\nTry \'nohup --help\' for more information.\n'); return 125; }
    if (ctx.interactive) ctx.term.write('nohup: ignoring input and appending output to \'nohup.out\'\n');
    return ctx.shell.runCommand({ ...ctx }, args);
  }, 'nohup - run a command immune to hangups, with output to a non-tty\n\nUsage: nohup COMMAND [ARG]... &');

  /* ================= checksums (and a way to burn CPU for the nice/renice labs) ================= */

  function md5(str) {
    const bytes = new TextEncoder().encode(str);
    const rotl = (x, n) => (x << n) | (x >>> (32 - n));
    const K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) >>> 0);
    const S = [7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21];
    const len = bytes.length, padded = new Uint8Array(((len + 8) >> 6 << 6) + 64);
    padded.set(bytes); padded[len] = 0x80;
    const dv = new DataView(padded.buffer);
    dv.setUint32(padded.length - 8, (len * 8) >>> 0, true); dv.setUint32(padded.length - 4, Math.floor(len * 8 / 4294967296), true);
    let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
    for (let off = 0; off < padded.length; off += 64) {
      const M = Array.from({ length: 16 }, (_, i) => dv.getUint32(off + i * 4, true));
      let A = a0, B = b0, C = c0, D = d0;
      for (let i = 0; i < 64; i++) {
        let F, g;
        if (i < 16) { F = (B & C) | (~B & D); g = i; } else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; } else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; } else { F = C ^ (B | ~D); g = (7 * i) % 16; }
        F = (F + A + K[i] + M[g]) >>> 0; A = D; D = C; C = B; B = (B + rotl(F, S[i])) >>> 0;
      }
      a0 = (a0 + A) >>> 0; b0 = (b0 + B) >>> 0; c0 = (c0 + C) >>> 0; d0 = (d0 + D) >>> 0;
    }
    return [a0, b0, c0, d0].map(v => v.toString(16).padStart(8, '0').match(/../g).reverse().join('')).join('');
  }
  const subtle = (algo) => async (text) => {
    const buf = await (globalThis.crypto || window.crypto).subtle.digest(algo, new TextEncoder().encode(text));
    return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
  };
  const sums = { md5sum: [md5, 'MD5'], sha1sum: [subtle('SHA-1'), 'SHA1'], sha256sum: [subtle('SHA-256'), 'SHA256'], sha512sum: [subtle('SHA-512'), 'SHA512'] };
  for (const [name, [fn, label]] of Object.entries(sums)) {
    register(name, async (ctx, args) => {
      const files = args.filter(a => !a.startsWith('-'));
      let code = 0;
      if (!files.length) { ctx.out(`${await fn(ctx.stdin)}  -\n`); return 0; }
      for (const f of files) {
        if (['/dev/zero', '/dev/urandom', '/dev/random'].includes(f)) {
          // never finishes: reads endlessly until the process is killed — a handy CPU hog for the nice/renice exercises
          while (!(ctx.ctrl && ctx.ctrl.killed)) { await new Promise(r => setTimeout(r, 200)); if (ctx.ctrl && ctx.ctrl.paused) await ctx.ctrl.waitResume(); }
          return 143;
        }
        const nd = ctx.fs.lookup(ctx.fs.norm(f, ctx.cwd, ctx.env.HOME));
        if (!nd) { ctx.err(`${name}: ${f}: No such file or directory\n`); code = 1; continue; }
        if (nd.type === 'dir') { ctx.err(`${name}: ${f}: Is a directory\n`); code = 1; continue; }
        if (!ctx.fs.can(nd, 'r', ctx.user)) { ctx.err(`${name}: ${f}: Permission denied\n`); code = 1; continue; }
        ctx.out(`${await fn(nd.content || '')}  ${f}\n`);
      }
      return code;
    }, `${name} - compute and check ${label} message digest\n\nUsage: ${name} [FILE]...\n\nPrints a checksum for each file; any change to the file changes the checksum.`);
  }
})();
