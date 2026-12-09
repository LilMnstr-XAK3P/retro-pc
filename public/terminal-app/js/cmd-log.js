/* Logging tools on top of the journal model (journal.js): journalctl and logger.
   Every entry in /var/log/syslog or /var/log/auth.log is also in the journal, so grep and journalctl agree. */
'use strict';

window.FS_SEEDS = window.FS_SEEDS || [];
window.FS_SEEDS.push(function seedLogs(fs, mk, mkfile) {
  mk('/var/log/journal'); mk('/var/log/journal/3f6a8c1d2b4e4a7f9c0d5e6b7a8c9d01');
  mkfile('/var/log/journal/3f6a8c1d2b4e4a7f9c0d5e6b7a8c9d01/system.journal', '', { mode: 0o640, group: 'systemd-journal' });
  mkfile('/var/log/kern.log', '', { mode: 0o640, owner: 'syslog', group: 'adm' });
  mkfile('/etc/systemd/journald.conf', '# This file is part of systemd.\n#\n# Entries in this file show the compile time defaults.\n# You can change settings by editing this file.\n# Defaults can be restored by simply deleting this file.\n#\n# See journald.conf(5) for details.\n\n[Journal]\n#Storage=auto\n#Compress=yes\n#Seal=yes\n#SplitMode=uid\n#SyncIntervalSec=5m\n#RateLimitIntervalSec=30s\n#RateLimitBurst=10000\n#SystemMaxUse=\n#SystemKeepFree=\n#SystemMaxFileSize=\n#SystemMaxFiles=100\n#RuntimeMaxUse=\n#MaxRetentionSec=\n#MaxFileSec=1month\n#ForwardToSyslog=yes\n', { mode: 0o644 });
});

(function () {
  const PRIO = ['emerg', 'alert', 'crit', 'err', 'warning', 'notice', 'info', 'debug'];
  const BOOT_IDS = { '-1': '5b1e0c7a3d9f4e2a8c6b0d1f7e3a9c42', '0': 'c8d2f0a1b7e44a3d9e5c1f6a0b2d7e83' };
  const persistent = (sh) => Journal.persistent(sh);

  function parseWhen(str, sh) {
    const s = String(str).trim().toLowerCase();
    const now = Clock.now(sh), tz = Clock.tz(sh);
    const p = Clock.parts(now, tz);
    if (s === 'now') return now;
    if (s === 'today') return Cal.fromParts(p.year, p.month, p.day, 0, 0, 0, tz);
    if (s === 'yesterday') return Cal.fromParts(p.year, p.month, p.day - 1, 0, 0, 0, tz);
    if (s === 'tomorrow') return Cal.fromParts(p.year, p.month, p.day + 1, 0, 0, 0, tz);
    let m;
    const units = { s: 1, sec: 1, second: 1, seconds: 1, m: 60, min: 60, minute: 60, minutes: 60, h: 3600, hr: 3600, hour: 3600, hours: 3600, d: 86400, day: 86400, days: 86400, w: 604800, week: 604800, weeks: 604800 };
    if ((m = /^(\d+)\s*([a-z]+)\s+ago$/.exec(s)) && units[m[2]]) return now - parseInt(m[1], 10) * units[m[2]] * 1000;
    if ((m = /^([-+])\s*(\d+)\s*([a-z]*)$/.exec(s)) && units[m[3] || 's']) return now + (m[1] === '-' ? -1 : 1) * parseInt(m[2], 10) * units[m[3] || 's'] * 1000;
    if ((m = /^(\d{4})-(\d{2})-(\d{2})(?:[ t](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(s))) return Cal.fromParts(+m[1], +m[2], +m[3], m[4] ? +m[4] : 0, m[5] ? +m[5] : 0, m[6] ? +m[6] : 0, tz);
    if ((m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(s))) return Cal.fromParts(p.year, p.month, p.day, +m[1], +m[2], m[3] ? +m[3] : 0, tz);
    return null;
  }

  function fmt(sh, e, mode, utc) {
    const tz = utc ? 'UTC' : Clock.tz(sh);
    const tag = e.pid ? `${e.ident}[${e.pid}]` : e.ident;
    if (mode === 'cat') return e.msg;
    if (mode === 'short-iso') return `${Clock.format('%Y-%m-%dT%H:%M:%S%z', e.ts, tz)} ${e.host} ${tag}: ${e.msg}`;
    if (mode === 'short-precise') return `${Clock.format('%b %e %H:%M:%S', e.ts, tz)}.${String(e.ts % 1000).padStart(3, '0')}${String(Math.abs(e.ts * 7) % 1000).padStart(3, '0')} ${e.host} ${tag}: ${e.msg}`;
    if (mode === 'short-full') return `${Clock.format('%a %Y-%m-%d %H:%M:%S %Z', e.ts, tz)} ${e.host} ${tag}: ${e.msg}`;
    if (mode === 'json' || mode === 'json-pretty') {
      const o = { __REALTIME_TIMESTAMP: String(e.ts * 1000), _BOOT_ID: BOOT_IDS[String(e.boot)] || BOOT_IDS['0'], PRIORITY: String(e.prio), SYSLOG_FACILITY: '3', SYSLOG_IDENTIFIER: e.ident, _HOSTNAME: e.host, MESSAGE: e.msg };
      if (e.pid) o._PID = String(e.pid);
      if (e.unit) o._SYSTEMD_UNIT = e.unit;
      return mode === 'json' ? JSON.stringify(o) : JSON.stringify(o, null, 4);
    }
    return `${Clock.format('%b %e %H:%M:%S', e.ts, tz)} ${e.host} ${tag}: ${e.msg}`;
  }

  register('journalctl', async (ctx, args) => {
    const sh = ctx.shell;
    const o = { units: [], idents: [], matches: [], prio: null, boot: null, since: null, until: null, n: null, mode: 'short', grep: null, flags: new Set(), field: null };
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      const val = (inline) => (inline !== undefined ? inline : args[++i]);
      if (a.startsWith('--')) {
        const eq = a.indexOf('='); const name = eq === -1 ? a.slice(2) : a.slice(2, eq); const iv = eq === -1 ? undefined : a.slice(eq + 1);
        if (name === 'unit') o.units.push(val(iv)); else if (name === 'identifier') o.idents.push(val(iv)); else if (name === 'priority') o.prio = val(iv);
        else if (name === 'since') o.since = val(iv); else if (name === 'until') o.until = val(iv); else if (name === 'lines') o.n = parseInt(val(iv), 10);
        else if (name === 'output') o.mode = val(iv); else if (name === 'grep') o.grep = val(iv); else if (name === 'field') o.field = val(iv);
        else if (name === 'boot') { o.boot = (iv !== undefined ? iv : (/^-?\d+$/.test(args[i + 1] || '') ? args[++i] : '0')); }
        else if (['vacuum-size', 'vacuum-time', 'vacuum-files'].includes(name)) o.flags.add('vacuum:' + (iv || ''));
        else if (name === 'directory' || name === 'file' || name === 'root' || name === 'cursor' || name === 'after-cursor') val(iv);
        else o.flags.add(name);
        continue;
      }
      if (a.startsWith('-') && a.length > 1) {
        for (let k = 1; k < a.length; k++) {
          const c = a[k]; const rest = a.slice(k + 1);
          if ('utpSUnogFD'.includes(c)) {
            const v = rest || args[++i];
            if (c === 'u') o.units.push(v); else if (c === 't') o.idents.push(v); else if (c === 'p') o.prio = v; else if (c === 'S') o.since = v; else if (c === 'U') o.until = v;
            else if (c === 'n') o.n = parseInt(v, 10); else if (c === 'o') o.mode = v; else if (c === 'g') o.grep = v; else if (c === 'F') o.field = v;
            break;
          }
          if (c === 'b') { o.boot = rest || (/^-?\d+$/.test(args[i + 1] || '') ? args[++i] : '0'); break; }
          if (c === 'k') o.flags.add('dmesg'); else if (c === 'r') o.flags.add('reverse'); else if (c === 'f') o.flags.add('follow'); else if (c === 'q') o.flags.add('quiet'); else if (c === 'e') o.flags.add('pager-end'); else o.flags.add(c);
        }
        continue;
      }
      o.matches.push(a);
    }
    const root = ctx.user === 'root';
    const canSee = root || Acct.groupsOf(sh.fs, ctx.user).some(g => ['adm', 'systemd-journal', 'sudo'].includes(g));

    // ----- maintenance actions -----
    if (o.flags.has('disk-usage')) { ctx.out(`Archived and active journals take up ${persistent(sh) ? '24.0M' : '8.0M'} in the file system.\n`); return 0; }
    if (o.flags.has('list-boots')) {
      const bootsAll = [-1, 0].filter(b => b === 0 || persistent(sh));
      const times = (b) => { const es = Journal.entries(sh).filter(e => e.boot === b); return [es[0].ts, es[es.length - 1].ts]; };
      ctx.out(bootsAll.map(b => { const [t0, t1] = times(b); return `${String(b).padStart(2)} ${BOOT_IDS[String(b)]} ${Clock.format('%a %Y-%m-%d %H:%M:%S %Z', t0, Clock.tz(sh))}—${Clock.format('%a %Y-%m-%d %H:%M:%S %Z', t1, Clock.tz(sh))}`; }).join('\n') + '\n');
      return 0;
    }
    if ([...o.flags].some(f => f.startsWith('vacuum:'))) {
      if (!root) { ctx.err('Failed to vacuum: Permission denied\n'); return 1; }
      ctx.out(`Vacuuming done, freed 0B of archived journals from /var/log/journal/3f6a8c1d2b4e4a7f9c0d5e6b7a8c9d01.\n`);
      return 0;
    }
    if (o.flags.has('flush') || o.flags.has('rotate') || o.flags.has('sync')) { if (!root) { ctx.err(`Failed to ${o.flags.has('flush') ? 'flush' : 'rotate'} journal: Interactive authentication required.\n`); return 1; } if (o.flags.has('flush') && Journal.persistent(sh) && !sh.fs.lookup('/var/log/journal')) { sh.fs.mkdir('/var/log/journal', { owner: 'root', group: 'systemd-journal', mode: 0o2755 }); } return 0; }
    if (o.flags.has('verify')) { ctx.out('PASS: /var/log/journal/3f6a8c1d2b4e4a7f9c0d5e6b7a8c9d01/system.journal\n'); return 0; }

    // ----- select entries -----
    let list = Journal.entries(sh).slice();
    const vis = persistent(sh) ? [-1, 0] : [0];
    let bootNum = null;
    if (o.boot !== null) {
      const b = parseInt(o.boot, 10);
      bootNum = b > 0 ? vis[b - 1] : vis[vis.length - 1 + b];          // 1 = oldest recorded boot; 0 = this boot; -1 = the one before
      if (bootNum === undefined) { ctx.err('No journal boot entry found from the specified boot offset.\n'); return 1; }
      list = list.filter(e => e.boot === bootNum);
    } else list = list.filter(e => vis.includes(e.boot));
    if (!canSee) { list = []; if (!o.flags.has('quiet')) ctx.out("Hint: You are currently not seeing messages from other users and the system.\n      Users in groups 'adm', 'systemd-journal' can see all messages.\n      Pass -q to turn off this notice.\n"); }
    const unitNames = o.units.map(u => Systemd.resolve(sh, u));
    if (o.flags.has('dmesg')) list = list.filter(e => e.facility === 'kern' || e.ident === 'kernel');
    if (unitNames.length) list = list.filter(e => unitNames.includes(e.unit) || (e.ident === 'systemd' && unitNames.some(u => (e.msg || '').includes(u) && !e.unit)));
    if (o.idents.length) list = list.filter(e => o.idents.includes(e.ident));
    for (const mt of o.matches) {
      const m = /^([A-Z_]+)=(.*)$/.exec(mt);
      if (m) {
        const [, k, v] = m;
        list = list.filter(e => (k === '_PID' ? String(e.pid) === v : k === '_SYSTEMD_UNIT' ? e.unit === v : k === 'SYSLOG_IDENTIFIER' || k === '_COMM' ? e.ident === v : k === 'PRIORITY' ? String(e.prio) === v : k === '_UID' ? true : true));
      } else if (mt.startsWith('/')) { const base = mt.split('/').pop(); list = list.filter(e => e.ident === base || (e.unit && e.unit.startsWith(base))); }
    }
    if (o.prio !== null) {
      const parts = String(o.prio).split('..');
      const pn = (x) => (/^\d$/.test(x) ? parseInt(x, 10) : PRIO.indexOf(x));
      const hi = pn(parts[parts.length - 1]), lo = parts.length === 2 ? pn(parts[0]) : 0;
      if (parts.some(x => pn(x) < 0)) { ctx.err(`Unknown log level ${o.prio}\n`); return 1; }
      list = list.filter(e => e.prio <= Math.max(hi, lo) && e.prio >= Math.min(hi, lo) || (parts.length === 1 && e.prio <= hi));
    }
    if (o.since !== null) { const t = parseWhen(o.since, sh); if (t === null) { ctx.err(`Failed to parse timestamp: ${o.since}\n`); return 1; } list = list.filter(e => e.ts >= t); }
    if (o.until !== null) { const t = parseWhen(o.until, sh); if (t === null) { ctx.err(`Failed to parse timestamp: ${o.until}\n`); return 1; } list = list.filter(e => e.ts <= t); }
    if (o.grep) { let re; try { re = new RegExp(o.grep, /[A-Z]/.test(o.grep) ? '' : 'i'); } catch (e) { ctx.err(`Failed to compile regular expression: ${o.grep}\n`); return 1; } list = list.filter(e => re.test(e.msg)); }
    list.sort((a, b) => a.boot - b.boot || a.ts - b.ts);

    if (o.field) {
      const f = { _SYSTEMD_UNIT: 'unit', SYSLOG_IDENTIFIER: 'ident', _COMM: 'ident', _PID: 'pid', PRIORITY: 'prio', _HOSTNAME: 'host' }[o.field];
      if (!f) { ctx.err('Failed to list field values: Invalid argument\n'); return 1; }
      ctx.out([...new Set(list.map(e => e[f]).filter(v => v !== null && v !== undefined))].sort().join('\n') + '\n');
      return 0;
    }

    const follow = o.flags.has('follow');
    let n = o.n !== null && !isNaN(o.n) ? o.n : (follow ? 10 : null);
    if (n !== null) list = list.slice(-n);
    if (o.flags.has('reverse')) list.reverse();
    const utc = o.flags.has('utc');
    if (!list.length) { ctx.out('-- No entries --\n'); return 0; }
    const lines = [];
    if (!o.flags.has('quiet') && !['cat', 'json', 'json-pretty'].includes(o.mode)) {
      const all = Journal.entries(sh).filter(e => vis.includes(e.boot));
      lines.push(`-- Journal begins at ${Clock.format('%a %Y-%m-%d %H:%M:%S %Z', all[0].ts, Clock.tz(sh))}, ends at ${Clock.format('%a %Y-%m-%d %H:%M:%S %Z', Clock.now(sh), Clock.tz(sh))}. --`);
    }
    let lastBoot = null;
    for (const e of list) {
      if (lastBoot !== null && e.boot !== lastBoot && !o.flags.has('quiet') && o.mode === 'short') lines.push(`-- Boot ${BOOT_IDS[String(e.boot)]} --`);
      lastBoot = e.boot;
      lines.push(fmt(sh, e, o.mode, utc));
    }
    ctx.out(lines.join('\n') + '\n');
    if (follow) {
      let seen = Journal.entries(sh).length;
      while (!(ctx.ctrl && ctx.ctrl.killed)) {
        await new Promise(r => setTimeout(r, 400));
        if (ctx.ctrl && ctx.ctrl.paused) await ctx.ctrl.waitResume();
        const all = Journal.entries(sh);
        if (all.length > seen) { for (const e of all.slice(seen)) if (!unitNames.length || unitNames.includes(e.unit)) ctx.term.write(fmt(sh, e, o.mode, utc) + '\n'); seen = all.length; }
      }
      return 130;
    }
    return 0;
  }, 'journalctl - query the systemd journal\n\nUsage: journalctl [OPTIONS] [MATCHES]\n\n  -u UNIT          entries from one service, e.g.  journalctl -u ssh\n  -b [N]           this boot (-b), the previous boot (-b -1)\n  -n N             only the last N lines\n  -r               newest first\n  -f               follow new entries (Ctrl+C to stop)\n  -p LEVEL         priority and worse: emerg alert crit err warning notice info debug\n  -k               kernel messages\n  -t TAG           messages from one program (syslog identifier)\n  -g PATTERN       lines matching a pattern\n  --since/--until  e.g. --since "1 hour ago", --since today, --since "2026-11-19 09:00"\n  -o FORMAT        short, short-iso, cat, json\n  --list-boots     which boots are recorded\n  --disk-usage     how much space the journal uses\n\nSystem logs are only readable by root and members of the adm / systemd-journal groups.');

  /* ----- logger ----- */
  register('logger', async (ctx, args) => {
    const sh = ctx.shell;
    let prio = 'user.notice', tag = null, withPid = false, file = null;
    const words = [];
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (a === '-p' || a === '--priority') prio = args[++i]; else if (a === '-t' || a === '--tag') tag = args[++i]; else if (a === '-i') withPid = true;
      else if (a === '-f' || a === '--file') file = args[++i]; else if (a === '-s' || a === '--stderr') words.stderr = true;
      else if (a === '--') { words.push(...args.slice(i + 1)); break; }
      else if (a.startsWith('-') && a.length > 1 && !words.length) { ctx.err(`logger: invalid option -- '${a.replace(/^-+/, '')}'\nTry 'logger --help' for more information.\n`); return 1; }
      else words.push(a);
    }
    let [fac, lvl] = prio.includes('.') ? prio.split('.') : ['user', prio];
    const facilities = ['kern', 'user', 'mail', 'daemon', 'auth', 'syslog', 'lpr', 'news', 'uucp', 'cron', 'authpriv', 'ftp', 'local0', 'local1', 'local2', 'local3', 'local4', 'local5', 'local6', 'local7'];
    const levels = { emerg: 0, panic: 0, alert: 1, crit: 2, err: 3, error: 3, warning: 4, warn: 4, notice: 5, info: 6, debug: 7 };
    if (!facilities.includes(fac) || levels[lvl] === undefined) { ctx.err(`logger: unknown priority name: ${prio}\n`); return 1; }
    let msg = words.join(' ');
    if (file) { const nd = sh.fs.lookup(sh.fs.norm(file, ctx.cwd, ctx.env.HOME)); if (!nd) { ctx.err(`logger: cannot open ${file}: No such file or directory\n`); return 1; } msg = nd.content.replace(/\n$/, ''); }
    if (!msg && ctx.stdin) msg = ctx.stdin.replace(/\n$/, '');
    if (!msg) return 0;
    for (const m of msg.split('\n')) Journal.add(sh, { ident: tag || ctx.user, pid: withPid ? sh.nextPid++ : null, prio: levels[lvl], msg: m, facility: fac === 'authpriv' ? 'auth' : fac });
    if (words.stderr) ctx.err(`${tag || ctx.user}: ${msg}\n`);
    return 0;
  }, 'logger - make entries in the system log\n\nUsage: logger [-t TAG] [-p FACILITY.LEVEL] [-i] MESSAGE...\n\nThe entry appears in /var/log/syslog and in journalctl. Examples:\n  logger "backup complete"\n  logger -t mybackup -p user.err "backup failed"\n  logger -p auth.info "test login message"   (goes to /var/log/auth.log)');
})();
