/* Scheduling: at / atq / atrm, crontab and the cron daemon, systemd timers firing,
   systemd-tmpfiles, run-parts, tuned-adm. A once-a-second tick (Sched.tick) runs whatever has come due,
   but only while the terminal is idle and only if the matching daemon (atd, cron) is running. */
'use strict';

const Sched = {
  st(shell) {
    if (!shell.sys.sched) shell.sys.sched = { at: [], seq: 0, lastMin: Math.floor(Clock.now(shell) / 60000), busy: false };
    return shell.sys.sched;
  },

  /* ---------- the tick ---------- */
  start(shell) {
    if (window.SCHED_AUTO === false || typeof setInterval !== 'function') return;
    const h = setInterval(() => { Sched.tick(shell).catch(() => {}); }, 1000);
    if (h && h.unref) h.unref();
  },

  async tick(shell) {
    const s = this.st(shell);
    if (s.busy || shell.fgCtrl) return;
    s.busy = true;
    try {
      const now = Clock.now(shell);
      // ---- at jobs ----
      if (Systemd.rt(shell, 'atd.service').active === 'active') {
        for (const job of s.at.filter(j => j.when <= now)) { s.at = s.at.filter(j => j !== job); this.removeAtFile(shell, job); await this.runAt(shell, job); }
      }
      // ---- cron ----
      const cur = Math.floor(now / 60000);
      if (cur > s.lastMin) {
        if (Systemd.rt(shell, 'cron.service').active === 'active') {
          const from = cur - s.lastMin > 180 ? cur : s.lastMin + 1;      // after a big clock jump cron does not replay the past
          for (let m = from; m <= cur; m++) await this.runCronMinute(shell, m * 60000);
        }
        s.lastMin = cur;
      }
      // ---- systemd timers ----
      for (const n of Systemd.allUnitNames(shell).filter(x => x.endsWith('.timer'))) {
        const rt = Systemd.rt(shell, n);
        if (rt.active !== 'active') { rt.nextFire = undefined; continue; }
        if (rt.nextFire === undefined) rt.nextFire = Systemd.timerNext(shell, n);
        if (rt.nextFire && rt.nextFire <= now) {
          rt.lastTrigger = now;
          const target = Systemd.timerTarget(shell, n);
          await Systemd.startUnit(shell, target);
          rt.nextFire = Systemd.timerNext(shell, n);
        }
      }
    } finally { s.busy = false; }
  },

  /* ---------- at ---------- */
  parseAtTime(specIn, now, tz) {
    let spec = specIn.trim().toLowerCase().replace(/\s+/g, ' ');
    if (!spec) return null;
    const base = Clock.parts(now, tz);
    let y = base.year, mo = base.month, d = base.day, h = base.hour, mi = base.minute;
    let haveTime = false, haveDate = false;
    const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
    let plus = null;
    const pm = /\s*\+\s*(\d+)\s*(minute|min|hour|day|week|month|year)s?$/.exec(spec);
    if (pm) { plus = { n: parseInt(pm[1], 10), unit: pm[2] }; spec = spec.slice(0, pm.index).trim(); }
    const toks = spec.split(' ').filter(Boolean);
    let i = 0;
    const nowWord = toks[0] === 'now'; if (nowWord) { i++; haveTime = true; }
    for (; i < toks.length; i++) {
      let t = toks[i], m;
      if (t === 'noon') { h = 12; mi = 0; haveTime = true; }
      else if (t === 'midnight') { h = 0; mi = 0; haveTime = true; }
      else if (t === 'teatime') { h = 16; mi = 0; haveTime = true; }
      else if (t === 'today') { haveDate = true; }
      else if (t === 'tomorrow') { const dt = new Date(Date.UTC(y, mo - 1, d + 1)); y = dt.getUTCFullYear(); mo = dt.getUTCMonth() + 1; d = dt.getUTCDate(); haveDate = true; }
      else if ((m = /^(\d{1,2}):?(\d{2})?(am|pm)?$/.exec(t)) && (m[2] !== undefined || m[3] || t.includes(':') || t.length === 4)) {
        h = parseInt(m[1], 10); mi = m[2] ? parseInt(m[2], 10) : 0;
        if (m[3] === 'pm' && h < 12) h += 12; if (m[3] === 'am' && h === 12) h = 0;
        if (toks[i + 1] === 'am' || toks[i + 1] === 'pm') { if (toks[i + 1] === 'pm' && h < 12) h += 12; if (toks[i + 1] === 'am' && h === 12) h = 0; i++; }
        if (h > 23 || mi > 59) return null; haveTime = true;
      } else if ((m = /^(\d{1,2})(am|pm)$/.exec(t))) { h = parseInt(m[1], 10) % 12 + (m[2] === 'pm' ? 12 : 0); mi = 0; haveTime = true; }
      else if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(t))) { mo = +m[1]; d = +m[2]; y = +m[3] < 100 ? 2000 + +m[3] : +m[3]; haveDate = true; }
      else if ((m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t))) { y = +m[1]; mo = +m[2]; d = +m[3]; haveDate = true; }
      else if ((m = /^([a-z]{3})[a-z]*$/.exec(t)) && months.includes(m[1]) && /^\d{1,2},?$/.test(toks[i + 1] || '')) { mo = months.indexOf(m[1]) + 1; d = parseInt(toks[i + 1], 10); i++; if (/^\d{4}$/.test(toks[i + 1] || '')) { y = +toks[i + 1]; i++; } haveDate = true; }
      else if (/^\d{1,2}$/.test(t) && months.includes((toks[i + 1] || '').slice(0, 3))) { d = parseInt(t, 10); mo = months.indexOf(toks[i + 1].slice(0, 3)) + 1; i++; if (/^\d{4}$/.test(toks[i + 1] || '')) { y = +toks[i + 1]; i++; } haveDate = true; }
      else if (t === 'next' && /^(day|week|month|year)s?$/.test(toks[i + 1] || '')) { plus = { n: 1, unit: toks[i + 1].replace(/s$/, '') }; i++; }
      else return null;
    }
    if (!haveTime && !plus && !haveDate) return null;
    if (!haveTime && haveDate) { h = base.hour; mi = base.minute; }
    let ms = Cal.fromParts(y, mo, d, h, nowWord ? base.minute : mi, nowWord ? base.second : 0, tz);
    if (!haveDate && haveTime && !nowWord && ms <= now) ms = Cal.fromParts(y, mo, d + 1, h, mi, 0, tz);          // time already passed today
    if (plus) {
      const u = plus.unit; const n = plus.n;
      if (u === 'minute' || u === 'min') ms += n * 60000; else if (u === 'hour') ms += n * 3600000; else if (u === 'day') ms += n * 86400000; else if (u === 'week') ms += n * 7 * 86400000;
      else { const p = Clock.parts(ms, tz); ms = Cal.fromParts(p.year + (u === 'year' ? n : 0), p.month + (u === 'month' ? n : 0), p.day, p.hour, p.minute, p.second, tz); }
    }
    return ms;
  },

  atFile(job) { return `a${job.id.toString(16).padStart(5, '0')}${Math.floor(job.when / 60000).toString(16).padStart(8, '0')}`; },
  writeAtFile(shell, job) {
    const fs = shell.fs;
    if (!fs.lookup('/var/spool/cron/atjobs')) fs.mkdir('/var/spool/cron/atjobs', { owner: 'daemon', group: 'daemon', mode: 0o1770 });
    const uid = shell.uidOf(job.user);
    const home = shell.homeOf(job.user);
    const body = `#!/bin/sh\n# atrun uid=${uid} gid=${uid}\n# mail ${job.user} 0\numask 22\nHOME=${home}; export HOME\nUSER=${job.user}; export USER\nPATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin:/snap/bin; export PATH\ncd ${home} || {\n\techo 'Execution directory inaccessible' >&2\n\texit 1\n}\n${job.cmd}\n`;
    fs.writeFile('/var/spool/cron/atjobs/' + this.atFile(job), body, { owner: job.user, group: 'daemon', mode: 0o700 });
  },
  removeAtFile(shell, job) { shell.fs.remove('/var/spool/cron/atjobs/' + this.atFile(job)); },
  async runAt(shell, job) {
    const home = shell.homeOf(job.user);
    const res = await Systemd.runAs(shell, job.user, job.cmd, { cwd: home, umask: 0o022 });
    Journal.add(shell, { unit: 'atd.service', ident: 'atd', pid: shell.nextPid++, prio: 6, msg: `(${job.user}) job ${job.id} finished${res.code ? ' with status ' + res.code : ''}`, facility: 'daemon' });
    return res;
  },

  /* ---------- cron ---------- */
  CRON_MONTHS: ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'],
  CRON_DAYS: ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'],

  cronField(tok, lo, hi, names) {
    const vals = new Set();
    const num = (s) => { if (/^\d+$/.test(s)) return parseInt(s, 10); if (names) { const i = names.indexOf(s.toLowerCase().slice(0, 3)); if (i >= 0) return i + (names === this.CRON_MONTHS ? 1 : 0); } return NaN; };
    for (const part of tok.split(',')) {
      const m = /^(\*|[A-Za-z0-9]+(?:-[A-Za-z0-9]+)?)(?:\/(\d+))?$/.exec(part);
      if (!m) return null;
      let a, b;
      if (m[1] === '*') { a = lo; b = hi; }
      else if (m[1].includes('-')) { const [x, y] = m[1].split('-'); a = num(x); b = num(y); }
      else { a = num(m[1]); b = m[2] ? hi : a; }
      const step = m[2] ? parseInt(m[2], 10) : 1;
      if (isNaN(a) || isNaN(b) || a < lo || b > (names === this.CRON_DAYS ? 7 : hi) || a > b || step < 1) return null;
      for (let v = a; v <= b; v += step) vals.add(names === this.CRON_DAYS && v === 7 ? 0 : v);
    }
    return { star: tok.startsWith('*'), vals };
  },

  // -> { err } | { env:[k,v] } | { skip:true } | { when:{…}, cmd, user? } | { reboot:true, cmd, user? }
  parseCronLine(line, system) {
    const t = line.trim();
    if (!t || t[0] === '#') return { skip: true };
    const em = /^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(t);
    if (em) return { env: [em[1], em[2].replace(/^(["'])(.*)\1$/, '$2')] };
    let rest = t, spec;
    const sm = /^@(\w+)\s+(.*)$/.exec(t);
    const SHORT = { hourly: '0 * * * *', daily: '0 0 * * *', midnight: '0 0 * * *', weekly: '0 0 * * 0', monthly: '0 0 1 * *', yearly: '0 0 1 1 *', annually: '0 0 1 1 *' };
    let reboot = false;
    if (sm) {
      if (sm[1] === 'reboot') { reboot = true; rest = sm[2]; spec = null; }
      else if (SHORT[sm[1]]) { spec = SHORT[sm[1]].split(' '); rest = sm[2]; }
      else return { err: 'bad command' };
    } else {
      const parts = t.split(/\s+/);
      if (parts.length < 6) return { err: parts.length < 5 ? 'bad minute' : 'bad command' };
      spec = parts.slice(0, 5); rest = t.replace(/^\S+\s+\S+\s+\S+\s+\S+\s+\S+\s+/, '');
    }
    let user = null;
    if (system) { const um = /^(\S+)\s+(.*)$/.exec(rest); if (!um) return { err: 'bad command' }; user = um[1]; rest = um[2]; }
    if (!rest.trim()) return { err: 'bad command' };
    if (reboot) return { reboot: true, cmd: rest, user };
    const when = { min: this.cronField(spec[0], 0, 59), hour: this.cronField(spec[1], 0, 23), dom: this.cronField(spec[2], 1, 31), mon: this.cronField(spec[3], 1, 12, this.CRON_MONTHS), dow: this.cronField(spec[4], 0, 7, this.CRON_DAYS) };
    const names = ['bad minute', 'bad hour', 'bad day-of-month', 'bad month', 'bad day-of-week'];
    const keys = ['min', 'hour', 'dom', 'mon', 'dow'];
    for (let i = 0; i < 5; i++) if (!when[keys[i]]) return { err: names[i] };
    return { when, cmd: rest, user };
  },

  cronMatches(when, p) {
    if (!when.min.vals.has(p.minute) || !when.hour.vals.has(p.hour) || !when.mon.vals.has(p.month)) return false;
    const domOk = when.dom.vals.has(p.day), dowOk = when.dow.vals.has(p.wd);
    return (when.dom.star || when.dow.star) ? (domOk && dowOk) : (domOk || dowOk);
  },

  validateCrontab(text, system) {
    const lines = text.split('\n');
    const errs = [];
    lines.forEach((l, i) => { if (i === lines.length - 1 && l === '') return; const r = this.parseCronLine(l, system); if (r.err) errs.push({ line: i + 1, msg: r.err }); });
    return errs;
  },

  crontabPath(user) { return `/var/spool/cron/crontabs/${user}`; },
  readCrontab(shell, user) { const n = shell.fs.lookup(this.crontabPath(user)); return n && n.type === 'file' ? n.content : null; },
  writeCrontab(shell, user, text) {
    const fs = shell.fs;
    for (const d of ['/var/spool/cron', '/var/spool/cron/crontabs']) if (!fs.lookup(d)) fs.mkdir(d, { owner: 'root', group: d.endsWith('crontabs') ? 'crontab' : 'root', mode: d.endsWith('crontabs') ? 0o1730 : 0o755 });
    fs.writeFile(this.crontabPath(user), text, { owner: user, group: 'crontab', mode: 0o600 });
  },

  async runCronMinute(shell, minuteMs) {
    const tz = Clock.tz(shell);
    const p = Clock.parts(minuteMs, tz);
    const jobs = [];
    const collect = (text, user, system, label) => {
      let env = {};
      for (const l of text.split('\n')) {
        const r = this.parseCronLine(l, system);
        if (r.env) env[r.env[0]] = r.env[1];
        if (r.when && this.cronMatches(r.when, p)) jobs.push({ user: r.user || user, cmd: r.cmd, label, env: { ...env } });
      }
    };
    const fs = shell.fs;
    const spool = fs.lookup('/var/spool/cron/crontabs');
    if (spool) for (const [u, nd] of Object.entries(spool.children)) if (nd.type === 'file' && Acct.user(fs, u)) collect(nd.content || '', u, false, u);
    const sys = fs.lookup('/etc/crontab'); if (sys && sys.type === 'file') collect(sys.content, 'root', true, '*system*');
    const dd = fs.lookup('/etc/cron.d');
    if (dd) for (const [n, nd] of Object.entries(dd.children).sort()) {
      if (nd.type !== 'file') continue;
      if (!/^[A-Za-z0-9_-]+$/.test(n)) continue;                    // names with dots are silently ignored by Debian/Ubuntu cron
      if (nd.owner !== 'root' || (nd.mode & 0o022)) { Journal.add(shell, { unit: 'cron.service', ident: 'cron', pid: 611, msg: `(*system*${n}) INSECURE MODE (mode 0644 expected) (/etc/cron.d/${n})`, prio: 4, facility: 'cron' }); continue; }
      collect(nd.content, 'root', true, '*system*' + n);
    }
    for (const j of jobs) {
      const pid = shell.nextPid++;
      Journal.add(shell, { unit: 'cron.service', ident: 'CRON', pid, prio: 6, msg: `(${j.user}) CMD (${j.cmd})`, facility: 'cron', ts: minuteMs });
      const cmd = j.cmd.replace(/(^|[^\\])%.*$/s, '$1').replace(/\\%/g, '%');
      const res = await Systemd.runAs(shell, j.user, cmd, { cwd: shell.homeOf(j.user), umask: 0o022 });
      if (res.out.trim()) Journal.add(shell, { unit: 'cron.service', ident: 'CRON', pid, prio: 6, msg: '(CRON) info (No MTA installed, discarding output)', facility: 'cron' });
    }
  },
};
window.Sched = Sched;

window.SYS_INIT.push(function startSched(shell) { Sched.st(shell); Sched.start(shell); });

window.FS_SEEDS = window.FS_SEEDS || [];
window.FS_SEEDS.push(function seedSched(fs, mk, mkfile) {
  mk('/var/spool/cron', { mode: 0o755 });
  mk('/var/spool/cron/crontabs', { mode: 0o1730, group: 'crontab' });
  mk('/var/spool/cron/atjobs', { mode: 0o1770, owner: 'daemon', group: 'daemon' });
  mk('/var/spool/cron/atspool', { mode: 0o1770, owner: 'daemon', group: 'daemon' });
  mkfile('/etc/at.deny', '', { mode: 0o644, group: 'daemon' });
  mkfile('/etc/crontab', '# /etc/crontab: system-wide crontab\n# Unlike any other crontab you don\'t have to run the `crontab\'\n# command to install the new version when you edit this file\n# and files in /etc/cron.d. These files also have username fields,\n# that none of the other crontabs do.\n\nSHELL=/bin/sh\n# You can also override PATH, but by default, newer versions inherit it from the environment\n#PATH=/usr/local/sbin:/usr/local/bin:/sbin:/bin:/usr/sbin:/usr/bin\n\n# Example of job definition:\n# .---------------- minute (0 - 59)\n# |  .------------- hour (0 - 23)\n# |  |  .---------- day of month (1 - 31)\n# |  |  |  .------- month (1 - 12) OR jan,feb,mar,apr ...\n# |  |  |  |  .---- day of week (0 - 6) (Sunday=0 or 7) OR sun,mon,tue,wed,thu,fri,sat\n# |  |  |  |  |\n# *  *  *  *  * user-name command to be executed\n17 *\t* * *\troot    cd / && run-parts --report /etc/cron.hourly\n25 6\t* * *\troot\ttest -x /usr/sbin/anacron || { cd / && run-parts --report /etc/cron.daily; }\n47 6\t* * 7\troot\ttest -x /usr/sbin/anacron || { cd / && run-parts --report /etc/cron.weekly; }\n52 6\t1 * *\troot\ttest -x /usr/sbin/anacron || { cd / && run-parts --report /etc/cron.monthly; }\n#\n', { mode: 0o644 });
  mk('/etc/cron.d'); mk('/etc/cron.hourly'); mk('/etc/cron.daily'); mk('/etc/cron.weekly'); mk('/etc/cron.monthly');
  mkfile('/etc/cron.d/e2scrub_all', '30 3 * * 0 root test -e /run/systemd/system || SERVICE_MODE=1 /usr/lib/x86_64-linux-gnu/e2fsprogs/e2scrub_all_cron\n10 3 * * * root test -e /run/systemd/system || SERVICE_MODE=1 /sbin/e2scrub_all -A -r\n', { mode: 0o644 });
  mkfile('/etc/cron.d/.placeholder', '# DO NOT EDIT OR REMOVE\n# This file is a simple placeholder to keep dpkg from removing this directory\n', { mode: 0o644 });
  for (const f of ['apt-compat', 'dpkg', 'logrotate', 'man-db']) mkfile('/etc/cron.daily/' + f, '#!/bin/sh\n# standard daily maintenance job: ' + f + '\nexit 0\n', { mode: 0o755 });
  mkfile('/etc/cron.weekly/man-db', '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  mkfile('/etc/cron.daily/.placeholder', '# DO NOT EDIT OR REMOVE\n', { mode: 0o644 });
  mk('/etc/tuned');
  mkfile('/etc/tuned/active_profile', 'virtual-guest\n', { mode: 0o644 });
  mkfile('/etc/tuned/profile_mode', 'auto\n', { mode: 0o644 });
  mkfile('/etc/tuned/tuned-main.conf', '# Global tuned configuration file.\ndaemon = 1\ndynamic_tuning = 0\nsleep_interval = 1\nupdate_interval = 10\nrecommend_command = 1\n', { mode: 0o644 });
  const profs = { 'accelerator-performance': 'Throughput performance based tuning with disabled higher latency STOP states', balanced: 'General non-specialized tuned profile', desktop: 'Optimize for the desktop use-case', 'hpc-compute': 'Optimize for HPC compute workloads', 'latency-performance': 'Optimize for deterministic performance at the cost of increased power consumption', 'network-latency': 'Optimize for deterministic performance at the cost of increased power consumption, focused on low latency network performance', 'network-throughput': 'Optimize for streaming network throughput, generally only necessary on older CPUs or 40G+ networks', powersave: 'Optimize for low power consumption', 'throughput-performance': 'Broadly applicable tuning that provides excellent performance across a variety of common server workloads', 'virtual-guest': 'Optimize for running inside a virtual guest', 'virtual-host': 'Optimize for running KVM guests' };
  for (const [n, s] of Object.entries(profs)) mkfile(`/usr/lib/tuned/${n}/tuned.conf`, `#\n# tuned configuration\n#\n\n[main]\nsummary=${s}\n`, { mode: 0o644 });
});

/* ============================ commands ============================ */
(function () {
  const dateFmt = (sh, ms) => Clock.format('%a %b %e %H:%M:%S %Y', ms, Clock.tz(sh));

  /* ----- at ----- */
  const atqLines = (ctx) => {
    const sh = ctx.shell, s = Sched.st(sh);
    return s.at.filter(j => ctx.user === 'root' || j.user === ctx.user).sort((a, b) => a.when - b.when || a.id - b.id).map(j => `${j.id}\t${dateFmt(sh, j.when)} ${j.queue} ${j.user}`);
  };
  async function atCmd(ctx, args) {
    const sh = ctx.shell, s = Sched.st(sh);
    let list = false, del = false, cat = false, file = null, tstamp = null, queue = 'a';
    const rest = [];
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (a === '-l') list = true; else if (a === '-d') del = true; else if (a === '-c') cat = true;
      else if (a === '-f') file = args[++i]; else if (a === '-t') tstamp = args[++i]; else if (a === '-q') queue = args[++i] || 'a';
      else if (a === '-m' || a === '-v' || a === '-M') continue;
      else rest.push(a);
    }
    if (list) { if (rest.length) { for (const l of atqLines(ctx).filter(x => rest.includes(x.split('\t')[0]))) ctx.out(l + '\n'); } else for (const l of atqLines(ctx)) ctx.out(l + '\n'); return 0; }
    if (del) return Commands.atrm.fn(ctx, rest);
    if (cat) {
      for (const id of rest) { const j = s.at.find(x => String(x.id) === id && (ctx.user === 'root' || x.user === ctx.user)); if (!j) { ctx.err(`at: ${id}: no such job\n`); return 1; } ctx.out(sh.fs.lookup('/var/spool/cron/atjobs/' + Sched.atFile(j)).content); }
      return 0;
    }
    // access control
    const allow = sh.fs.lookup('/etc/at.allow'), deny = sh.fs.lookup('/etc/at.deny');
    const names = (n) => n.content.split('\n').map(x => x.trim()).filter(Boolean);
    if (ctx.user !== 'root') {
      if (allow ? !names(allow).includes(ctx.user) : (deny && names(deny).includes(ctx.user))) { ctx.err('You do not have permission to use at.\n'); return 1; }
    }
    const now = Clock.now(sh), tz = Clock.tz(sh);
    let when;
    if (tstamp) {
      const m = /^(?:(\d{2})?(\d{2}))?(\d{2})(\d{2})(\d{2})(\d{2})(?:\.(\d{2}))?$/.exec(tstamp);
      if (!m) { ctx.err('at: invalid date format\n'); return 1; }
      const cy = Clock.parts(now, tz).year;
      const yy = m[2] ? (m[1] ? parseInt(m[1] + m[2], 10) : 2000 + parseInt(m[2], 10)) : cy;
      when = Cal.fromParts(yy, +m[3], +m[4], +m[5], +m[6], m[7] ? +m[7] : 0, tz);
    } else {
      if (!rest.length) { ctx.err('Usage: at [-V] [-q x] [-f file] [-mMlbv] timespec ...\n       at [-V] [-q x] [-f file] [-mMlbv] -t time\n       at -c job ...\n       atq [-V] [-q x]\n       atrm [-V] job ...\n       batch\n'); return 1; }
      when = Sched.parseAtTime(rest.join(' '), now, tz);
      if (when === null) { ctx.err('Garbled time\n'); return 1; }
    }
    if (when < now - 60000) { ctx.err('at: refusing to create job destined in the past\n'); return 1; }
    ctx.err('warning: commands will be executed using /bin/sh\n');
    let text = '';
    if (file) {
      const nd = sh.fs.lookup(sh.fs.norm(file, ctx.cwd, ctx.env.HOME));
      if (!nd || nd.type !== 'file') { ctx.err(`${file}: No such file or directory\n`); return 1; }
      text = nd.content;
    } else if (ctx.stdin) text = ctx.stdin;
    else if (sh.stdinFrames.length === 0 && ctx.term && ctx.term.readLine) {
      for (;;) { const l = await ctx.term.readLine('at> '); if (l === null || l === undefined) break; text += l + '\n'; }
      ctx.term.write('<EOT>\n');
    }
    if (!text.trim()) { ctx.err('Reading job from stdin, but no commands were given. Aborting.\n'); return 1; }
    s.seq++;
    const job = { id: s.seq, when: Math.floor(when / 60000) * 60000 + (tstamp ? 0 : 0), user: ctx.user, cmd: text.replace(/\n+$/, ''), queue };
    s.at.push(job);
    Sched.writeAtFile(sh, job);
    ctx.err(`job ${job.id} at ${dateFmt(sh, job.when)}\n`);
    return 0;
  }
  register('at', atCmd, 'at - queue, examine or delete jobs for later execution\n\nUsage: at TIME            then type the commands, finish with Ctrl+D\n       echo "COMMAND" | at TIME\n       at -f FILE TIME    run the commands in FILE\n       at -l              list pending jobs (same as atq)\n       at -d N            delete job N (same as atrm N)\n\nTIME examples: now + 5 minutes, 09:00, 4pm, noon, midnight, teatime (4 PM), tomorrow, 10:00 tomorrow, 14:30 12/25/2026\nThe job runs once, in about the minute you asked for. atd (the "at daemon") must be running.');
  register('batch', async (ctx, args) => atCmd(ctx, ['now', ...args]), 'batch - run commands when the load allows (here: like at now)');
  register('atq', async (ctx) => { for (const l of atqLines(ctx)) ctx.out(l + '\n'); return 0; }, 'atq - list the user\'s pending jobs\n\nUsage: atq\nEach line: job number, date and time it will run, queue (a), and the owner. Root sees everyone\'s jobs.');
  register('atrm', async (ctx, args) => {
    const sh = ctx.shell, s = Sched.st(sh);
    if (!args.length) { ctx.err('Usage: atrm [-V] job [job...]\n'); return 1; }
    let code = 0;
    for (const id of args.filter(a => !a.startsWith('-'))) {
      const j = s.at.find(x => String(x.id) === id && (ctx.user === 'root' || x.user === ctx.user));
      if (!j) { ctx.err(`Cannot find jobid ${id}\n`); code = 1; continue; }
      s.at = s.at.filter(x => x !== j); Sched.removeAtFile(sh, j);
    }
    return code;
  }, 'atrm - delete jobs, identified by their job number\n\nUsage: atrm JOB...   (find the numbers with atq)');

  /* ----- crontab ----- */
  register('crontab', async (ctx, args) => {
    const sh = ctx.shell;
    let user = ctx.user, mode = null, file = null;
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (a === '-u') { user = args[++i]; if (ctx.user !== 'root' && user !== ctx.user) { ctx.err(`must be privileged to use -u\n`); return 1; } if (!Acct.user(sh.fs, user)) { ctx.err(`crontab: user \`${user}' unknown\n`); return 1; } }
      else if (a === '-l' || a === '-r' || a === '-e') mode = a;
      else if (a === '-i') continue;
      else if (a.startsWith('-') && a !== '-') { ctx.err(`crontab: invalid option -- '${a.replace(/^-/, '')}'\nusage:\tcrontab [-u user] file\n\tcrontab [-u user] [ -e | -l | -r ]\n\t\t(default operation is replace, per 1003.2)\n\t-e\t(edit user's crontab)\n\t-l\t(list user's crontab)\n\t-r\t(delete user's crontab)\n\t-i\t(prompt before deleting user's crontab)\n`); return 1; }
      else file = a;
    }
    const cur = Sched.readCrontab(sh, user);
    if (mode === '-l') { if (cur === null) { ctx.err(`no crontab for ${user}\n`); return 1; } ctx.out(cur); return 0; }
    if (mode === '-r') {
      if (cur === null) { ctx.err(`no crontab for ${user}\n`); return 1; }
      sh.fs.remove(Sched.crontabPath(user));
      Journal.add(sh, { unit: 'cron.service', ident: 'crontab', pid: sh.nextPid++, msg: `(${user}) DELETE (${user})`, facility: 'cron' });
      return 0;
    }
    const install = (text, label) => {
      const errs = Sched.validateCrontab(text, false);
      if (errs.length) { for (const e of errs) ctx.err(`"${label}":${e.line}: ${e.msg}\n`); ctx.err("errors in crontab file, can't install.\n"); return false; }
      Sched.writeCrontab(sh, user, text.endsWith('\n') || !text ? text : text + '\n');
      Journal.add(sh, { unit: 'cron.service', ident: 'crontab', pid: sh.nextPid++, msg: `(${user}) REPLACE (${user})`, facility: 'cron' });
      return true;
    };
    if (mode === '-e') {
      if (cur === null) ctx.err(`no crontab for ${user} - using an empty one\n`);
      let seed = cur !== null ? cur : '# Edit this file to introduce tasks to be run by cron.\n#\n# Each task to run has to be defined through a single line\n# indicating with different fields when the task will be run\n# and what command to run for the task\n#\n# To define the time you can provide concrete values for\n# minute (m), hour (h), day of month (dom), month (mon),\n# and day of week (dow) or use \'*\' in these fields (for \'any\').\n#\n# Notice that tasks will be started based on the cron\'s system\n# daemon\'s notion of time and timezones.\n#\n# Output of the crontab jobs (including errors) is sent through\n# email to the user the crontab file belongs to (unless redirected).\n#\n# For example, you can run a backup of all your user accounts\n# at 5 a.m every week with:\n# 0 5 * * 1 tar -zcf /var/backups/home.tgz /home/\n#\n# For more information see the manual pages of crontab(5) and cron(8)\n#\n# m h  dom mon dow   command\n';
      for (;;) {
        const r = await ctx.term.openEditor('nano', `/tmp/crontab.${Math.random().toString(36).slice(2, 8)}/crontab`, seed, true);
        if (!r || !r.saved) { ctx.out('No modification made\n'); return 0; }
        if (install(r.content, '/tmp/crontab/crontab')) { ctx.out('crontab: installing new crontab\n'); return 0; }
        const ans = await ctx.term.readLine('Do you want to retry the same edit? (y/n) ');
        if (!/^y/i.test(ans || '')) { ctx.err('crontab: edits left in /tmp/crontab\n'); return 1; }
        seed = r.content;
      }
    }
    // replace from file or stdin
    let text;
    if (file === null || file === '-') {
      text = ctx.stdin;
      if (!text && sh.stdinFrames.length === 0 && ctx.term && ctx.term.readAllInput) text = await ctx.term.readAllInput();
      if (!text) { ctx.err('crontab: no input\n'); return 1; }
      return install(text, file === '-' ? '-' : '<stdin>') ? 0 : 1;
    }
    const nd = sh.fs.lookup(sh.fs.norm(file, ctx.cwd, ctx.env.HOME));
    if (!nd) { ctx.err(`${file}: No such file or directory\n`); return 1; }
    if (nd.type !== 'file') { ctx.err(`crontab: ${file}: Is a directory\n`); return 1; }
    if (!sh.fs.can(nd, 'r', ctx.user)) { ctx.err(`${file}: Permission denied\n`); return 1; }
    return install(nd.content, file) ? 0 : 1;
  }, 'crontab - maintain crontab files for individual users\n\nUsage: crontab -l          list your scheduled jobs\n       crontab -e          edit them in a text editor\n       crontab FILE        replace your jobs with the lines of FILE (use - for standard input)\n       crontab -r          remove all your jobs\n\nEach line:  MINUTE HOUR DAY-OF-MONTH MONTH DAY-OF-WEEK  COMMAND\n  *  every value      */10  every 10th      1,15  a list      1-5  a range\nExample: 30 2 * * * ~/backup.sh   runs every day at 02:30.   0 9 * * 1  runs Mondays at 09:00.\nAlso try the shortcuts @reboot @hourly @daily @weekly.');

  /* ----- run-parts ----- */
  register('run-parts', async (ctx, args) => {
    const sh = ctx.shell;
    const list = args.includes('--list') || args.includes('--test');
    const dir = args.filter(a => !a.startsWith('-')).pop();
    const nd = dir && sh.fs.lookup(sh.fs.norm(dir, ctx.cwd, ctx.env.HOME));
    if (!nd || nd.type !== 'dir') { ctx.err(`run-parts: ${dir}: No such file or directory\n`); return 1; }
    let code = 0;
    for (const [n, f] of Object.entries(nd.children).sort()) {
      if (f.type !== 'file' || !/^[A-Za-z0-9_-]+$/.test(n) || !(f.mode & 0o111)) continue;
      const path = sh.fs.norm(dir, ctx.cwd, ctx.env.HOME).replace(/\/$/, '') + '/' + n;
      if (list) { ctx.out(path + '\n'); continue; }
      const c = await sh.runCommand({ ...ctx }, [path]);
      if (c) code = c;
    }
    return code;
  }, 'run-parts - run scripts or programs in a directory\n\nUsage: run-parts [--list] DIRECTORY\nRuns every executable whose name has only letters, digits, underscores and hyphens.');

  /* ----- systemd-tmpfiles ----- */
  const parseAge = (s) => { if (!s || s === '-') return null; const m = /^~?(?:(\d+)d)?(?:(\d+)h)?(?:(\d+)m(?:in)?)?(?:(\d+)s)?$/.exec(s.replace(/^~/, '')); if (!m || (!m[1] && !m[2] && !m[3] && !m[4])) { const n = /^(\d+)$/.exec(s); return n ? parseInt(n[1], 10) * 1000 : null; } return ((+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0)) * 1000; };
  function tmpfilesConfigs(sh, onlyFiles) {
    if (onlyFiles.length) return onlyFiles.map(f => ({ path: f, node: sh.fs.lookup(f) }));
    const seen = {};
    for (const d of ['/usr/lib/tmpfiles.d', '/run/tmpfiles.d', '/etc/tmpfiles.d']) {
      const dir = sh.fs.lookup(d);
      if (dir) for (const [n, nd] of Object.entries(dir.children)) if (/\.conf$/.test(n) && nd.type === 'file') seen[n] = { path: `${d}/${n}`, node: nd };
    }
    return Object.keys(seen).sort().map(k => seen[k]);
  }
  register('systemd-tmpfiles', async (ctx, args) => {
    const sh = ctx.shell, fs = sh.fs;
    const flags = new Set(args.filter(a => a.startsWith('--')).map(a => a.replace(/=.*/, '')));
    const files = args.filter(a => !a.startsWith('-'));
    const prefix = (args.find(a => a.startsWith('--prefix=')) || '').slice(9);
    if (!flags.has('--create') && !flags.has('--clean') && !flags.has('--remove')) { ctx.err('systemd-tmpfiles: Need to specify at least one of --create, --clean, or --remove.\n'); return 1; }
    const cfgs = tmpfilesConfigs(sh, files.map(f => fs.norm(f, ctx.cwd, ctx.env.HOME)));
    let code = 0;
    const deny = (what, path) => { ctx.err(`Failed to ${what} "${path}": Permission denied\n`); code = 1; };
    const root = ctx.user === 'root';
    for (const cfg of cfgs) {
      if (!cfg.node) { ctx.err(`Failed to open "${cfg.path}": No such file or directory\n`); code = 1; continue; }
      const lines = cfg.node.content.split('\n');
      for (let ln = 0; ln < lines.length; ln++) {
        const raw = lines[ln].trim();
        if (!raw || raw[0] === '#') continue;
        const f = raw.match(/"[^"]*"|\S+/g);
        const type = f[0].replace(/[+!\-=~^]+$/g, ''), force = /\+/.test(f[0]);
        let path = f[1];
        if (!path || !/^[a-zA-Z]$/.test(type)) { ctx.err(`[${cfg.path}:${ln + 1}] Failed to parse line: Invalid argument\n`); code = 1; continue; }
        if (prefix && !path.startsWith(prefix)) continue;
        const mode = f[2] && f[2] !== '-' ? parseInt(f[2].replace(/^~/, ''), 8) : null;
        if (f[2] && f[2] !== '-' && isNaN(mode)) { ctx.err(`[${cfg.path}:${ln + 1}] Failed to parse mode '${f[2]}'.\n`); code = 1; continue; }
        const user = f[3] && f[3] !== '-' ? f[3] : 'root', group = f[4] && f[4] !== '-' ? f[4] : 'root';
        const age = parseAge(f[5]);
        const arg = f.slice(6).join(' ');
        const node = fs.lookup(path, false);
        if (flags.has('--create')) {
          if (!root) { if (/^[dDfFLw]$/.test(type) && !node) { deny('create directory or file', path); continue; } continue; }
          switch (type) {
            case 'd': case 'D': case 'v': case 'q': case 'Q':
              if (!node) { fs.mkdir(path, { owner: user, group, mode: mode === null ? 0o755 : mode }); }
              else if (node.type === 'dir') { if (mode !== null) node.mode = mode; node.owner = user; node.group = group; }
              break;
            case 'f': case 'F': if (!node || type === 'F') { fs.writeFile(path, arg ? arg.replace(/\\n/g, '\n') : '', { owner: user, group, mode: mode === null ? 0o644 : mode }); } else if (mode !== null) { node.mode = mode; node.owner = user; node.group = group; } break;
            case 'w': if (node && node.type === 'file') node.content += arg.replace(/\\n/g, '\n'); break;
            case 'L': if (!node || force) { if (node) fs.remove(path); fs.symlink(path, arg || path, { owner: user, group, mode: 0o777 }); } break;
            case 'z': case 'Z': if (node) { if (mode !== null) node.mode = mode; node.owner = user; node.group = group; } break;
            default: break;
          }
        }
        if (flags.has('--remove') && root && (type === 'r' || type === 'R') && node) { const info = fs.parentOf(path); fs.remove(path); void info; }
        if (flags.has('--clean') && root && age !== null && node && node.type === 'dir' && /^[dDqQe]$/.test(type)) {
          const cutoff = Clock.now(sh) - age;
          const sweep = (dirPath, dir) => { for (const [n, ch] of Object.entries(dir.children)) { const p = dirPath + '/' + n; if (ch.type === 'dir') { sweep(p, ch); if (!Object.keys(ch.children).length && ch.mtime < cutoff) fs.remove(p); } else if (ch.mtime < cutoff) fs.remove(p); } };
          sweep(path.replace(/\/$/, ''), node);
        }
      }
    }
    return code;
  }, 'systemd-tmpfiles - create, delete and clean up volatile and temporary files and directories\n\nUsage: sudo systemd-tmpfiles --create [FILE]    create what the config files describe\n       sudo systemd-tmpfiles --clean [FILE]     delete old files (the "age" field)\n       sudo systemd-tmpfiles --remove [FILE]\n\nConfig lines (in /etc/tmpfiles.d/NAME.conf):  TYPE PATH MODE USER GROUP AGE\n  d = directory,  f = file,  L = symlink,  r = remove.   Example:  d /run/momentary 0700 root root 30s');

  /* ----- tuned-adm ----- */
  register('tuned-adm', async (ctx, args) => {
    const sh = ctx.shell, fs = sh.fs;
    const sub = args[0] || 'help';
    const dir = fs.lookup('/usr/lib/tuned');
    const profiles = dir ? Object.keys(dir.children).sort() : [];
    const summary = (n) => { const f = fs.lookup(`/usr/lib/tuned/${n}/tuned.conf`); const m = f && /summary=(.*)/.exec(f.content); return m ? m[1] : ''; };
    const active = () => { const f = fs.lookup('/etc/tuned/active_profile'); return f ? f.content.trim() : ''; };
    const running = Systemd.rt(sh, 'tuned.service').active === 'active';
    const needDaemon = () => { if (!running) { ctx.err('Cannot talk to Tuned daemon via DBus. Is Tuned daemon running?\n'); return true; } return false; };
    switch (sub) {
      case 'active': { if (needDaemon()) return 1; const a = active(); ctx.out(a ? `Current active profile: ${a}\n` : 'No current active profile.\n'); return 0; }
      case 'list': { if (needDaemon()) return 1; ctx.out('Available profiles:\n' + profiles.map(n => `- ${n.padEnd(28)}- ${summary(n)}`).join('\n') + '\n'); const a = active(); ctx.out(a ? `Current active profile: ${a}\n` : 'No current active profile.\n'); return 0; }
      case 'recommend': ctx.out('virtual-guest\n'); return 0;
      case 'profile_info': { const n = args[1] || active(); if (!profiles.includes(n)) { ctx.err(`Requested profile '${n}' doesn't exist.\n`); return 1; } ctx.out(`Profile name:\n${n}\n\n\nProfile summary:\n${summary(n)}\n\n\nProfile description:\n\n`); return 0; }
      case 'verify': if (needDaemon()) return 1; ctx.out('Verification succeeded, current system settings match the preset profile.\nSee TuneD log file (\'/var/log/tuned/tuned.log\') for details.\n'); return 0;
      case 'profile': case 'off': case 'auto_profile': {
        if (needDaemon()) return 1;
        if (ctx.user !== 'root') { ctx.err('Failed to set profile: Interactive authentication required.\n'); return 1; }
        if (sub === 'off') { fs.writeFile('/etc/tuned/active_profile', '', { owner: 'root', group: 'root', mode: 0o644 }); return 0; }
        const wanted = sub === 'auto_profile' ? ['virtual-guest'] : args.slice(1);
        if (!wanted.length) { ctx.err('Usage: tuned-adm profile [profile_name]...\n'); return 1; }
        const bad = wanted.filter(n => !profiles.includes(n));
        if (bad.length) { ctx.err(`Invalid profile: ${bad.join(', ')}\n`); return 1; }
        fs.writeFile('/etc/tuned/active_profile', wanted.join(' ') + '\n', { owner: 'root', group: 'root', mode: 0o644 });
        fs.writeFile('/etc/tuned/profile_mode', (sub === 'auto_profile' ? 'auto' : 'manual') + '\n', { owner: 'root', group: 'root', mode: 0o644 });
        Systemd.log(sh, 'tuned.service', `Active profile: ${wanted.join(' ')}`, { ident: 'tuned', pid: Systemd.rt(sh, 'tuned.service').mainPid });
        return 0;
      }
      default:
        ctx.out('Usage: tuned-adm [list | active | profile NAME | recommend | verify | off]\n');
        return sub === 'help' ? 0 : 1;
    }
  }, 'tuned-adm - command line tool for switching between different tuning profiles\n\nUsage: tuned-adm list          show the available profiles\n       tuned-adm active        show the profile in use\n       sudo tuned-adm profile NAME   switch profile (e.g. powersave, throughput-performance, balanced)\n       tuned-adm recommend     profile that suits this machine\n\nThe tuned service must be running.');
})();

/* tuned is a service too */
window.SYSTEMD_VENDOR.push({ name: 'tuned.service', desc: 'Dynamic System Tuning Daemon', enabled: true, active: true, preset: 'enabled',
  text: '[Unit]\nDescription=Dynamic System Tuning Daemon\nAfter=systemd-sysctl.service network.target dbus.service\nDocumentation=man:tuned(8) man:tuned.conf(5) man:tuned-adm(8)\n\n[Service]\nType=dbus\nBusName=com.redhat.tuned\nExecStart=/usr/sbin/tuned -l -P\nRestart=on-failure\n\n[Install]\nWantedBy=multi-user.target\n',
  daemon: { comm: 'tuned', args: '/usr/bin/python3 /usr/sbin/tuned -l -P', user: 'root', restart: 'on-failure', mem: 1.5, rss: 60000, vsz: 425000 } });
