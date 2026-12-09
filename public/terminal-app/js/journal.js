/* System log model shared by services, `logger`, journalctl and /var/log/syslog.
   Every message is a journal entry; entries are also appended to the classic log files
   the way rsyslog does, so grep on /var/log/syslog and journalctl always agree. */
'use strict';

const Journal = {
  entries(shell) { return shell.sys.journal; },

  // e: { unit, ident, pid, prio (0-7), msg, ts, boot }
  add(shell, e) {
    const entry = {
      ts: e.ts || Clock.now(shell), host: shell.env.HOSTNAME || 'linuxlab',
      unit: e.unit || null, ident: e.ident || (e.unit ? e.unit.replace(/\.service$/, '') : 'unknown'),
      pid: e.pid || null, prio: e.prio === undefined ? 6 : e.prio, msg: e.msg, boot: e.boot === undefined ? 0 : e.boot,
      facility: e.facility || 'daemon',
    };
    shell.sys.journal.push(entry);
    entry.file = e.file || null;
    if (entry.boot === 0 && !e.noFile) this.appendFile(shell, entry);
    return entry;
  },

  stamp(ms, shell) { return Clock.format('%b %e %H:%M:%S', ms, Clock.tz(shell)); },

  syslogLine(shell, e) {
    const tag = e.pid ? `${e.ident}[${e.pid}]` : e.ident;
    return `${this.stamp(e.ts, shell)} ${e.host} ${tag}: ${e.msg}\n`;
  },

  /* ---- rsyslog: which message goes to which file ---- */
  FAC: { kern: 0, user: 1, mail: 2, daemon: 3, auth: 4, syslog: 5, lpr: 6, news: 7, uucp: 8, cron: 9, authpriv: 10, ftp: 11, local0: 16, local1: 17, local2: 18, local3: 19, local4: 20, local5: 21, local6: 22, local7: 23 },
  LVL: { emerg: 0, panic: 0, alert: 1, crit: 2, err: 3, error: 3, warning: 4, warn: 4, notice: 5, info: 6, debug: 7 },
  parseRsyslog(shell) {
    const rules = [];
    const files = [];
    const main = shell.fs.lookup('/etc/rsyslog.conf'); if (main && main.type === 'file') files.push(main.content);
    const dir = shell.fs.lookup('/etc/rsyslog.d');
    if (dir) for (const [n, nd] of Object.entries(dir.children).sort()) if (/\.conf$/.test(n) && nd.type === 'file') files.push(nd.content);
    for (const text of files) for (const raw of text.split('\n')) {
      const l = raw.trim();
      if (!l || l[0] === '#' || l[0] === '$' || /^(module|global|input|template|action|if|main_queue|:)/.test(l)) continue;
      const m = /^(\S+)\s+(-?\/\S+)\s*$/.exec(l);
      if (!m) continue;
      const sels = m[1].split(';').map(sel => {
        const p = sel.lastIndexOf('.'); if (p < 0) return null;
        const facs = sel.slice(0, p).split(',').map(x => x.trim()); let lv = sel.slice(p + 1); let mode = 'ge';
        if (lv[0] === '=') { mode = 'eq'; lv = lv.slice(1); } else if (lv[0] === '!') { mode = 'not'; lv = lv.slice(1); }
        return { facs, lv, mode, none: lv === 'none' };
      }).filter(Boolean);
      rules.push({ sels, path: m[2].replace(/^-/, '') });
    }
    return rules;
  },
  ruleMatches(rule, fac, prio) {
    let hit = false;
    for (const s of rule.sels) {
      const facOk = s.facs.includes('*') || s.facs.includes(fac);
      if (!facOk) continue;
      if (s.none) { hit = false; continue; }
      const lv = s.lv === '*' ? 7 : this.LVL[s.lv];
      if (lv === undefined) continue;
      const ok = s.mode === 'eq' ? prio === lv : s.mode === 'not' ? prio > lv : prio <= lv;
      if (ok) hit = true;
    }
    return hit;
  },
  appendFile(shell, e) {
    const files = [];
    if (e.file) files.push(e.file);
    else {
      if (Systemd.rt(shell, 'rsyslog.service').active !== 'active') return;      // no rsyslog, no classic log files
      const rules = shell.sys.rsyslogApplied || (shell.sys.rsyslogApplied = this.parseRsyslog(shell));
      const fac = e.facility === 'auth' ? 'auth' : e.facility;
      for (const r of rules) if (this.ruleMatches(r, fac, e.prio) && !files.includes(r.path)) files.push(r.path);
    }
    for (const file of files) {
      let f = shell.fs.lookup(file);
      if (!f) { const dir = file.replace(/\/[^/]*$/, '') || '/'; if (shell.fs.lookup(dir)) f = shell.fs.writeFile(file, '', { owner: 'syslog', group: 'adm', mode: 0o640 }); }
      if (f && f.type === 'file') f.content += this.syslogLine(shell, e);
    }
  },
  /* ---- journald: does the journal survive a reboot? ---- */
  parseJournald(shell) {
    const f = shell.fs.lookup('/etc/systemd/journald.conf'); let sec = null; let storage = 'auto';
    if (f && f.type === 'file') for (const raw of f.content.split('\n')) { const l = raw.trim(); if (!l || l[0] === '#' || l[0] === ';') continue; const m = /^\[(\w+)\]$/.exec(l); if (m) { sec = m[1]; continue; } const kv = /^Storage\s*=\s*(\w+)/i.exec(l); if (kv && sec === 'Journal') storage = kv[1].toLowerCase(); }
    return storage;
  },
  persistent(shell) {
    const st = shell.sys.journaldStorage || 'auto';
    const d = shell.fs.lookup('/var/log/journal');
    if (st === 'volatile' || st === 'none') return false;
    if (st === 'persistent') return true;
    return !!d && d.type === 'dir';
  },
};
window.Journal = Journal;

/* The journal on a freshly booted machine: previous boot (-1) and the current boot (0). */
window.SYS_INIT.push(function seedJournal(shell) {
  const boot0 = shell.sys.bootTime;
  const boot1 = boot0 - 26 * 3600 * 1000;      // yesterday's boot
  const add = (boot, offsetSec, unit, ident, pid, prio, msg, facility) => {
    const base = boot === 0 ? boot0 : boot1;
    shell.sys.journal.push({ ts: base + offsetSec * 1000, host: 'linuxlab', unit, ident, pid, prio, msg, boot, facility: facility || 'daemon' });
  };
  // ---- previous boot ----
  add(-1, 0, null, 'kernel', null, 6, 'Linux version 5.15.0-105-generic (buildd@lcy02-amd64-007) (gcc (Ubuntu 11.4.0-1ubuntu1~22.04) 11.4.0, GNU ld (GNU Binutils for Ubuntu) 2.38) #115-Ubuntu SMP Mon Apr 15 09:52:04 UTC 2024 (Ubuntu 5.15.0-105.115-generic 5.15.143)', 'kern');
  add(-1, 6, 'systemd-journald.service', 'systemd-journald', 312, 6, 'Journal started');
  add(-1, 12, 'ssh.service', 'sshd', 701, 6, 'Server listening on 0.0.0.0 port 22.');
  add(-1, 41, 'apache2.service', 'apache2', 934, 3, 'AH00526: Syntax error on line 12 of /etc/apache2/sites-enabled/000-default.conf:');
  add(-1, 41, 'apache2.service', 'systemd', 1, 3, 'apache2.service: Failed with result \'exit-code\'.');
  add(-1, 43, null, 'kernel', null, 3, 'EXT4-fs (vdb1): Remounting filesystem read-only', 'kern');
  add(-1, 90, 'ssh.service', 'sshd', 1102, 6, 'Accepted password for student from 10.0.2.2 port 51522 ssh2', 'auth');
  add(-1, 3600, 'ssh.service', 'sshd', 2210, 5, 'Failed password for invalid user admin from 203.0.113.50 port 40222 ssh2', 'auth');
  add(-1, 80000, null, 'systemd', 1, 6, 'Reached target Shutdown.');
  // ---- current boot ----
  add(0, 0, null, 'kernel', null, 6, 'Linux version 5.15.0-105-generic (buildd@lcy02-amd64-007) (gcc (Ubuntu 11.4.0-1ubuntu1~22.04) 11.4.0, GNU ld (GNU Binutils for Ubuntu) 2.38) #115-Ubuntu SMP Mon Apr 15 09:52:04 UTC 2024 (Ubuntu 5.15.0-105.115-generic 5.15.143)', 'kern');
  add(0, 4, 'systemd-journald.service', 'systemd-journald', 301, 6, 'Journal started');
  add(0, 7, 'systemd-timesyncd.service', 'systemd-timesyncd', 455, 6, 'Initial synchronization to time server 185.125.190.56:123 (ntp.ubuntu.com).');
  add(0, 9, 'cron.service', 'cron', 611, 6, '(CRON) INFO (pidfile fd = 3)');
  add(0, 9, 'cron.service', 'cron', 611, 6, '(CRON) INFO (Running @reboot jobs)');
  add(0, 10, 'ssh.service', 'sshd', 618, 6, 'Server listening on 0.0.0.0 port 22.', 'auth');
  add(0, 10, 'ssh.service', 'sshd', 618, 6, 'Server listening on :: port 22.', 'auth');
  add(0, 12, 'rsyslog.service', 'rsyslogd', 590, 6, '[origin software="rsyslogd" swVersion="8.2112.0" x-pid="590" x-info="https://www.rsyslog.com"] start');
  add(0, 14, 'ufw.service', 'systemd', 1, 6, 'Finished Uncomplicated firewall.');
  add(0, 95, 'ssh.service', 'sshd', 1102, 6, 'Accepted password for student from 10.0.2.2 port 51522 ssh2', 'auth');
  add(0, 95, 'ssh.service', 'sshd', 1102, 6, 'pam_unix(sshd:session): session opened for user student(uid=1000) by (uid=0)', 'auth');
  add(0, 399, 'nginx.service', 'systemd', 1, 6, 'Starting A high performance web server and a reverse proxy server...');
  add(0, 3100, 'ssh.service', 'sshd', 1330, 5, 'Failed password for invalid user admin from 203.0.113.50 port 40981 ssh2', 'auth');
  add(0, 399, 'nginx.service', 'nginx', 702, 3, 'nginx: [emerg] unknown directive "servr_name" in /etc/nginx/sites-enabled/default:3');
  add(0, 400, 'nginx.service', 'nginx', 702, 3, 'nginx: configuration file /etc/nginx/nginx.conf test failed');
  add(0, 400, 'nginx.service', 'systemd', 1, 3, 'nginx.service: Control process exited, code=exited, status=1/FAILURE');
  add(0, 400, 'nginx.service', 'systemd', 1, 3, "nginx.service: Failed with result 'exit-code'.");
  add(0, 400, 'nginx.service', 'systemd', 1, 3, 'Failed to start A high performance web server and a reverse proxy server.');
});

/* sudo, su, useradd … write through here, so /var/log/auth.log and journalctl always agree */
window.logLine = function (shell, file, prog, msg) {
  Journal.add(shell, { ident: prog, pid: null, prio: 6, msg, file, facility: /auth/.test(file) ? 'auth' : 'daemon' });
};
