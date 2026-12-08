/* Logging configuration, time and boot: rsyslog rules and the journald storage setting take effect when their
   services restart; timedatectl / chronyc / systemd-timesyncd; the GRUB boot loader (update-grub and friends);
   dmesg honouring kernel.dmesg_restrict. */
'use strict';

/* ---------- rsyslog / journald read their configuration when they start ---------- */
(function () {
  const rs = window.SYSTEMD_VENDOR.find(x => x.name === 'rsyslog.service');
  if (rs) { rs.daemon.onStart = (shell) => { shell.sys.rsyslogApplied = Journal.parseRsyslog(shell); }; rs.daemon.onHup = (shell) => { shell.sys.rsyslogApplied = Journal.parseRsyslog(shell); }; }
  const jd = window.SYSTEMD_VENDOR.find(x => x.name === 'systemd-journald.service');
  if (jd) jd.daemon.onStart = (shell) => {
    shell.sys.journaldStorage = Journal.parseJournald(shell);
    if (shell.sys.journaldStorage === 'persistent' && !shell.fs.lookup('/var/log/journal')) { shell.fs.mkdir('/var/log/journal', { owner: 'root', group: 'systemd-journal', mode: 0o2755 }); shell.fs.mkdir('/var/log/journal/3f6a8c1d2b4e4a7f9c0d5e6b7a8c9d01', { owner: 'root', group: 'systemd-journal', mode: 0o2755 }); }
  };
})();
window.SYS_INIT.push(function seedLogConfig(shell) {
  shell.sys.rsyslogApplied = Journal.parseRsyslog(shell);
  shell.sys.journaldStorage = Journal.parseJournald(shell);
});
window.FS_SEEDS.push(function seedTimeBootFiles(fs, mk, mkfile) {
  mk('/etc/rsyslog.d');
  mkfile('/etc/rsyslog.conf', '# /etc/rsyslog.conf configuration file for rsyslog\n#\n# For more information install rsyslog-doc and see\n# /usr/share/doc/rsyslog-doc/html/configuration/index.html\n\n#################\n#### MODULES ####\n#################\n\nmodule(load="imuxsock") # provides support for local system logging\nmodule(load="imklog")   # provides kernel logging support\n\n###########################\n#### GLOBAL DIRECTIVES ####\n###########################\n\n$ActionFileDefaultTemplate RSYSLOG_TraditionalFileFormat\n$RepeatedMsgReduction on\n$FileOwner syslog\n$FileGroup adm\n$FileCreateMode 0640\n$DirCreateMode 0755\n$Umask 0022\n$PrivDropToUser syslog\n$PrivDropToGroup syslog\n$WorkDirectory /var/spool/rsyslog\n\n###############\n#### RULES ####\n###############\n\n$IncludeConfig /etc/rsyslog.d/*.conf\n', { mode: 0o644 });
  mkfile('/etc/rsyslog.d/50-default.conf', '#  Default rules for rsyslog.\n#\n#\t\t\tFor more information see rsyslog.conf(5) and /etc/rsyslog.conf\n\n#\n# First some standard log files.  Log by facility.\n#\nauth,authpriv.*\t\t\t/var/log/auth.log\n*.*;auth,authpriv.none\t\t-/var/log/syslog\n#cron.*\t\t\t\t/var/log/cron.log\n#daemon.*\t\t\t-/var/log/daemon.log\nkern.*\t\t\t\t-/var/log/kern.log\n#lpr.*\t\t\t\t-/var/log/lpr.log\nmail.*\t\t\t\t-/var/log/mail.log\n#user.*\t\t\t\t-/var/log/user.log\n\n#\n# Some "catch-all" log files.\n#\n#*.=debug;\\\n#\tauth,authpriv.none;\\\n#\tnews.none;mail.none\t-/var/log/debug\n', { mode: 0o644 });
  mk('/boot'); mk('/boot/grub');
  for (const k of ['5.15.0-105-generic', '5.15.0-91-generic']) { mkfile(`/boot/vmlinuz-${k}`, '\x7fELF kernel\n', { mode: 0o600 }); mkfile(`/boot/initrd.img-${k}`, 'initrd\n', { mode: 0o644 }); mkfile(`/boot/System.map-${k}`, 'map\n', { mode: 0o600 }); mkfile(`/boot/config-${k}`, '# kernel config\n', { mode: 0o644 }); }
  mkfile('/boot/vmlinuz', '\x7fELF kernel\n', { mode: 0o600 });
  mkfile('/etc/default/grub', '# If you change this file, run \'update-grub\' afterwards to update\n# /boot/grub/grub.cfg.\n# For full documentation of the options in this file, see:\n#   info -f grub -n \'Simple configuration\'\n\nGRUB_DEFAULT=0\nGRUB_TIMEOUT_STYLE=hidden\nGRUB_TIMEOUT=2\nGRUB_DISTRIBUTOR=`lsb_release -i -s 2> /dev/null || echo Debian`\nGRUB_CMDLINE_LINUX_DEFAULT="quiet splash"\nGRUB_CMDLINE_LINUX=""\n\n# Uncomment to show every kernel as a top-level entry (no "Advanced options" submenu)\nGRUB_DISABLE_SUBMENU=y\n# Uncomment to hide the recovery-mode entries\nGRUB_DISABLE_RECOVERY="true"\n', { mode: 0o644 });
  mkfile('/boot/grub/grubenv', '# GRUB Environment Block\nsaved_entry=0\n', { mode: 0o600 });
  mkfile('/proc/cmdline', 'BOOT_IMAGE=/boot/vmlinuz-5.15.0-105-generic root=UUID=3d2c1b0a-8f7e-4d6c-9b5a-4e3f2a1b0c9d ro quiet splash\n', { mode: 0o444 });
  mkfile('/etc/timezone', 'America/New_York\n', { mode: 0o644 });
  mk('/usr/share/zoneinfo');
});

/* ================= dmesg ================= */
register('dmesg', async (ctx, args) => {
  const sh = ctx.shell;
  if (ctx.user !== 'root' && sh.sys.sysctl && sh.sys.sysctl['kernel.dmesg_restrict'] === '1') { ctx.err('dmesg: read kernel buffer failed: Operation not permitted\n'); return 1; }
  let lines = sh.sys.dmesgLog.slice();
  if (args.includes('-T')) lines = lines.map(l => l.replace(/^\[\s*([\d.]+)\]/, (m, s) => `[${Clock.format('%a %b %e %H:%M:%S %Y', sh.sys.bootTime + parseFloat(s) * 1000, Clock.tz(sh))}]`));
  if (args.includes('-H')) lines = lines.slice();
  const pat = args.indexOf('--level'); if (pat >= 0) { /* level filters are not simulated */ }
  ctx.out(lines.join('\n') + '\n');
  return 0;
}, 'dmesg - print the kernel ring buffer\n\nUsage: sudo dmesg | tail      the most recent kernel messages (device events, AppArmor denials, disk errors)\n       sudo dmesg -T          with readable timestamps\nOn Ubuntu a normal user is not allowed to read it (kernel.dmesg_restrict = 1).');

(function () {
  const root = (ctx) => ctx.user === 'root';
  const pad = (s, n) => String(s).padEnd(n);
  const zones = () => { try { if (Intl.supportedValuesOf) return Intl.supportedValuesOf('timeZone').concat(['UTC']).sort(); } catch (e) { /* fall back */ } return ['Africa/Cairo', 'America/Chicago', 'America/Denver', 'America/Los_Angeles', 'America/New_York', 'Asia/Tokyo', 'Australia/Sydney', 'Europe/Berlin', 'Europe/London', 'Europe/Paris', 'UTC']; };
  const validZone = (z) => { try { new Intl.DateTimeFormat('en-US', { timeZone: z }); return /^[A-Za-z_]+(\/[A-Za-z_+\-0-9]+)*$/.test(z) || z === 'UTC'; } catch (e) { return false; } };
  const ntpActive = (sh) => Systemd.rt(sh, 'chrony.service').active === 'active' || Systemd.rt(sh, 'systemd-timesyncd.service').active === 'active';
  const synced = (sh) => ntpActive(sh) && Net.reach(sh, '192.168.50.254').ok;

  /* ================= timedatectl ================= */
  register('timedatectl', async (ctx, args) => {
    const sh = ctx.shell; const tz = Clock.tz(sh); const now = Clock.now(sh);
    const sub = args.filter(a => !a.startsWith('-'))[0] || 'status';
    const p = Clock.parts(now, tz);
    const off = (m) => `${m < 0 ? '-' : '+'}${String(Math.floor(Math.abs(m) / 60)).padStart(2, '0')}${String(Math.abs(m) % 60).padStart(2, '0')}`;
    if (sub === 'status') {
      ctx.out(`               Local time: ${Clock.format('%a %Y-%m-%d %H:%M:%S %Z', now, tz)}\n           Universal time: ${Clock.format('%a %Y-%m-%d %H:%M:%S UTC', now, 'UTC')}\n                 RTC time: ${Clock.format('%a %Y-%m-%d %H:%M:%S', now, 'UTC')}\n                Time zone: ${tz} (${p.abbr}, ${off(p.offsetMin)})\nSystem clock synchronized: ${synced(sh) ? 'yes' : 'no'}\n              NTP service: ${ntpActive(sh) ? 'active' : 'inactive'}\n          RTC in local TZ: no\n`);
      return 0;
    }
    if (sub === 'show') { ctx.out(`Timezone=${tz}\nLocalRTC=no\nCanNTP=yes\nNTP=${ntpActive(sh) ? 'yes' : 'no'}\nNTPSynchronized=${synced(sh) ? 'yes' : 'no'}\nTimeUSec=${Clock.format('%a %Y-%m-%d %H:%M:%S %Z', now, tz)}\n`); return 0; }
    if (sub === 'list-timezones') { ctx.out(zones().join('\n') + '\n'); return 0; }
    const words = args.filter(a => !a.startsWith('-')); const arg = words[1];
    if (sub === 'set-timezone') {
      if (!arg) { ctx.err('Too few arguments.\n'); return 1; }
      if (!root(ctx)) { ctx.err('Failed to set time zone: Interactive authentication required.\n'); return 1; }
      if (!validZone(arg)) { ctx.err(`Failed to set time zone: Invalid time zone '${arg}'\n`); return 1; }
      sh.sys.timezone = arg;
      sh.fs.writeFile('/etc/timezone', arg + '\n', { owner: 'root', group: 'root', mode: 0o644 });
      sh.fs.remove('/etc/localtime'); sh.fs.symlink('/etc/localtime', `/usr/share/zoneinfo/${arg}`, { owner: 'root', group: 'root', mode: 0o777 });
      Systemd.log(sh, 'systemd-timedated.service', `Changed time zone to '${arg}' (${Clock.parts(now, arg).abbr}).`, { ident: 'systemd-timedated' });
      return 0;
    }
    if (sub === 'set-ntp') {
      if (!arg) { ctx.err('Too few arguments.\n'); return 1; }
      if (!root(ctx)) { ctx.err('Failed to set ntp: Interactive authentication required.\n'); return 1; }
      const on = /^(true|yes|1|on)$/i.test(arg);
      if (!/^(true|false|yes|no|1|0|on|off)$/i.test(arg)) { ctx.err(`Failed to parse NTP setting: ${arg}\n`); return 1; }
      const useChrony = Pkg.installed(sh, 'chrony');
      const svc = useChrony ? 'chrony.service' : 'systemd-timesyncd.service';
      if (on) { Systemd.enable(sh, svc); const rt = Systemd.rt(sh, svc); rt.active = 'inactive'; await Systemd.startUnit(sh, svc); }
      else for (const s of ['chrony.service', 'systemd-timesyncd.service']) if (Systemd.fileFor(sh, s)) { Systemd.disable(sh, s); Systemd.stopUnit(sh, s); }
      return 0;
    }
    if (sub === 'set-time') {
      if (!root(ctx)) { ctx.err('Failed to set time: Interactive authentication required.\n'); return 1; }
      if (ntpActive(sh)) { ctx.err('Failed to set time: Automatic time synchronization is enabled\n'); return 1; }
      const t = Clock.parse(args.filter(a => !a.startsWith('-')).slice(1).join(' '), now, tz);
      if (t === null) { ctx.err(`Failed to parse time specification '${arg}'\n`); return 1; }
      sh.sys.clockOffset = t - Date.now(); return 0;
    }
    if (sub === 'timesync-status') {
      if (Systemd.rt(sh, 'systemd-timesyncd.service').active !== 'active') { ctx.err('Failed to query server: Could not activate remote peer: activation request failed: unit is masked or inactive.\n'.replace('unit is masked or inactive', 'unit is not active')); return 1; }
      ctx.out('       Server: 185.125.190.56 (ntp.ubuntu.com)\nPoll interval: 34min 8s (min: 32s; max 34min 8s)\n         Leap: normal\n      Version: 4\n      Stratum: 2\n    Reference: 83BC03DB\n    Precision: 1us (-24)\nRoot distance: 24.121ms (max: 5s)\n       Offset: +1.235ms\n        Delay: 131.231ms\n       Jitter: 4.789ms\n Packet count: 8\n    Frequency: -5.321ppm\n');
      return 0;
    }
    if (sub === 'set-local-rtc') return 0;
    ctx.err(`Unknown command verb ${sub}.\n`); return 1;
  }, 'timedatectl - control the system time and date\n\nUsage: timedatectl                       time, time zone, and whether the clock is synchronized\n       timedatectl list-timezones | grep Chicago        valid zone names\n       sudo timedatectl set-timezone America/Chicago\n       sudo timedatectl set-ntp true     keep the clock correct by asking time servers\n       timedatectl timesync-status      which time server systemd-timesyncd uses');

  /* ================= chronyc (the chrony package) ================= */
  register('chronyc', async (ctx, args) => {
    const sh = ctx.shell;
    if (Systemd.rt(sh, 'chrony.service').active !== 'active') { ctx.err('506 Cannot talk to daemon\n'); return 1; }
    const sub = args.filter(a => !a.startsWith('-'))[0] || 'tracking';
    if (sub === 'sources') {
      ctx.out(`MS Name/IP address         Stratum Poll Reach LastRx Last sample               \n===============================================================================\n^* ntp.ubuntu.com                2   6   377    34   +112us[ +145us] +/-   21ms\n^+ ${pad('ntp2.lab.example.com', 24)} 2   6   377    35  -2.1ms[-2.1ms] +/-   30ms\n`); return 0;
    }
    if (sub === 'tracking') { ctx.out('Reference ID    : B97DBE38 (ntp.ubuntu.com)\nStratum         : 3\nRef time (UTC)  : ' + Clock.format('%a %b %e %H:%M:%S %Y', Clock.now(sh) - 34000, 'UTC') + '\nSystem time     : 0.000012345 seconds fast of NTP time\nLast offset     : +0.000112 seconds\nRMS offset      : 0.000145 seconds\nFrequency       : 5.321 ppm slow\nLeap status     : Normal\n'); return 0; }
    if (sub === 'sourcestats') { ctx.out('Name/IP Address            NP  NR  Span  Frequency  Freq Skew  Offset  Std Dev\n==============================================================================\nntp.ubuntu.com              9   5   583     -0.012      0.231   +112us    41us\n'); return 0; }
    ctx.err(`501 Not authorised\n`); return 1;
  }, 'chronyc - command line interface for chrony (the time-synchronization daemon)\n\nUsage: chronyc sources      the time servers in use; the line starting ^* is the one the clock follows\n       chronyc tracking     how far the clock is from the reference time');
  Pkg.db('chrony').post = (shell) => { for (const s of ['systemd-timesyncd.service']) { Systemd.disable(shell, s); Systemd.stopUnit(shell, s); } };
  const ch = window.SYSTEMD_VENDOR.find(x => x.name === 'chrony.service'); if (ch) { ch.daemon.user = 'root'; }

  /* ================= GRUB ================= */
  const KERNELS = ['5.15.0-105-generic', '5.15.0-91-generic'];
  const readGrubVars = (sh) => {
    const f = sh.fs.lookup('/etc/default/grub'); const v = {};
    if (f && f.type === 'file') for (const raw of f.content.split('\n')) { const l = raw.trim(); if (!l || l[0] === '#') continue; const m = /^(\w+)=(.*)$/.exec(l); if (m) v[m[1]] = m[2].replace(/^"(.*)"$/, '$1').replace(/^'(.*)'$/, '$1'); }
    return v;
  };
  const grubCfg = (sh) => {
    const v = readGrubVars(sh); const cmd = [v.GRUB_CMDLINE_LINUX_DEFAULT, v.GRUB_CMDLINE_LINUX].filter(Boolean).join(' ');
    const root = 'UUID=3d2c1b0a-8f7e-4d6c-9b5a-4e3f2a1b0c9d';
    const def = v.GRUB_DEFAULT === undefined ? '0' : v.GRUB_DEFAULT;
    const lines = ['#', '# DO NOT EDIT THIS FILE', '#', '# It is automatically generated by grub-mkconfig using templates', "# from /etc/grub.d and settings from /etc/default/grub", '#', '### BEGIN /etc/grub.d/00_header ###', 'if [ -s $prefix/grubenv ]; then\n  load_env\nfi'];
    lines.push(def === 'saved' ? 'if [ "${next_entry}" ] ; then\n   set default="${next_entry}"\n   set next_entry=\n   save_env next_entry\n   set boot_once=true\nelse\n   set default="${saved_entry}"\nfi' : `set default="${def}"`);
    lines.push(`set timeout=${v.GRUB_TIMEOUT || 5}`, '### END /etc/grub.d/00_header ###', '', '### BEGIN /etc/grub.d/10_linux ###');
    KERNELS.forEach((k, i) => { lines.push(`menuentry 'Ubuntu${i === 0 ? '' : ', with Linux ' + k}' --class ubuntu --class gnu-linux --class gnu --class os $menuentry_id_option 'gnulinux-simple-${root.slice(5)}' {\n\tload_video\n\tgfxmode $linux_gfx_mode\n\tinsmod gzio\n\tset root='hd0,gpt1'\n\techo\t'Loading Linux ${k} ...'\n\tlinux\t/boot/vmlinuz-${k} root=${root} ro ${cmd}\n\techo\t'Loading initial ramdisk ...'\n\tinitrd\t/boot/initrd.img-${k}\n}`.replace("menuentry 'Ubuntu'", `menuentry 'Ubuntu, with Linux ${k}'`)); });
    lines.push('### END /etc/grub.d/10_linux ###', '');
    return lines.join('\n');
  };
  const grubEntries = (sh) => { const f = sh.fs.lookup('/boot/grub/grub.cfg'); const out = []; if (f) for (const m of f.content.matchAll(/^menuentry '([^']+)'/gm)) out.push(m[1]); return out; };
  const defaultIndex = (sh) => {
    const f = sh.fs.lookup('/boot/grub/grub.cfg'); if (!f) return null;
    if (/set default="\$\{saved_entry\}"/.test(f.content)) { const e = sh.fs.lookup('/boot/grub/grubenv'); const m = e && /saved_entry=(\S+)/.exec(e.content); return m ? m[1] : '0'; }
    const m = /^set default="([^"]*)"/m.exec(f.content); return m ? m[1] : '0';
  };
  window.Grub = { entries: grubEntries, defaultIndex, vars: readGrubVars, generate: grubCfg };
  window.SYS_INIT.push(function seedGrub(shell) { if (!shell.fs.lookup('/boot/grub/grub.cfg')) shell.fs.writeFile('/boot/grub/grub.cfg', grubCfg(shell), { owner: 'root', group: 'root', mode: 0o444 }); });
  const mkconfig = async (ctx, args) => {
    const sh = ctx.shell;
    if (!root(ctx)) { ctx.err('/usr/sbin/grub-mkconfig: This script must be run as root\n'); return 1; }
    const oi = args.indexOf('-o'); const target = oi >= 0 ? sh.fs.norm(args[oi + 1], ctx.cwd, sh.env.HOME) : null;
    const text = grubCfg(sh);
    ctx.err("Sourcing file `/etc/default/grub'\nSourcing file `/etc/default/grub.d/init-select.cfg'\nGenerating grub configuration file ...\n");
    if (target) sh.fs.writeFile(target, text, { owner: 'root', group: 'root', mode: 0o444 }); else { ctx.out(text); }
    ctx.err(`Found linux image: /boot/vmlinuz-${KERNELS[0]}\nFound initrd image: /boot/initrd.img-${KERNELS[0]}\nFound linux image: /boot/vmlinuz-${KERNELS[1]}\nFound initrd image: /boot/initrd.img-${KERNELS[1]}\nWarning: os-prober will not be executed to detect other bootable partitions.\nSystems on them will not be added to the GRUB boot configuration.\nCheck GRUB_DISABLE_OS_PROBER documentation entry.\nAdding boot menu entry for UEFI Firmware Settings ...\ndone\n`);
    return 0;
  };
  register('update-grub', (ctx, args) => mkconfig(ctx, ['-o', '/boot/grub/grub.cfg']), 'update-grub - regenerate /boot/grub/grub.cfg from /etc/default/grub\n\nUsage: sudo update-grub      run it after every change to /etc/default/grub — editing the file alone changes nothing at the next boot');
  register('grub-mkconfig', mkconfig, 'grub-mkconfig - generate a GRUB configuration file\n\nUsage: sudo grub-mkconfig -o /boot/grub/grub.cfg');
  register('grub-set-default', async (ctx, args) => {
    const sh = ctx.shell; if (!root(ctx)) { ctx.err('grub-set-default: error: cannot open /boot/grub/grubenv: Permission denied.\n'); return 1; }
    const n = args[0]; if (n === undefined) { ctx.err('Usage: grub-set-default [OPTION] MENU_ENTRY\n'); return 1; }
    const entries = grubEntries(sh);
    if (!/^\d+$/.test(n) && !entries.includes(n)) { ctx.err(`grub-set-default: error: no such entry: ${n}.\n`); return 1; }
    sh.fs.writeFile('/boot/grub/grubenv', `# GRUB Environment Block\nsaved_entry=${n}\n`, { owner: 'root', group: 'root', mode: 0o600 });
    return 0;
  }, 'grub-set-default - set the saved default boot entry\n\nUsage: sudo grub-set-default 1      (takes effect only if /etc/default/grub has GRUB_DEFAULT=saved and update-grub was run)');
  register('grub-reboot', async (ctx, args) => { if (!root(ctx)) { ctx.err('grub-reboot: error: cannot open /boot/grub/grubenv: Permission denied.\n'); return 1; } return 0; }, 'grub-reboot - set the default boot entry for the next boot only');
  register('grub-editenv', async (ctx, args) => {
    const f = ctx.shell.fs.lookup('/boot/grub/grubenv');
    if (args.includes('list') || args.length === 0 || args[args.length - 1] === 'list') { if (!f || !ctx.shell.fs.can(f, 'r', ctx.user)) { ctx.err('grub-editenv: error: cannot open `/boot/grub/grubenv\': Permission denied.\n'); return 1; } ctx.out(f.content.split('\n').filter(l => l && l[0] !== '#').join('\n') + '\n'); return 0; }
    ctx.err('grub-editenv: this lab supports: grub-editenv list\n'); return 1;
  }, 'grub-editenv - manage the GRUB environment block\n\nUsage: sudo grub-editenv list      show saved_entry (the default menu entry when GRUB_DEFAULT=saved)');
  register('grub-install', async (ctx) => { if (!root(ctx)) { ctx.err('grub-install: error: You must be root.\n'); return 1; } ctx.out('Installing for x86_64-efi platform.\nInstallation finished. No error reported.\n'); return 0; }, 'grub-install - install GRUB to a device');
})();
