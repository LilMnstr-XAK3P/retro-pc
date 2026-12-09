/* Security: AppArmor (profiles in /etc/apparmor.d, enforce/complain, denials in the kernel log, a confined demo
   program "labserver"), sysctl kernel settings, and the firewall — ufw and iptables share one model that is also
   applied to traffic coming from the other lab machines. */
'use strict';

const Fw = {
  st(shell) {
    if (!shell.sys.fw) shell.sys.fw = { ufw: { enabled: false, defIn: 'deny', defOut: 'allow', defRoute: 'deny', logging: 'low', rules: [] }, ipt: { INPUT: { policy: 'ACCEPT', rules: [] }, FORWARD: { policy: 'ACCEPT', rules: [] }, OUTPUT: { policy: 'ACCEPT', rules: [] } } };
    return shell.sys.fw;
  },
  inNet(ip, spec) { if (!spec || spec === 'any' || spec === 'Anywhere') return true; if (!spec.includes('/')) return ip === spec; const [n, p] = spec.split('/'); return Net.network(ip, +p) === Net.network(n, +p); },
  // would a new TCP/UDP connection from `from` to this machine's `port` be allowed?
  verdict(shell, port, proto, from) {
    const f = this.st(shell);
    if (f.ufw.enabled) {
      for (const r of f.ufw.rules) {
        if (r.v6) continue;
        const portOk = !r.port || (/^\d+:\d+$/.test(r.port) ? port >= +r.port.split(':')[0] && port <= +r.port.split(':')[1] : +r.port === port);
        if (portOk && (!r.proto || r.proto === proto) && this.inNet(from, r.from)) return r.action === 'DENY' ? 'drop' : r.action === 'REJECT' ? 'reject' : 'accept';
      }
      return f.ufw.defIn === 'allow' ? 'accept' : f.ufw.defIn === 'reject' ? 'reject' : 'drop';
    }
    for (const r of f.ipt.INPUT.rules) {
      if (r.proto && r.proto !== 'all' && r.proto !== proto) continue;
      if (r.dport && +r.dport !== port) continue;
      if (r.src && !this.inNet(from, r.src)) continue;
      return r.target === 'ACCEPT' ? 'accept' : r.target === 'REJECT' ? 'reject' : 'drop';
    }
    return f.ipt.INPUT.policy === 'ACCEPT' ? 'accept' : 'drop';
  },
  allows(shell, port, proto, from) { return this.verdict(shell, port, proto || 'tcp', from || '192.168.50.11') === 'accept'; },
};
window.Fw = Fw;

/* ================= AppArmor model ================= */
const AA = {
  BASE: ['/snap/snapd/21759/usr/lib/snapd/snap-confine', '/snap/snapd/21759/usr/lib/snapd/snap-confine//mount-namespace-capture-helper', '/usr/bin/man', '/usr/lib/NetworkManager/nm-dhcp-client.action', '/usr/lib/NetworkManager/nm-dhcp-helper', '/usr/lib/connman/scripts/dhclient-script', '/usr/lib/snapd/snap-confine', '/usr/lib/snapd/snap-confine//mount-namespace-capture-helper', '/{,usr/}sbin/dhclient', 'lsb_release', 'man_filter', 'man_groff', 'nvidia_modprobe', 'nvidia_modprobe//kmod', 'snap-update-ns.core20', 'snap-update-ns.lxd', 'snap.core20.hook.configure', 'snap.lxd.activate', 'snap.lxd.benchmark', 'snap.lxd.buginfo', 'snap.lxd.check-kernel', 'snap.lxd.daemon', 'snap.lxd.hook.configure', 'snap.lxd.hook.install', 'snap.lxd.hook.remove', 'snap.lxd.lxc', 'snap.lxd.lxd', 'snap.lxd.migrate'],
  PROFILE_FILES: {
    'usr.sbin.tcpdump': '#include <tunables/global>\n\n/usr/sbin/tcpdump {\n  #include <abstractions/base>\n  #include <abstractions/nameservice>\n\n  capability net_raw,\n  capability setuid,\n  network raw,\n  network packet,\n\n  /usr/sbin/tcpdump mr,\n  @{PROC}/bus/usb/ r,\n  /etc/ethertypes r,\n\n  # for -r and -w:\n  owner @{HOME}/** rw,\n  #include <local/usr.sbin.tcpdump>\n}\n',
    'usr.sbin.rsyslogd': '#include <tunables/global>\n\n/usr/sbin/rsyslogd {\n  #include <abstractions/base>\n\n  capability sys_tty_config,\n  capability dac_override,\n\n  /usr/sbin/rsyslogd mr,\n  /var/log/** rw,\n  /run/rsyslogd.pid rwk,\n  #include <local/usr.sbin.rsyslogd>\n}\n',
    'usr.bin.man': '#include <tunables/global>\n\n/usr/bin/man {\n  #include <abstractions/base>\n  /usr/bin/man mr,\n  /usr/share/man/** r,\n  /var/cache/man/** rw,\n  #include <local/usr.bin.man>\n}\n',
    'usr.local.bin.labserver': '#include <tunables/global>\n\n/usr/local/bin/labserver {\n  #include <abstractions/base>\n\n  /usr/local/bin/labserver mr,\n  /srv/site/** r,\n  /var/log/labserver.log w,\n\n  #include <local/usr.local.bin.labserver>\n}\n',
  },
  st(shell) {
    if (!shell.sys.aa) { shell.sys.aa = { loaded: {} }; this.loadAll(shell); }
    return shell.sys.aa;
  },
  // parse a profile file (with its local include) -> { name, flags, rules[], error }
  parse(shell, path) {
    const fs = shell.fs; const f = fs.lookup(path);
    if (!f || f.type !== 'file') return { error: `Could not open '${path}'` };
    const text = f.content; const lines = text.split('\n');
    let name = null, flags = [], depth = 0; const rules = []; let err = null;
    const expand = (txt, d) => txt.split('\n').flatMap((l) => { const m = /^\s*#include\s+<(.+)>/.exec(l); if (m && /^local\//.test(m[1]) && d < 3) { const lf = fs.lookup('/etc/apparmor.d/' + m[1]); return lf && lf.type === 'file' ? expand(lf.content, d + 1) : []; } return [l]; });
    const all = expand(text, 0);
    for (let i = 0; i < all.length; i++) {
      const l = all[i].replace(/#(?!include).*$/, '').trim();
      if (!l || /^#include/.test(l)) continue;
      const open = /^(?:profile\s+(\S+)\s+)?(\/\S*|[\w.@-]+)\s*(?:flags=\(([^)]*)\))?\s*\{$/.exec(l);
      if (open && depth === 0) { name = open[1] || open[2]; flags = (open[3] || '').split(/[ ,]+/).filter(Boolean); depth = 1; continue; }
      if (l === '}') { depth--; continue; }
      if (depth !== 1) { if (l) err = err || { line: i + 1, msg: 'syntax error, unexpected TOK_ID' }; continue; }
      if (!l.endsWith(',')) { err = err || { line: i + 1, msg: 'syntax error, unexpected TOK_CLOSE... (missing a trailing comma?)' }; continue; }
      const body = l.slice(0, -1).trim();
      const pm = /^(?:(audit|deny|owner)\s+)*(\/\S*|@\{\w+\}\S*|"[^"]+")\s+([rwxamlkiuCcPpUu]+(?:\s*->\s*\S+)?)$/.exec(body) || /^(?:(audit|deny|owner)\s+)*(\/\S*|@\{\w+\}\S*)\s+(\S+)$/.exec(body);
      if (pm) { rules.push({ path: pm[2].replace(/@\{HOME\}/, '/home/*').replace(/@\{PROC\}/, '/proc'), perms: pm[3], deny: /^deny\b/.test(body) }); continue; }
      if (/^(capability|network|signal|ptrace|mount|umount|dbus|unix|file|pivot_root|ptrace|remount|change_profile)\b/.test(body)) continue;
      err = err || { line: i + 1, msg: `syntax error, unexpected TOK_ID, expecting TOK_COMMA or TOK_CLOSE` };
    }
    if (!name) return { error: `AppArmor parser error for ${path}: no profile found` };
    if (depth !== 0 && !err) err = { line: all.length, msg: 'syntax error, unexpected $end (missing closing brace?)' };
    return { name, flags, rules, error: err ? `AppArmor parser error for ${path} at line ${err.line}: ${err.msg}` : null };
  },
  loadFile(shell, path) {
    const r = this.parse(shell, path);
    if (r.error) return r;
    const st = this.st(shell);
    const disabled = shell.fs.lookup('/etc/apparmor.d/disable/' + path.split('/').pop());
    if (disabled) { delete st.loaded[r.name]; return r; }
    st.loaded[r.name] = { mode: r.flags.includes('complain') ? 'complain' : 'enforce', rules: r.rules, file: path };
    return r;
  },
  loadAll(shell) {
    const d = shell.fs.lookup('/etc/apparmor.d'); if (!d) return;
    for (const [n, nd] of Object.entries(d.children)) if (nd.type === 'file' && !/^\./.test(n)) this.loadFile(shell, '/etc/apparmor.d/' + n);
  },
  matches(pattern, path) {
    const re = pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\\\*\\\*/g, '\u0001').replace(/\*/g, '[^/]*').replace(/\u0001/g, '.*').replace(/\?/g, '[^/]');
    return new RegExp('^' + re + '$').test(path);
  },
  // -> 'allow' | 'deny' | 'audit-allow'
  check(shell, profileName, path, perm) {
    const p = this.st(shell).loaded[profileName];
    if (!p) return 'allow';
    let allowed = false;
    for (const r of p.rules) if (this.matches(r.path, path) && r.perms.includes(perm)) { if (r.deny) return p.mode === 'complain' ? 'complain' : 'deny'; allowed = true; }
    if (allowed) return 'allow';
    return p.mode === 'complain' ? 'complain' : 'deny';
  },
  deny(shell, profile, path, mask, comm, pid, allowed) {
    const ts = (Clock.now(shell) - shell.sys.bootTime) / 1000;
    const msg = `audit: type=${allowed ? 1400 : 1400} audit(${Math.floor(Clock.now(shell) / 1000)}.${String(Math.floor(Math.random() * 999)).padStart(3, '0')}:${10 + (shell.sys.aaSeq = (shell.sys.aaSeq || 0) + 1)}): apparmor="${allowed ? 'ALLOWED' : 'DENIED'}" operation="open" profile="${profile}" name="${path}" pid=${pid} comm="${comm}" requested_mask="${mask}" ${allowed ? 'fsuid' : 'denied_mask="' + mask + '" fsuid'}=1000 ouid=0`;
    Journal.add(shell, { ident: 'kernel', pid: null, prio: allowed ? 5 : 4, msg: `[${ts.toFixed(6).padStart(12)}] ${msg}`.replace(/^\[\s*[\d.]+\] /, ''), facility: 'kern' });
    shell.sys.dmesgLog.push(`[${ts.toFixed(6).padStart(12)}] ${msg}`);
  },
};
window.AA = AA;

/* ================= sysctl defaults ================= */
const SYSCTL_DEFAULTS = { 'kernel.hostname': null, 'kernel.dmesg_restrict': '1', 'kernel.randomize_va_space': '2', 'kernel.sysrq': '176', 'kernel.panic': '0', 'kernel.pid_max': '4194304', 'kernel.kptr_restrict': '1', 'kernel.yama.ptrace_scope': '1', 'net.core.somaxconn': '4096', 'net.ipv4.ip_forward': '0', 'net.ipv4.tcp_syncookies': '1', 'net.ipv4.icmp_echo_ignore_all': '0', 'net.ipv4.conf.all.rp_filter': '2', 'net.ipv4.conf.all.accept_redirects': '1', 'net.ipv4.conf.all.send_redirects': '1', 'net.ipv4.conf.default.rp_filter': '2', 'net.ipv6.conf.all.disable_ipv6': '0', 'net.ipv6.conf.all.forwarding': '0', 'vm.swappiness': '60', 'vm.max_map_count': '65530', 'vm.overcommit_memory': '0', 'fs.file-max': '9223372036854775807', 'fs.protected_hardlinks': '1', 'fs.protected_symlinks': '1', 'fs.inotify.max_user_watches': '8192' };

window.SYS_INIT.push(function seedSecurity(shell) {
  Fw.st(shell);
  shell.sys.sysctl = { ...SYSCTL_DEFAULTS, 'kernel.hostname': null };
  AA.st(shell);
});
window.FS_SEEDS.push(function seedSecFiles(fs, mk, mkfile) {
  mk('/etc/apparmor.d'); mk('/etc/apparmor.d/local'); mk('/etc/apparmor.d/tunables'); mk('/etc/apparmor.d/abstractions'); mk('/etc/apparmor.d/disable');
  for (const [n, t] of Object.entries(AA.PROFILE_FILES)) { mkfile('/etc/apparmor.d/' + n, t, { mode: 0o644 }); mkfile('/etc/apparmor.d/local/' + n, '# Site-specific additions and overrides for ' + n + '.\n# For more details, please see /etc/apparmor.d/local/README.\n', { mode: 0o644 }); }
  mkfile('/etc/apparmor.d/tunables/global', '# Global tunables\n@{HOME}=/home/*/ /root/\n', { mode: 0o644 });
  mk('/sys/module/apparmor/parameters'); mkfile('/sys/module/apparmor/parameters/enabled', 'Y\n', { mode: 0o444 });
  mk('/etc/sysctl.d'); mk('/usr/lib/sysctl.d');
  mkfile('/etc/sysctl.conf', '#\n# /etc/sysctl.conf - Configuration file for setting system variables\n# See /etc/sysctl.d/ for additional system variables.\n# See sysctl.conf (5) for information.\n#\n\n#kernel.domainname = example.com\n\n# Uncomment the next line to enable packet forwarding for IPv4\n#net.ipv4.ip_forward=1\n', { mode: 0o644 });
  mkfile('/etc/sysctl.d/10-network-security.conf', '# Turn on Source Address Verification in all interfaces to\n# prevent some spoofing attacks.\nnet.ipv4.conf.default.rp_filter=2\nnet.ipv4.conf.all.rp_filter=2\n', { mode: 0o644 });
  mkfile('/etc/sysctl.d/10-kernel-hardening.conf', '# Restrict dmesg to root\nkernel.dmesg_restrict = 1\nkernel.kptr_restrict = 1\n', { mode: 0o644 });
  mkfile('/usr/local/bin/labserver', '\x7fELF labserver\n', { mode: 0o755 });
  mk('/srv/site'); mkfile('/srv/site/index.html', '<html><body><h1>Lab site</h1></body></html>\n', { mode: 0o644 });
  mkfile('/etc/services', 'ftp\t\t21/tcp\nssh\t\t22/tcp\ntelnet\t\t23/tcp\nsmtp\t\t25/tcp\ndomain\t\t53/tcp\ndomain\t\t53/udp\nhttp\t\t80/tcp\nntp\t\t123/udp\nhttps\t\t443/tcp\nsyslog\t\t514/udp\nimaps\t\t993/tcp\nmysql\t\t3306/tcp\npostgresql\t5432/tcp\n', { mode: 0o644 });
  mkfile('/etc/default/ufw', '# /etc/default/ufw\nIPV6=yes\nDEFAULT_INPUT_POLICY="DROP"\nDEFAULT_OUTPUT_POLICY="ACCEPT"\nDEFAULT_FORWARD_POLICY="DROP"\n', { mode: 0o644 });
  mk('/etc/ufw'); mkfile('/etc/ufw/user.rules', '*filter\n:ufw-user-input - [0:0]\n:ufw-user-output - [0:0]\n:ufw-user-forward - [0:0]\n:ufw-before-logging-input - [0:0]\nCOMMIT\n', { mode: 0o640 });
  mkfile('/etc/ufw/ufw.conf', '# /etc/ufw/ufw.conf\nENABLED=no\nLOGLEVEL=low\n', { mode: 0o644 });
});

(function () {
  const root = (ctx) => ctx.user === 'root';
  const pad = (s, n) => String(s).padEnd(n);

  /* ================= AppArmor commands ================= */
  const aaFiles = (sh) => { const d = sh.fs.lookup('/etc/apparmor.d'); return d ? Object.keys(d.children).filter(n => d.children[n].type === 'file') : []; };
  const resolveProfileArg = (sh, arg) => {
    for (const n of aaFiles(sh)) { const p = AA.parse(sh, '/etc/apparmor.d/' + n); if (p.name === arg || '/etc/apparmor.d/' + n === arg || n === arg || (p.name && p.name.split('/').pop() === arg)) return { file: '/etc/apparmor.d/' + n, name: p.name }; }
    return null;
  };
  const aaStatus = async (ctx, args) => {
    const sh = ctx.shell; const st = AA.st(sh);
    if (!root(ctx)) { ctx.err(args.length || true ? 'You need to be root to run this program.\n' : ''); return 1; }
    const names = Object.keys(st.loaded).sort(); const enf = names.filter(n => st.loaded[n].mode === 'enforce'), cmp = names.filter(n => st.loaded[n].mode === 'complain');
    const base = AA.BASE.filter(n => !names.includes(n)); const all = [...base, ...enf].sort(); const total = all.length + cmp.length;
    if (args.includes('--enabled')) return 0;
    if (args.includes('--profiled')) { ctx.out(`${total}\n`); return 0; }
    if (args.includes('--enforced')) { ctx.out(`${all.length}\n`); return 0; }
    if (args.includes('--complaining')) { ctx.out(`${cmp.length}\n`); return 0; }
    const procs = Procs.list(sh).filter(p => /cron|sshd|rsyslogd|tcpdump/.test(p.comm) && false);
    void procs;
    ctx.out(`apparmor module is loaded.\n${total} profiles are loaded.\n${all.length} profiles are in enforce mode.\n${all.map(n => '   ' + n).join('\n')}\n${cmp.length} profiles are in complain mode.\n${cmp.map(n => '   ' + n).join('\n')}${cmp.length ? '\n' : ''}0 profiles are in kill mode.\n0 profiles are in unconfined mode.\n${Procs.list(sh).some(p => p.comm === 'rsyslogd') ? 2 : 1} processes have profiles defined.\n${Procs.list(sh).some(p => p.comm === 'rsyslogd') ? 1 : 0} processes are in enforce mode.\n   /usr/sbin/rsyslogd (${(Procs.list(sh).find(p => p.comm === 'rsyslogd') || { pid: 590 }).pid}) \n0 processes are in complain mode.\n0 processes are unconfined but have a profile defined.\n0 processes are in mixed mode.\n`.replace(/\n{2,}/g, '\n'));
    return 0;
  };
  register('aa-enabled', async (ctx) => { ctx.out('Yes\n'); return 0; }, 'aa-enabled - test whether AppArmor is enabled\n\nUsage: aa-enabled     prints Yes (exit status 0) when AppArmor is on');
  register('aa-status', aaStatus, 'aa-status - show AppArmor status\n\nUsage: sudo aa-status      how many profiles are loaded and in which mode (enforce = blocks, complain = only logs)\n       sudo aa-status --enabled   exit status 0 if AppArmor is enabled');
  register('apparmor_status', aaStatus, 'apparmor_status - same as aa-status');
  const setMode = (mode, label) => async (ctx, args) => {
    const sh = ctx.shell; const targets = args.filter(a => !a.startsWith('-'));
    if (!root(ctx)) { ctx.err('You need to be root.\n'); return 1; }
    if (!targets.length) { ctx.err(`usage: ${label} [options] [program ...]\n`); return 1; }
    let code = 0;
    for (const t of targets) {
      let rp = resolveProfileArg(sh, t) || (t.startsWith('/') && sh.fs.lookup(t) ? resolveProfileArg(sh, t) : null);
      if (!rp) { ctx.err(`Can't find ${t} in the system path list. If the name of the application\nis correct, please run 'which ${t.split('/').pop()}' as a user with correct PATH\nenvironment set up in order to find the fully-qualified path and\nuse the full path as parameter.\n`); code = 1; continue; }
      const f = sh.fs.lookup(rp.file);
      if (mode === 'disable') { sh.fs.writeFile('/etc/apparmor.d/disable/' + rp.file.split('/').pop(), '', { owner: 'root', group: 'root', mode: 0o644 }); delete AA.st(sh).loaded[rp.name]; ctx.out(`Disabling ${rp.name}.\n`); continue; }
      let text = f.content.replace(/^(\S.*?)\s+flags=\([^)]*\)\s*\{/m, '$1 {');
      if (mode === 'complain') text = text.replace(/^(\S[^\n]*?)\s*\{$/m, (m, a) => /^#|^profile/.test(a) && !/^\//.test(a) ? m : `${a} flags=(complain) {`);
      f.content = text; f.mtime = Date.now();
      sh.fs.remove('/etc/apparmor.d/disable/' + rp.file.split('/').pop());
      const r = AA.loadFile(sh, rp.file);
      if (r.error) { ctx.err(r.error + '\n'); code = 1; continue; }
      ctx.out(`Setting ${rp.name} to ${mode} mode.\n`);
    }
    return code;
  };
  register('aa-complain', setMode('complain', 'aa-complain'), 'aa-complain - put an AppArmor profile in complain mode (violations are logged but NOT blocked)\n\nUsage: sudo aa-complain /usr/sbin/tcpdump');
  register('aa-enforce', setMode('enforce', 'aa-enforce'), 'aa-enforce - put an AppArmor profile in enforce mode (violations are blocked and logged)\n\nUsage: sudo aa-enforce /usr/sbin/tcpdump');
  register('aa-disable', setMode('disable', 'aa-disable'), 'aa-disable - switch an AppArmor profile off');
  register('apparmor_parser', async (ctx, args) => {
    const sh = ctx.shell; const files = args.filter(a => !a.startsWith('-'));
    if (!root(ctx)) { ctx.err('apparmor_parser: Unable to replace "' + (files[0] || '') + '".  Permission denied\n'); return 1; }
    if (!files.length) { ctx.err('apparmor_parser: no profile specified\n'); return 1; }
    let code = 0;
    for (const f of files) {
      const abs = sh.fs.norm(f, ctx.cwd, sh.env.HOME);
      if (!sh.fs.lookup(abs)) { ctx.err(`apparmor_parser: Unable to open ${f}\n`); code = 1; continue; }
      if (args.includes('-R') || args.includes('--remove')) { const p = AA.parse(sh, abs); if (p.name) delete AA.st(sh).loaded[p.name]; continue; }
      const r = AA.loadFile(sh, abs);
      if (r.error) { ctx.err(`AppArmor parser error for ${abs} in profile ${abs} at line ${r.error.replace(/.*at line (\d+).*/, '$1')}: ${r.error.replace(/.*: /, '')}\n`); code = 1; }
    }
    return code;
  }, 'apparmor_parser - load AppArmor profiles into the kernel\n\nUsage: sudo apparmor_parser -r /etc/apparmor.d/PROFILE      (re)load one profile after you edited it\n       sudo apparmor_parser -R PROFILE                       unload it');

  /* ----- the confined demo program ----- */
  register('labserver', async (ctx, args) => {
    const sh = ctx.shell;
    const target = args[0];
    if (!target) { ctx.err('usage: labserver FILE\nlabserver reads FILE and prints it, like a tiny web server. It runs under the AppArmor profile /usr/local/bin/labserver.\n'); return 1; }
    const abs = sh.fs.norm(target, ctx.cwd, sh.env.HOME);
    const node = sh.fs.lookup(abs);
    if (!node) { ctx.err(`labserver: cannot open ${target}: No such file or directory\n`); return 1; }
    if (node.type === 'dir') { ctx.err(`labserver: ${target}: Is a directory\n`); return 1; }
    if (!sh.fs.can(node, 'r', ctx.user)) { ctx.err(`labserver: cannot open ${target}: Permission denied\n`); return 1; }
    const prof = '/usr/local/bin/labserver';
    const v = AA.check(sh, prof, abs, 'r');
    const pid = sh.nextPid++;
    if (v === 'deny') { AA.deny(sh, prof, abs, 'r', 'labserver', pid, false); ctx.err(`labserver: cannot open ${target}: Permission denied\n`); return 13; }
    if (v === 'complain') AA.deny(sh, prof, abs, 'r', 'labserver', pid, true);
    ctx.out(node.content);
    return 0;
  }, 'labserver - a tiny file-serving program that is confined by AppArmor\n\nUsage: labserver FILE      print FILE if the profile /etc/apparmor.d/usr.local.bin.labserver allows it\nThe profile lists the paths the program may read (for example  /srv/site/** r,  ). Denials appear in the kernel log.');

  /* ================= sysctl ================= */
  const sysctlKeys = (sh) => { const m = { ...sh.sys.sysctl }; m['kernel.hostname'] = sh.env.HOSTNAME; return m; };
  const applyConf = (ctx, text, out) => { const sh = ctx.shell; let code = 0; for (const raw of text.split('\n')) { const l = raw.replace(/^[#;].*/, '').trim(); if (!l) continue; const m = /^([\w.\-/]+)\s*=\s*(.*)$/.exec(l); if (!m) continue; const key = m[1].replace(/\//g, '.'); if (!(key in sh.sys.sysctl) && key !== 'kernel.hostname') { ctx.err(`sysctl: cannot stat /proc/sys/${key.replace(/\./g, '/')}: No such file or directory\n`); code = 255; continue; } sh.sys.sysctl[key] = m[2].trim(); if (out) ctx.out(`${key} = ${m[2].trim()}\n`); } return code; };
  register('sysctl', async (ctx, args) => {
    const sh = ctx.shell; const keys = sysctlKeys(sh);
    const flags = new Set(); const rest = [];
    for (let i = 0; i < args.length; i++) { const a = args[i]; if (a === '-p' || a === '--load') { flags.add('p'); if (args[i + 1] && !args[i + 1].startsWith('-')) flags.file = args[++i]; } else if (a === '-w' || a === '--write') flags.add('w'); else if (a === '--system') flags.add('system'); else if (/^-[anNqe]+$/.test(a)) for (const c of a.slice(1)) flags.add(c); else if (a.startsWith('--')) flags.add(a.slice(2)); else rest.push(a); }
    if (flags.has('a') || flags.has('all')) { ctx.out(Object.entries(keys).sort().map(([k, v]) => flags.has('n') ? v : `${k} = ${v}`).join('\n') + '\n'); return 0; }
    if (flags.has('system')) {
      if (!root(ctx)) { ctx.err('sysctl: permission denied on key \'kernel.sysrq\', ignoring\n'); return 255; }
      const seen = new Map();
      for (const d of ['/usr/lib/sysctl.d', '/etc/sysctl.d']) { const dir = sh.fs.lookup(d); if (dir) for (const [n, nd] of Object.entries(dir.children)) if (/\.conf$/.test(n) && nd.type === 'file') seen.set(n, d + '/' + n); }
      const files = [...seen.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(e => e[1]);
      if (sh.fs.lookup('/etc/sysctl.conf')) files.push('/etc/sysctl.conf');
      let code = 0;
      for (const f of files) { ctx.out(`* Applying ${f} ...\n`); code = applyConf(ctx, sh.fs.lookup(f).content, true) || code; }
      return code;
    }
    if (flags.has('p')) {
      if (!root(ctx)) { ctx.err('sysctl: permission denied on key \'net.ipv4.ip_forward\'\n'); return 255; }
      const f = flags.file || '/etc/sysctl.conf'; const nd = sh.fs.lookup(sh.fs.norm(f, ctx.cwd, sh.env.HOME));
      if (!nd) { ctx.err(`sysctl: cannot open "${f}": No such file or directory\n`); return 255; }
      return applyConf(ctx, nd.content, true);
    }
    if (!rest.length) { ctx.err('sysctl: no variables specified\nTry `sysctl --help\' for more information.\n'); return 255; }
    let code = 0;
    for (const r of rest) {
      const eq = r.indexOf('=');
      if (eq >= 0) {
        const key = r.slice(0, eq).replace(/\//g, '.'), val = r.slice(eq + 1);
        if (!(key in keys)) { ctx.err(`sysctl: cannot stat /proc/sys/${key.replace(/\./g, '/')}: No such file or directory\n`); code = 255; continue; }
        if (!root(ctx)) { ctx.err(`sysctl: permission denied on key '${key}'\n`); code = 255; continue; }
        if (key === 'kernel.hostname') sh.env.HOSTNAME = val; else sh.sys.sysctl[key] = val;
        ctx.out(flags.has('n') ? '' : `${key} = ${val}\n`);
      } else {
        const key = r.replace(/\//g, '.');
        if (!(key in keys)) { ctx.err(`sysctl: cannot stat /proc/sys/${key.replace(/\./g, '/')}: No such file or directory\n`); code = 255; continue; }
        ctx.out(flags.has('n') ? `${keys[key]}\n` : `${key} = ${keys[key]}\n`);
      }
    }
    return code;
  }, 'sysctl - read and change kernel settings\n\nUsage: sysctl net.ipv4.ip_forward           read one setting\n       sysctl -a                           list everything\n       sudo sysctl -w net.ipv4.ip_forward=1       change it NOW (lost at reboot)\n       sudo sysctl --system                 reload all /etc/sysctl.d/*.conf files (this is how a change becomes permanent: put  name = value  in /etc/sysctl.d/99-name.conf)');

  /* ================= ufw ================= */
  const SERVICES = { ssh: [22, 'tcp'], http: [80, 'tcp'], https: [443, 'tcp'], ftp: [21, 'tcp'], smtp: [25, 'tcp'], domain: [53, null], dns: [53, null], ntp: [123, 'udp'], imaps: [993, 'tcp'], mysql: [3306, 'tcp'], postgresql: [5432, 'tcp'], 'openssh': [22, 'tcp'], telnet: [23, 'tcp'], syslog: [514, 'udp'] };
  const ruleText = (r) => ({ to: r.port ? `${r.port}${r.proto ? '/' + r.proto : ''}${r.v6 ? ' (v6)' : ''}` : (r.proto ? `Anywhere/${r.proto}` : 'Anywhere') + (r.v6 ? ' (v6)' : ''), action: `${r.action}${r.dir === 'OUT' ? ' OUT' : (r.action === 'LIMIT' ? '' : '')}`.replace(/^(\w+)$/, '$1 IN').replace('LIMIT IN', 'LIMIT IN'), from: (r.from && r.from !== 'Anywhere' ? r.from : 'Anywhere') + (r.v6 ? ' (v6)' : '') });
  const ufwSave = (sh) => { const u = Fw.st(sh).ufw; const f = sh.fs.lookup('/etc/ufw/user.rules'); const lines = ['*filter', ':ufw-user-input - [0:0]', ':ufw-user-output - [0:0]', ':ufw-user-forward - [0:0]', ':ufw-before-logging-input - [0:0]']; for (const r of u.rules.filter(x => !x.v6)) lines.push(`### tuple ### ${r.action.toLowerCase()} ${r.proto || 'any'} ${r.port || 'any'} 0.0.0.0/0 ${r.port || 'any'} ${r.from && r.from !== 'Anywhere' ? r.from : '0.0.0.0/0'} in`, `-A ufw-user-input ${r.proto ? '-p ' + r.proto + ' ' : ''}${r.port ? '--dport ' + r.port + ' ' : ''}${r.from && r.from !== 'Anywhere' ? '-s ' + r.from + ' ' : ''}-j ${r.action === 'DENY' ? 'DROP' : r.action === 'REJECT' ? 'REJECT' : 'ACCEPT'}`); lines.push('COMMIT'); if (f) f.content = lines.join('\n') + '\n'; const c = sh.fs.lookup('/etc/ufw/ufw.conf'); if (c) c.content = c.content.replace(/ENABLED=\w+/, 'ENABLED=' + (u.enabled ? 'yes' : 'no')); };
  const parseUfwRule = (words, ctx) => {
    // [in|out] ACTION [from SRC] [to any] [port P] [proto X] | PORT[/proto] | SERVICE
    const action = words[0].toUpperCase(); let i = 1; const r = { action, dir: 'IN', port: null, proto: null, from: 'Anywhere', v6: false };
    if (words[i] === 'in' || words[i] === 'out') { r.dir = words[i].toUpperCase(); r.dirExplicit = true; i++; }
    if (words[i] === 'from') {
      r.from = words[++i]; i++;
      if (r.from === 'any') r.from = 'Anywhere';
      if (r.from !== 'Anywhere' && !(Net.validIp(r.from.split('/')[0]) && (!r.from.includes('/') || Net.validCidr(r.from)))) return { err: 'ERROR: Bad source address' };
      while (i < words.length) { if (words[i] === 'to') { i++; if (words[i] === 'any') i++; else return { err: 'ERROR: Bad destination address' }; } else if (words[i] === 'port') { r.port = words[i + 1]; i += 2; } else if (words[i] === 'proto') { r.proto = words[i + 1]; i += 2; } else return { err: 'ERROR: Wrong number of arguments' }; }
      return { r };
    }
    const spec = words[i];
    if (!spec) return { err: 'ERROR: Wrong number of arguments' };
    const m = /^(\d+(?::\d+)?)(?:\/(tcp|udp))?$/.exec(spec);
    if (m) { r.port = m[1]; r.proto = m[2] || null; if (/^\d+$/.test(m[1]) && (+m[1] < 1 || +m[1] > 65535)) return { err: 'ERROR: Bad port' }; if (/:/.test(m[1]) && !m[2]) return { err: "ERROR: Port ranges must be protocol specific, e.g. '8000:8100/tcp'" }; return { r }; }
    const s = SERVICES[spec.toLowerCase()];
    if (s) { r.port = String(s[0]); r.proto = s[1]; r.name = spec; return { r }; }
    return { err: `ERROR: Could not find a profile matching '${spec}'` };
  };
  register('ufw', async (ctx, args) => {
    const sh = ctx.shell; const u = Fw.st(sh).ufw;
    const sub = args[0];
    if (!sub) { ctx.err('ERROR: not enough args\n'); return 1; }
    if (!root(ctx)) { ctx.err('ERROR: You need to be root to run this script\n'); return 1; }
    const ask = async (p) => { ctx.out(p); if (ctx.stdin) return ctx.stdin.split('\n')[0]; return ctx.term.readLine(''); };
    const force = args.includes('--force'); const words = args.filter(a => a !== '--force' && a !== '--dry-run');
    const mkTuples = (r) => (r.from === 'Anywhere' ? [{ ...r }, { ...r, v6: true }] : [{ ...r }]);
    const exists = (r) => u.rules.some(x => x.action === r.action && x.port === r.port && x.proto === r.proto && x.from === r.from && x.v6 === r.v6 && x.dir === r.dir);
    switch (words[0]) {
      case 'status': {
        const mode = words[1];
        if (!u.enabled) { ctx.out('Status: inactive\n'); return 0; }
        ctx.out('Status: active\n' + (mode === 'verbose' ? `Logging: on (${u.logging})\nDefault: ${u.defIn} (incoming), ${u.defOut} (outgoing), ${u.defRoute === 'deny' ? 'disabled' : u.defRoute} (routed)\nNew profiles: skip\n` : '') + '\n');
        if (!u.rules.length) return 0;
        const numbered = mode === 'numbered';
        const rows = u.rules.map((r, i) => { const t = ruleText(r); return { n: i + 1, to: t.to, action: r.action + (r.dirExplicit || numbered ? (r.dir === 'OUT' ? ' OUT' : ' IN') : ''), from: t.from }; });
        const w0 = Math.max(26, ...rows.map(r => r.to.length)), w1 = Math.max(11, ...rows.map(r => r.action.length));
        const lead = numbered ? '     ' : '';
        ctx.out(`${lead}${pad('To', w0)} ${pad('Action', w1)} From\n${lead}${pad('--', w0)} ${pad('------', w1)} ----\n`);
        for (const r of rows) ctx.out(`${numbered ? `[${String(r.n).padStart(2)}] ` : ''}${pad(r.to, w0)} ${pad(r.action, w1)} ${r.from}\n`);
        return 0;
      }
      case 'enable': {
        if (!force) { const ssh = true; if (ssh && !u.rules.some(r => r.port === '22' && r.action === 'ALLOW')) { /* a warning, as the real tool does */ } const a = await ask('Command may disrupt existing ssh connections. Proceed with operation (y|n)? '); if (!/^y/i.test((a || '').trim())) { ctx.out('Aborted\n'); return 0; } }
        u.enabled = true; ufwSave(sh); ctx.out('Firewall is active and enabled on system startup\n'); return 0;
      }
      case 'disable': u.enabled = false; ufwSave(sh); ctx.out('Firewall stopped and disabled on system startup\n'); return 0;
      case 'reload': ctx.out(u.enabled ? 'Firewall reloaded\n' : 'Firewall not enabled (skipping reload)\n'); return 0;
      case 'reset': if (!force) { ctx.out('Resetting all rules to installed defaults. Proceed with operation (y|n)? '); const a = await ctx.term.readLine(''); if (!/^y/i.test((a || '').trim())) { ctx.out('Aborted\n'); return 0; } } u.rules = []; u.enabled = false; u.defIn = 'deny'; u.defOut = 'allow'; ufwSave(sh); ctx.out('Resetting all rules to installed defaults.\n'); return 0;
      case 'default': { const [, pol, dir] = words; if (!['allow', 'deny', 'reject'].includes(pol) || !['incoming', 'outgoing', 'routed'].includes(dir)) { ctx.err('ERROR: Wrong number of arguments\n'); return 1; } if (dir === 'incoming') u.defIn = pol; else if (dir === 'outgoing') u.defOut = pol; else u.defRoute = pol; ctx.out(`Default ${dir} policy changed to '${pol}'\n(be sure to update your rules accordingly)\n`); return 0; }
      case 'logging': u.logging = words[1] === 'off' ? 'off' : (['low', 'medium', 'high', 'full'].includes(words[1]) ? words[1] : 'low'); ctx.out(`Logging ${words[1] === 'off' ? 'disabled' : 'enabled'}\n`); return 0;
      case 'allow': case 'deny': case 'reject': case 'limit': {
        const pr = parseUfwRule(words, ctx); if (pr.err) { ctx.err(pr.err + '\n'); return 1; }
        const tuples = mkTuples(pr.r); let added = 0, skipped = 0;
        for (const t of tuples) { if (exists(t)) { skipped++; continue; } u.rules.push(t); added++; }
        if (!added && skipped) { ctx.out(tuples.map(t => 'Skipping adding existing rule' + (t.v6 ? ' (v6)' : '')).join('\n') + '\n'); return 0; }
        ufwSave(sh); ctx.out((u.enabled ? 'Rule added' : 'Rules updated') + '\n' + (tuples.length > 1 && added > 1 ? (u.enabled ? 'Rule added (v6)' : 'Rules updated (v6)') + '\n' : ''));
        return 0;
      }
      case 'insert': { const n = parseInt(words[1], 10); const pr = parseUfwRule(words.slice(2), ctx); if (pr.err) { ctx.err(pr.err + '\n'); return 1; } if (isNaN(n) || n < 1 || n > u.rules.length + 1) { ctx.err('ERROR: Invalid position \'' + words[1] + '\'\n'); return 1; } const tuples = mkTuples(pr.r); u.rules.splice(n - 1, 0, ...tuples.filter(t => !t.v6)); ufwSave(sh); ctx.out('Rule inserted\n'); return 0; }
      case 'delete': {
        if (/^\d+$/.test(words[1] || '')) { const n = parseInt(words[1], 10); if (n < 1 || n > u.rules.length) { ctx.err(`ERROR: Could not find rule '${n}'\n`); return 1; } const r = u.rules[n - 1]; if (!force) { ctx.out(`Deleting:\n ${r.action.toLowerCase()} ${r.port || ''}${r.proto ? '/' + r.proto : ''}\nProceed with operation (y|n)? `); const a = await ctx.term.readLine(''); if (!/^y/i.test((a || '').trim())) { ctx.out('Aborted\n'); return 0; } } u.rules.splice(n - 1, 1); ufwSave(sh); ctx.out('Rule deleted\n'); return 0; }
        const pr = parseUfwRule(words.slice(1), ctx); if (pr.err) { ctx.err(pr.err + '\n'); return 1; }
        const tuples = mkTuples(pr.r); let removed = 0; for (const t of tuples) { const i = u.rules.findIndex(x => x.action === t.action && x.port === t.port && x.proto === t.proto && x.from === t.from && x.v6 === t.v6); if (i >= 0) { u.rules.splice(i, 1); removed++; } }
        if (!removed) { ctx.err('Could not delete non-existent rule\n'); return 0; }
        ufwSave(sh); ctx.out('Rule deleted\n' + (tuples.length > 1 ? 'Rule deleted (v6)\n' : '')); return 0;
      }
      case 'show': ctx.out('Chain INPUT (policy DROP)\n'); return 0;
      case 'version': ctx.out('ufw 0.36.1\nCopyright 2008-2021 Canonical Ltd.\n'); return 0;
      default: ctx.err(`ERROR: Invalid syntax\n\nUsage: ufw COMMAND\n`); return 1;
    }
  }, 'ufw - Uncomplicated Firewall\n\nUsage: sudo ufw status [verbose|numbered]      is it on, and what is allowed\n       sudo ufw allow 22/tcp | allow ssh | allow https     open a port or a named service\n       sudo ufw allow from 192.168.50.0/24 to any port 80 proto tcp     open it for one network only\n       sudo ufw deny 23/tcp          sudo ufw delete 2 (by number from status numbered)\n       sudo ufw default deny incoming\n       sudo ufw enable | disable | reload\n\nAllow SSH BEFORE you enable the firewall on a remote machine, or you lock yourself out.');

  /* ================= iptables ================= */
  const iptRuleText = (r) => `-A INPUT${r.src ? ' -s ' + (r.src.includes('/') ? r.src : r.src + '/32') : ''}${r.proto && r.proto !== 'all' ? ' -p ' + r.proto : ''}${r.dport ? ' -m ' + (r.proto || 'tcp') + ' --dport ' + r.dport : ''} -j ${r.target}`;
  const iptables = async (ctx, argv) => {
    const sh = ctx.shell; const f = Fw.st(sh); const u = f.ufw;
    if (!root(ctx)) { ctx.err('iptables v1.8.7 (nf_tables): Could not fetch rule set generation id: Permission denied (you must be root)\n'); return 4; }
    const args = argv.slice(); const num = args.includes('-n') || args.includes('--numeric'); const lineNums = args.includes('--line-numbers');
    const op = args.find(a => /^-[ALSAIDFPXZNCR]$/.test(a) || /^-[LS]/.test(a)) || '-L';
    const chain = (args.find(a => /^(INPUT|OUTPUT|FORWARD)$/.test(a))) || null;
    const t = f.ipt;
    const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
    const parseRule = () => ({ proto: opt('-p') || opt('--protocol') || 'all', dport: opt('--dport') || opt('--destination-port'), src: opt('-s') || opt('--source'), target: opt('-j') || opt('--jump') });
    if (op.startsWith('-L') || op === '-S') {
      const effective = (c) => (c === 'INPUT' && u.enabled ? { policy: u.defIn === 'allow' ? 'ACCEPT' : 'DROP', rules: [{ ufw: true }] } : { policy: t[c].policy, rules: t[c].rules });
      if (op === '-S') {
        for (const c of chain ? [chain] : ['INPUT', 'FORWARD', 'OUTPUT']) {
          if (!chain) ctx.out(`-P ${c} ${effective(c).policy}\n`); else ctx.out(`-P ${c} ${effective(c).policy}\n`);
        }
        if (u.enabled && (!chain || chain === 'INPUT')) { ctx.out('-N ufw-before-input\n-N ufw-user-input\n-A INPUT -j ufw-before-input\n-A INPUT -j ufw-user-input\n'); for (const r of u.rules.filter(x => !x.v6)) ctx.out(`-A ufw-user-input ${r.proto ? '-p ' + r.proto + ' ' : ''}${r.from && r.from !== 'Anywhere' ? '-s ' + r.from + ' ' : ''}${r.port ? '-m ' + (r.proto || 'tcp') + ' --dport ' + r.port + ' ' : ''}-j ${r.action === 'DENY' ? 'DROP' : r.action}\n`); }
        else for (const r of t.INPUT.rules) if (!chain || chain === 'INPUT') ctx.out(iptRuleText(r) + '\n');
        return 0;
      }
      for (const c of chain ? [chain] : ['INPUT', 'FORWARD', 'OUTPUT']) {
        const e = effective(c);
        ctx.out(`Chain ${c} (policy ${e.policy})\ntarget     prot opt source               destination         \n`);
        let k = 0;
        if (e.rules.length && e.rules[0].ufw) { ctx.out(`${lineNums ? '1    ' : ''}ufw-before-input  all  --  anywhere             anywhere            \n${lineNums ? '2    ' : ''}ufw-user-input  all  --  anywhere             anywhere            \n`); if (!chain || true) { ctx.out('\nChain ufw-user-input (1 references)\ntarget     prot opt source               destination         \n'); for (const r of u.rules.filter(x => !x.v6)) ctx.out(`${pad(r.action === 'DENY' ? 'DROP' : r.action, 10)} ${pad(r.proto || 'all', 4)} --  ${pad(r.from && r.from !== 'Anywhere' ? r.from : (num ? '0.0.0.0/0' : 'anywhere'), 20)} ${pad(num ? '0.0.0.0/0' : 'anywhere', 20)}${r.port ? ` ${r.proto || 'tcp'} dpt:${r.port}` : ''}\n`); } }
        else for (const r of e.rules) { k++; ctx.out(`${lineNums ? pad(String(k), 5) : ''}${pad(r.target, 10)} ${pad(r.proto || 'all', 4)} --  ${pad(r.src ? r.src : (num ? '0.0.0.0/0' : 'anywhere'), 20)} ${pad(num ? '0.0.0.0/0' : 'anywhere', 20)}${r.dport ? ` ${r.proto || 'tcp'} dpt:${r.dport}` : ''}\n`); }
        ctx.out('\n');
      }
      return 0;
    }
    const c = chain || 'INPUT'; const ch = t[c]; if (!ch) { ctx.err(`iptables: No chain/target/match by that name.\n`); return 1; }
    if (op === '-A' || op === '-I') { const r = parseRule(); if (!r.target) { ctx.err('iptables v1.8.7 (nf_tables): -j or --jump requires an argument... no target specified\n'); return 2; } if (!['ACCEPT', 'DROP', 'REJECT', 'LOG'].includes(r.target)) { ctx.err(`iptables v1.8.7 (nf_tables): Couldn't load target \`${r.target}':No such file or directory\n`); return 2; } if (op === '-I') { const n = parseInt(args[args.indexOf(c) + 1], 10); ch.rules.splice(isNaN(n) ? 0 : n - 1, 0, r); } else ch.rules.push(r); return 0; }
    if (op === '-D') { const n = parseInt(args[args.indexOf(c) + 1], 10); if (!isNaN(n)) { if (n < 1 || n > ch.rules.length) { ctx.err('iptables: Index of deletion too big.\n'); return 1; } ch.rules.splice(n - 1, 1); return 0; } const r = parseRule(); const i = ch.rules.findIndex(x => x.proto === r.proto && String(x.dport) === String(r.dport) && x.target === r.target && (x.src || null) === (r.src || null)); if (i < 0) { ctx.err('iptables: Bad rule (does a matching rule exist in that chain?).\n'); return 1; } ch.rules.splice(i, 1); return 0; }
    if (op === '-F') { for (const k of chain ? [chain] : Object.keys(t)) t[k].rules = []; return 0; }
    if (op === '-P') { const pol = args[args.indexOf('-P') + 2]; if (!['ACCEPT', 'DROP'].includes(pol)) { ctx.err('iptables: Bad policy name. Run `dmesg\' for more information.\n'); return 1; } ch.policy = pol; return 0; }
    if (op === '-C') { const r = parseRule(); return ch.rules.some(x => x.proto === r.proto && String(x.dport) === String(r.dport) && x.target === r.target) ? 0 : 1; }
    return 0;
  };
  register('iptables', iptables, 'iptables - administer the IPv4 packet filter\n\nUsage: sudo iptables -L -n --line-numbers     list rules       sudo iptables -S    rules as commands\n       sudo iptables -A INPUT -p tcp --dport 8080 -j ACCEPT      add a rule at the end\n       sudo iptables -D INPUT 1      delete rule number 1       sudo iptables -P INPUT DROP   set the default policy\n(ufw is the friendlier front end; when ufw is enabled it owns the rules.)');
  register('iptables-save', async (ctx) => { await Commands.iptables.fn(ctx, ['-S']); return 0; }, 'iptables-save - dump the rules');
  register('nft', async (ctx, args) => { if (args[0] === 'list' && args[1] === 'ruleset') { ctx.out('table ip filter {\n\tchain INPUT {\n\t\ttype filter hook input priority filter; policy accept;\n\t}\n}\n'); return 0; } ctx.err('nft: this lab supports: nft list ruleset\n'); return 1; }, 'nft - nftables administration tool');
})();

/* a connection attempt from another lab machine to a service here honours the firewall */
(function () {
  const old = Commands.curl.fn;
  register('curl', async (ctx, args) => {
    const sh = ctx.shell;
    if (!sh.mainShell) return old(ctx, args);               // normal case: the machine the student is on
    // this is serverb (or servera): it talks to the student's machine
    const main = sh.mainShell;
    const url = args.filter(a => !a.startsWith('-') && !/^\d+$/.test(a))[0] || '';
    const m = /^(?:https?:\/\/)?([^\/:]+)(?::(\d+))?(\/.*)?$/.exec(url);
    if (!m) return old(ctx, args);
    const r = Net.resolve(main, m[1]);
    const ip = r ? r.ip : null;
    const mainIps = Net.ownIps(main);
    if (!ip || !mainIps.includes(ip)) { ctx.err(`curl: (6) Could not resolve host: ${m[1]}\n`); return 6; }
    const port = m[2] ? parseInt(m[2], 10) : 80; const path = m[3] || '/';
    const fromIp = sh.env.HOSTNAME === 'servera' ? '192.168.50.12' : '192.168.50.11';
    const v = Fw.verdict(main, port, 'tcp', fromIp);
    const maxT = (() => { const i = args.indexOf('--max-time'); return i >= 0 ? args[i + 1] : (args.indexOf('-m') >= 0 ? args[args.indexOf('-m') + 1] : null); })();
    if (v === 'drop') { ctx.err(maxT ? `curl: (28) Connection timed out after ${maxT}001 milliseconds\n` : `curl: (28) Failed to connect to ${m[1]} port ${port} after 130521 ms: Connection timed out\n`); return 28; }
    let resp = null; for (const h of window.HTTP_SERVERS) { resp = h(main, port, path); if (resp) break; }
    if (v === 'reject' || !resp) { ctx.err(`curl: (7) Failed to connect to ${m[1]} port ${port} after 1 ms: Connection refused\n`); return 7; }
    ctx.out(resp.body); return 0;
  }, 'curl - transfer a URL');
})();

/* apache2 listens where /etc/apache2/ports.conf says */
(function () {
  const v = window.SYSTEMD_VENDOR.find(x => x.name === 'apache2.service');
  if (v) v.daemon.dynPorts = (shell) => { const f = shell.fs.lookup('/etc/apache2/ports.conf'); if (!f || f.type !== 'file') return null; const ports = []; let skip = 0; for (const raw of f.content.split('\n')) { const l = raw.trim(); if (/^<IfModule/i.test(l)) skip++; else if (/^<\/IfModule/i.test(l)) skip = Math.max(0, skip - 1); else if (!skip) { const m = /^Listen\s+(?:[\d.]+:)?(\d+)\s*$/i.exec(l); if (m) ports.push({ port: +m[1], addr: '::', proto: 'tcp6' }); } } return ports.length ? ports : null; };
  const p = window.PKGS.find(x => x.name === 'apache2'); if (p) { p.files.push('/etc/apache2/ports.conf'); p.conf.push('/etc/apache2/ports.conf'); }
  const ap = window.PKGS.find(x => x.name === 'apparmor-utils'); if (ap) ap.base = true;
})();
window.FS_SEEDS.push(function seedApacheConf(fs, mk, mkfile) { mk('/etc/apache2'); mkfile('/etc/apache2/ports.conf', '# If you just change the port or add more ports here, you will likely also\n# have to change the VirtualHost statement in\n# /etc/apache2/sites-enabled/000-default.conf\n\nListen 80\n\n<IfModule ssl_module>\n\tListen 443\n</IfModule>\n\n<IfModule mod_gnutls.c>\n\tListen 443\n</IfModule>\n', { mode: 0o644 }); });
