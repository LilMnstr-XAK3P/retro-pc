/* Remote access: other lab machines (serverb, servera) with their own filesystems, ssh, ssh-keygen, ssh-copy-id,
   scp, sftp and rsync, host-key checking (known_hosts), key and password login, and the effective sshd configuration. */
'use strict';

const Ssh = {
  /* ---------- keys ---------- */
  b64(bytes) { let s = ''; const t = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'; for (let i = 0; i < bytes.length; i += 3) { const n = (bytes[i] << 16) | ((bytes[i + 1] || 0) << 8) | (bytes[i + 2] || 0); s += t[(n >> 18) & 63] + t[(n >> 12) & 63] + (i + 1 < bytes.length ? t[(n >> 6) & 63] : '=') + (i + 2 < bytes.length ? t[n & 63] : '='); } return s; },
  unb64(s) { const t = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'; const out = []; s = s.replace(/=+$/, ''); let buf = 0, bits = 0; for (const c of s) { const v = t.indexOf(c); if (v < 0) continue; buf = (buf << 6) | v; bits += 6; if (bits >= 8) { bits -= 8; out.push((buf >> bits) & 255); } } return out; },
  rnd(n) { const a = []; for (let i = 0; i < n; i++) a.push(Math.floor(Math.random() * 256)); return a; },
  seeded(seed, n) { let h = 2166136261; const out = []; for (let i = 0; i < n; i++) { for (const ch of seed + ':' + i) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0; out.push(h & 255); } return out; },
  blob(type, bytes) { const name = Array.from(type).map(c => c.charCodeAt(0)); return [0, 0, 0, name.length, ...name, 0, 0, 0, bytes.length, ...bytes]; },
  pubLine(type, bytes, comment) { return `${type} ${this.b64(this.blob(type, bytes))}${comment ? ' ' + comment : ''}`; },
  async fingerprint(pubB64) {
    const bytes = this.unb64(pubB64);
    let digest;
    try { if (globalThis.crypto && crypto.subtle) digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(bytes)))); } catch (e) { /* fall back */ }
    if (!digest) digest = this.seeded(pubB64, 32);
    return 'SHA256:' + this.b64(digest).replace(/=+$/, '');
  },
  randomart(bytesIn, label) {
    // the "drunken bishop" walk over a 17x9 board
    const W = 17, H = 9; const b = new Array(W * H).fill(0); let x = 8, y = 4;
    for (const byte of bytesIn) for (let s = 0; s < 8; s += 2) { const d = (byte >> s) & 3; x = Math.max(0, Math.min(W - 1, x + (d & 1 ? 1 : -1))); y = Math.max(0, Math.min(H - 1, y + (d & 2 ? 1 : -1))); b[y * W + x]++; }
    const chars = ' .o+=*BOX@%&#/^'; const rows = [];
    for (let r = 0; r < H; r++) { let line = ''; for (let c = 0; c < W; c++) line += (r === 4 && c === 8) ? 'S' : chars[Math.min(b[r * W + c], chars.length - 1)]; rows.push('|' + line + '|'); }
    const top = `+--[${label}]`; const bottom = '+----[SHA256]-----+';
    return [top.padEnd(19, '-') + '+', ...rows, bottom].join('\n');
  },
  sshDir(sh, user) { return sh.homeOf(user) + '/.ssh'; },
  readIdentities(sh, user, extra) {
    const dir = this.sshDir(sh, user); const out = [];
    const names = extra ? [extra] : ['id_rsa', 'id_ecdsa', 'id_ed25519'].map(n => dir + '/' + n);
    for (const p of names) {
      const f = sh.fs.lookup(p);
      if (!f || f.type !== 'file') continue;
      const m = /KEYPAIR:(\S+)\s+(\S+)/.exec(this.decodePrivate(f.content));
      if (m) out.push({ path: p, type: m[1], blob: m[2] });
    }
    return out;
  },
  decodePrivate(text) { const body = text.split('\n').filter(l => l && !/^-----/.test(l)).join(''); return String.fromCharCode(...this.unb64(body)); },
  encodePrivate(type, blobB64, label) { const payload = `KEYPAIR:${type} ${blobB64}\n${Array.from({ length: 40 }, () => Math.floor(Math.random() * 10)).join('')}`; const b = this.b64(Array.from(payload).map(c => c.charCodeAt(0))); const lines = b.match(/.{1,70}/g) || []; return `-----BEGIN OPENSSH PRIVATE KEY-----\n${lines.join('\n')}\n-----END OPENSSH PRIVATE KEY-----\n`; },
  authorizedBlobs(fs, home) { const f = fs.lookup(home + '/.ssh/authorized_keys'); if (!f || f.type !== 'file') return []; return f.content.split('\n').map(l => l.trim()).filter(l => l && l[0] !== '#').map(l => l.split(/\s+/)[1]).filter(Boolean); },

  /* ---------- sshd configuration ---------- */
  effective(sh, fs) {
    const cfg = {}; const seen = new Set();
    const readFile = (path, depth = 0) => {
      const f = fs.lookup(path); if (!f || f.type !== 'file' || depth > 5) return;
      for (const raw of f.content.split('\n')) {
        const l = raw.trim(); if (!l || l[0] === '#') continue;
        const m = /^(\S+)(?:\s+|\s*=\s*)(.+)$/.exec(l); if (!m) continue;
        const key = m[1].toLowerCase();
        if (key === 'include') { for (const pat of m[2].split(/\s+/)) { const dir = pat.replace(/\/[^/]*$/, ''); const d = fs.lookup(dir.startsWith('/') ? dir : '/etc/ssh/' + dir); if (d && d.type === 'dir') for (const n of Object.keys(d.children).sort()) if (/\.conf$/.test(n)) readFile((dir.startsWith('/') ? dir : '/etc/ssh/' + dir) + '/' + n, depth + 1); } continue; }
        if (!seen.has(key)) { seen.add(key); cfg[key] = m[2].trim(); }
      }
    };
    readFile('/etc/ssh/sshd_config');
    const def = { permitrootlogin: 'prohibit-password', passwordauthentication: 'yes', pubkeyauthentication: 'yes', port: '22', permitemptypasswords: 'no', x11forwarding: 'yes', maxauthtries: '6', usepam: 'yes', challengeresponseauthentication: 'no', kbdinteractiveauthentication: 'no', allowusers: '' };
    return { ...def, ...cfg };
  },
  checkConfig(fs) {
    const f = fs.lookup('/etc/ssh/sshd_config'); const valid = new Set(['port', 'addressfamily', 'listenaddress', 'permitrootlogin', 'passwordauthentication', 'pubkeyauthentication', 'permitemptypasswords', 'challengeresponseauthentication', 'kbdinteractiveauthentication', 'usepam', 'x11forwarding', 'printmotd', 'acceptenv', 'subsystem', 'include', 'maxauthtries', 'allowusers', 'denyusers', 'allowgroups', 'logingracetime', 'clientaliveinterval', 'clientalivecountmax', 'banner', 'hostkey', 'loglevel', 'authorizedkeysfile', 'maxsessions', 'strictmodes', 'usedns', 'tcpkeepalive', 'permittunnel', 'allowtcpforwarding', 'gatewayports', 'printlastlog', 'syslogfacility', 'ciphers', 'macs', 'kexalgorithms', 'match', 'authenticationmethods', 'hostbasedauthentication', 'ignorerhosts', 'x11displayoffset', 'compression', 'permituserenvironment', 'protocol', 'maxstartups', 'pidfile']);
    if (!f || f.type !== 'file') return null;
    const lines = f.content.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i].trim(); if (!l || l[0] === '#') continue;
      const kw = l.split(/[\s=]/)[0];
      if (!valid.has(kw.toLowerCase())) return { line: i + 1, msg: `Bad configuration option: ${kw}` };
      const m = /^(\S+)(?:\s+|\s*=\s*)(.*)$/.exec(l);
      if (!m) return { line: i + 1, msg: 'missing argument.' };
      const k = m[1].toLowerCase();
      if (['passwordauthentication', 'pubkeyauthentication', 'permitemptypasswords', 'usepam', 'x11forwarding', 'challengeresponseauthentication'].includes(k) && !/^(yes|no)$/i.test(m[2])) return { line: i + 1, msg: `${m[1]}: Bad yes/no argument: ${m[2]}`.replace(/^[^:]+: /, '') ? `Bad yes/no argument: ${m[2]}` : '' };
      if (k === 'permitrootlogin' && !/^(yes|no|prohibit-password|without-password|forced-commands-only)$/i.test(m[2])) return { line: i + 1, msg: `Bad PermitRootLogin ${m[2]}`.replace('Bad PermitRootLogin ', 'unsupported PermitRootLogin option: ') };
      if (k === 'port' && !/^\d+$/.test(m[2])) return { line: i + 1, msg: `Badly formatted port number.` };
    }
    return null;
  },

  /* ---------- remote machines ---------- */
  remote(shell, name) {
    const short = String(name).replace(/\.lab\.example\.com$/, '');
    const host = window.REMOTE_HOSTS[short];
    if (!host || host.router) return null;
    const store = shell.sys.remoteBox || (shell.sys.remoteBox = {});
    if (!store[short]) {
      const keep = VFS.umask; VFS.umask = 0o022;
      const fs = new VFS(); VFS.umask = keep;
      const put = (p, c, mode, owner) => { let cur = ''; for (const part of p.split('/').slice(1, -1)) { cur += '/' + part; if (!fs.lookup(cur)) fs.mkdir(cur, { owner: owner || 'root', group: owner || 'root', mode: 0o755 }); } fs.writeFile(p, c, { owner: owner || 'root', group: owner || 'root', mode: mode || 0o644 }); };
      put('/etc/hostname', short + '\n'); put('/home/student/README.txt', `Welcome to ${short}!\nThis is a lab machine.\n`, 0o644, 'student'); put('/home/student/docs/notes.txt', `notes kept on ${short}\n`, 0o644, 'student'); put('/home/student/docs/plan.txt', 'step 1\nstep 2\n', 0o644, 'student');
      put('/home/student/docs/old/archive.txt', 'old things\n', 0o644, 'student');
      for (const [t, bits] of [['ssh-rsa', 372], ['ecdsa-sha2-nistp256', 104], ['ssh-ed25519', 32]]) { const n = t === 'ssh-rsa' ? 'rsa' : t === 'ssh-ed25519' ? 'ed25519' : 'ecdsa'; const bytes = this.seeded(short + n, bits); put(`/etc/ssh/ssh_host_${n}_key.pub`, this.pubLine(t, bytes, `root@${short}`) + '\n'); put(`/etc/ssh/ssh_host_${n}_key`, this.encodePrivate(t, this.b64(this.blob(t, bytes)), ''), 0o600); }
      put('/etc/ssh/sshd_config', 'Include /etc/ssh/sshd_config.d/*.conf\nPermitRootLogin prohibit-password\nPasswordAuthentication yes\nPubkeyAuthentication yes\nUsePAM yes\n');
      const term = { write() {}, writeln() {}, writeHTML() {}, clear() {}, renderInput() {}, scrollToBottom() {}, readLine: async () => null, readSecret: async () => null, readAllInput: async () => '', openEditor: async () => ({ saved: false }), inputQueue: [] };
      const keepS = window.SCHED_AUTO; window.SCHED_AUTO = false;
      let cs; try { cs = new Shell(fs, term); } finally { window.SCHED_AUTO = keepS; }
      cs.becomeUser('student'); cs.cwd = '/home/student'; cs.env.HOSTNAME = short; cs.mainShell = shell; cs.env.PWD = cs.cwd;
      cs.sys.net = { ifaces: { lo: { up: true, mac: '00:00:00:00:00:00', addrs: ['127.0.0.1/8'], mtu: 65536 }, ens3: { up: true, mac: '52:54:00:12:34:99', addrs: [host.ip + '/24'], mtu: 1500, gw: '192.168.50.254' } }, routes: [], dns: ['192.168.50.254'], search: ['lab.example.com'] };
      store[short] = { name: short, host, fs, cs, users: { student: 'student', root: 'rootpw' } };
    }
    return store[short];
  },
  hostKey(shell, short, type) { const n = type === 'ssh-rsa' ? 'rsa' : type === 'ssh-ed25519' ? 'ed25519' : 'ecdsa'; return this.seeded(short + n, type === 'ssh-rsa' ? 372 : type === 'ssh-ed25519' ? 32 : 104); },
  knownHosts(sh, user) { const f = sh.fs.lookup(sh.homeOf(user) + '/.ssh/known_hosts'); return f && f.type === 'file' ? f.content.split('\n').filter(Boolean) : []; },
};
window.Ssh = Ssh;

(function () {
  const root = (ctx) => ctx.user === 'root';
  const home = (ctx) => ctx.shell.homeOf(ctx.user);
  const ensureSshDir = (ctx) => { const d = Ssh.sshDir(ctx.shell, ctx.user); if (!ctx.shell.fs.lookup(d)) ctx.shell.fs.mkdir(d, { owner: ctx.user, group: ctx.user, mode: 0o700 }); return d; };
  const writeOwned = (ctx, path, text, mode, fsx) => { const fs = fsx || ctx.shell.fs; const n = fs.writeFile(path, text, { owner: ctx.user, group: ctx.user, mode }); n.mode = mode; n.owner = ctx.user; n.group = ctx.user; return n; };
  const reader = (ctx) => ({ line: (p) => ctx.term.readLine(p), secret: (p) => ctx.term.readSecret(p) });

  /* ================= ssh-keygen ================= */
  register('ssh-keygen', async (ctx, args) => {
    const sh = ctx.shell;
    let type = 'rsa', file = null, pass = null, comment = null, bits = null, list = false, quiet = false, rm = null, yflag = false;
    for (let i = 0; i < args.length; i++) { const a = args[i]; if (a === '-t') type = args[++i]; else if (a === '-f') file = args[++i]; else if (a === '-N') pass = args[++i]; else if (a === '-C') comment = args[++i]; else if (a === '-b') bits = parseInt(args[++i], 10); else if (a === '-l') list = true; else if (a === '-q') quiet = true; else if (a === '-R') rm = args[++i]; else if (a === '-y') yflag = true; else if (a === '-P') i++; else if (a === '-m' || a === '-a' || a === '-o') { if (a === '-m') i++; } }
    if (rm) {
      const f = sh.fs.lookup(home(ctx) + '/.ssh/known_hosts');
      if (!f) { ctx.err(`${home(ctx)}/.ssh/known_hosts not found\n`); return 1; }
      const before = f.content.split('\n').filter(Boolean); const after = before.filter(l => !l.split(' ')[0].split(',').includes(rm));
      if (before.length === after.length) { ctx.out(`Host ${rm} not found in ${home(ctx)}/.ssh/known_hosts\n`); return 0; }
      f.content = after.join('\n') + (after.length ? '\n' : ''); ctx.out(`# Host ${rm} found: line 1\n${home(ctx)}/.ssh/known_hosts updated.\nOriginal contents retained as ${home(ctx)}/.ssh/known_hosts.old\n`); return 0;
    }
    if (list || yflag) {
      let path = file; if (!path) { ctx.err('ssh-keygen: no key specified; use -f\n'); return 1; }
      path = sh.fs.norm(path, ctx.cwd, sh.env.HOME);
      let f = sh.fs.lookup(path); let blobLine = null;
      if (f && f.type === 'file') { if (/^ssh-|^ecdsa-/.test(f.content)) blobLine = f.content.split('\n')[0]; else { const m = /KEYPAIR:(\S+)\s+(\S+)/.exec(Ssh.decodePrivate(f.content)); if (m) blobLine = `${m[1]} ${m[2]} ${sh.fs.lookup(path + '.pub') ? sh.fs.lookup(path + '.pub').content.split(' ').slice(2).join(' ').trim() : ''}`; } }
      if (!blobLine) { ctx.err(`${file}: No such file or directory\n`); return 1; }
      if (yflag) { ctx.out(blobLine + '\n'); return 0; }
      const [t, b, ...c] = blobLine.split(' ');
      const bytes = Ssh.unb64(b).length; const sz = { 'ssh-rsa': 3072, 'ssh-ed25519': 256, 'ecdsa-sha2-nistp256': 256 }[t] || 256;
      ctx.out(`${sz} ${await Ssh.fingerprint(b)} ${c.join(' ') || 'no comment'} (${t === 'ssh-rsa' ? 'RSA' : t === 'ssh-ed25519' ? 'ED25519' : 'ECDSA'})\n`); void bytes; return 0;
    }
    const T = { rsa: 'ssh-rsa', ed25519: 'ssh-ed25519', ecdsa: 'ecdsa-sha2-nistp256', dsa: null };
    if (!(type in T) || T[type] === null) { ctx.err(`unknown key type ${type}\n`); return 1; }
    const defName = `id_${type}`;
    const dir = ensureSshDir(ctx);
    if (!file) {
      if (ctx.stdin !== undefined && !quiet) { /* interactive */ }
      if (!quiet) ctx.out(`Generating public/private ${type} key pair.\n`);
      const ans = await ctx.term.readLine(`Enter file in which to save the key (${dir}/${defName}): `);
      file = ans && ans.trim() ? ans.trim() : `${dir}/${defName}`;
    }
    const path = sh.fs.norm(file, ctx.cwd, sh.env.HOME);
    if (sh.fs.lookup(path)) {
      ctx.out(`${path} already exists.\n`);
      const a = await ctx.term.readLine('Overwrite (y/n)? ');
      if (!/^y/i.test((a || '').trim())) { ctx.out(''); return 1; }
    }
    if (pass === null) {
      const p1 = await ctx.term.readSecret('Enter passphrase (empty for no passphrase): ');
      const p2 = await ctx.term.readSecret('Enter same passphrase again: ');
      if ((p1 || '') !== (p2 || '')) { ctx.out('Passphrases do not match.  Try again.\n'); return 1; }
      if (p1 && p1.length < 5) { ctx.err('Passphrase too short: have 5 characters, need at least 5\n'.replace('have 5', `have ${p1.length}`)); return 1; }
    }
    const bytes = Ssh.rnd(type === 'rsa' ? 372 : type === 'ed25519' ? 32 : 65);
    const t = T[type]; const blobB64 = Ssh.b64(Ssh.blob(t, bytes));
    const cm = comment !== null ? comment : `${ctx.user}@${sh.env.HOSTNAME}`;
    const parent = path.replace(/\/[^/]*$/, '') || '/';
    if (!sh.fs.lookup(parent)) { ctx.err(`Saving key "${file}" failed: No such file or directory\n`); return 1; }
    writeOwned(ctx, path, Ssh.encodePrivate(t, blobB64, cm), 0o600);
    writeOwned(ctx, path + '.pub', `${t} ${blobB64} ${cm}\n`, 0o644);
    const fp = await Ssh.fingerprint(blobB64);
    if (!quiet) ctx.out(`Your identification has been saved in ${path}\nYour public key has been saved in ${path}.pub\nThe key fingerprint is:\n${fp} ${cm}\nThe key's randomart image is:\n${Ssh.randomart(Ssh.seeded(blobB64, 16), `${type === 'rsa' ? 'RSA 3072' : type === 'ed25519' ? 'ED25519 256' : 'ECDSA 256'}`)}\n`);
    return 0;
  }, 'ssh-keygen - create, manage and convert authentication keys\n\nUsage: ssh-keygen -t ed25519          make a key pair in ~/.ssh/id_ed25519 (private) and id_ed25519.pub (public)\n       ssh-keygen -t rsa -b 3072 -f ~/.ssh/mykey -N ""      options set everything, no questions asked\n       ssh-keygen -l -f FILE        show a key\'s fingerprint\n       ssh-keygen -R HOST           forget a host in known_hosts\n\nKeep the private key secret (mode 600); give the .pub file to the servers you want to log in to.');

  /* ================= connecting ================= */
  // Returns { ok, rem|self, user } after host-key check and authentication, or { err, code }.
  async function connect(ctx, userIn, hostIn, opts) {
    const sh = ctx.shell; const user = userIn || ctx.user;
    const r = Net.resolve(sh, hostIn);
    if (!r) { ctx.err(`ssh: Could not resolve hostname ${hostIn}: Name or service not known\n`); return { err: 1, code: 255 }; }
    const reach = Net.reach(sh, r.ip);
    if (!reach.ok) { ctx.err(`ssh: connect to host ${hostIn} port ${opts.port || 22}: ${reach.why === 'unreachable' ? 'Network is unreachable' : reach.why === 'host' ? 'No route to host' : 'Connection timed out'}\n`); return { err: 1, code: 255 }; }
    const isSelf = Net.ownIps(sh).includes(r.ip) || r.ip === '127.0.0.1';
    let target, cfg, shortName;
    if (isSelf) {
      if (Systemd.rt(sh, 'ssh.service').active !== 'active') { ctx.err(`ssh: connect to host ${hostIn} port ${opts.port || 22}: Connection refused\n`); return { err: 1, code: 255 }; }
      cfg = sh.sys.sshdApplied || Ssh.effective(sh, sh.fs); target = { self: true, fs: sh.fs, name: sh.env.HOSTNAME }; shortName = sh.env.HOSTNAME;
      if (!Acct.user(sh.fs, user)) { /* unknown user */ }
    } else {
      const rem = Ssh.remote(sh, hostIn.includes('.') && !Net.validIp(hostIn) ? hostIn : (r.host ? Object.keys(window.REMOTE_HOSTS).find(k => window.REMOTE_HOSTS[k] === r.host) : hostIn));
      const remote = rem || (r.host ? Ssh.remote(sh, Object.keys(window.REMOTE_HOSTS).find(k => window.REMOTE_HOSTS[k] === r.host)) : null);
      if (!remote) { ctx.err(`ssh: connect to host ${hostIn} port ${opts.port || 22}: Connection refused\n`); return { err: 1, code: 255 }; }
      if (remote.host.down || remote.host.sshDown) { ctx.err(`ssh: connect to host ${hostIn} port ${opts.port || 22}: ${remote.host.sshDown ? 'Connection refused' : 'Connection timed out'}\n`); return { err: 1, code: 255 }; }
      target = { rem: remote, fs: remote.fs, name: remote.name }; cfg = Ssh.effective(sh, remote.fs); shortName = remote.name;
      remote.host.seen = true;
    }
    // ---- host key ----
    const hk = Ssh.hostKey(sh, shortName, 'ssh-ed25519'); const hkb = Ssh.b64(Ssh.blob('ssh-ed25519', hk)); const fp = await Ssh.fingerprint(hkb);
    const kh = Ssh.knownHosts(sh, ctx.user);
    const names = [hostIn, r.ip];
    const known = kh.find(l => l.split(' ')[0].split(',').some(n => names.includes(n)));
    if (known && known.split(' ')[2] !== hkb && !opts.noCheck) {
      ctx.err(`@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@\n@    WARNING: REMOTE HOST IDENTIFICATION HAS CHANGED!     @\n@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@\nIT IS POSSIBLE THAT SOMEONE IS DOING SOMETHING NASTY!\nHost key verification failed.\n`);
      return { err: 1, code: 255 };
    }
    if (!known) {
      if (opts.strict === 'no' || opts.strict === 'accept-new') { /* accept silently */ }
      else {
        ctx.out(`The authenticity of host '${hostIn} (${r.ip})' can't be established.\nED25519 key fingerprint is ${fp}.\nThis key is not known by any other names\n`);
        const ans = await ctx.term.readLine('Are you sure you want to continue connecting (yes/no/[fingerprint])? ');
        if (ans === null || ans === undefined || !/^(yes|y)$/i.test((ans || '').trim()) && (ans || '').trim() !== fp) { ctx.err('Host key verification failed.\n'); return { err: 1, code: 255 }; }
      }
      const dir = ensureSshDir(ctx);
      const f = sh.fs.lookup(dir + '/known_hosts');
      const line = `${hostIn}${hostIn !== r.ip ? ',' + r.ip : ''} ssh-ed25519 ${hkb}\n`;
      if (f) f.content += line; else writeOwned(ctx, dir + '/known_hosts', line, 0o644);
      ctx.err(`Warning: Permanently added '${hostIn}${hostIn !== r.ip ? ',' + r.ip : ''}' (ED25519) to the list of known hosts.\n`);
    }
    // ---- authentication ----
    const tfs = target.fs; const thome = target.self ? sh.homeOf(user) : '/home/' + user;
    if (target.self ? !Acct.user(tfs, user) : user !== 'student' && user !== 'root') { /* fall through to password failure */ }
    const rootBlocked = user === 'root' && cfg.permitrootlogin === 'no';
    const allowedUsers = cfg.allowusers ? cfg.allowusers.split(/\s+/) : null;
    const userBlocked = allowedUsers && !allowedUsers.includes(user);
    // public key
    if (cfg.pubkeyauthentication !== 'no' && !rootBlocked && !userBlocked) {
      const auth = Ssh.authorizedBlobs(tfs, thome);
      for (const id of Ssh.readIdentities(sh, ctx.user, opts.identity)) if (auth.includes(id.blob)) { return { ok: true, ...target, user, thome, how: 'publickey' }; }
    }
    if (cfg.passwordauthentication === 'no' || rootBlocked || userBlocked || (user === 'root' && cfg.permitrootlogin === 'prohibit-password')) {
      ctx.err(`${user}@${hostIn}: Permission denied (publickey${cfg.passwordauthentication !== 'no' && !rootBlocked ? ',password' : ''}).\n`.replace('(publickey,password)', '(publickey)'));
      if (cfg.passwordauthentication !== 'no' && user === 'root' && !rootBlocked) { /* prohibit-password */ }
      return { err: 1, code: 255 };
    }
    // password
    const want = target.self ? (sh.userdb[user] ? sh.userdb[user].pw : null) : target.rem.users[user];
    for (let tries = 0; tries < 3; tries++) {
      const pw = await ctx.term.readSecret(`${user}@${hostIn}'s password: `);
      if (pw === null || pw === undefined) { ctx.err(`${user}@${hostIn}: Permission denied (publickey,password).\n`); return { err: 1, code: 255 }; }
      if (want !== undefined && want !== null && pw === want) return { ok: true, ...target, user, thome, how: 'password' };
      if (tries < 2) ctx.err('Permission denied, please try again.\n');
    }
    ctx.err(`${user}@${hostIn}: Permission denied (publickey,password).\n`);
    return { err: 1, code: 255 };
  }
  Ssh.connect = connect;
  const parseTarget = (s, ctx) => { const m = /^(?:([^@]+)@)?(.+)$/.exec(s); return { user: m[1] || ctx.user, host: m[2] }; };
  const banner = (ctx, c) => `Welcome to Ubuntu 22.04.4 LTS (GNU/Linux 5.15.0-105-generic x86_64)\n\n * Documentation:  https://help.ubuntu.com\n * Management:     https://landscape.canonical.com\n * Support:        https://ubuntu.com/pro\n\nLast login: ${Clock.format('%a %b %e %H:%M:%S %Y', Clock.now(ctx.shell) - 3600000, Clock.tz(ctx.shell))} from ${Net.primary(ctx.shell)}\n`;

  /* ================= ssh ================= */
  register('ssh', async (ctx, args) => {
    const sh = ctx.shell;
    const opts = { port: 22, identity: null, strict: null, noCheck: false }; let login = null; const pos = [];
    for (let i = 0; i < args.length; i++) { const a = args[i]; if (a === '-p') opts.port = parseInt(args[++i], 10); else if (a === '-i') opts.identity = sh.fs.norm(args[++i], ctx.cwd, sh.env.HOME); else if (a === '-l') login = args[++i]; else if (a === '-o') { const kv = args[++i].split(/[= ]/); if (/stricthostkeychecking/i.test(kv[0])) opts.strict = kv[1]; } else if (a === '-q' || a === '-v' || a === '-t' || a === '-T' || a === '-A' || a === '-X' || a === '-4' || a === '-6' || a === '-C' || a === '-N' || a === '-n') continue; else if (a === '-F' || a === '-J' || a === '-L' || a === '-R' || a === '-D') i++; else if (a === '-V') { ctx.err('OpenSSH_8.9p1 Ubuntu-3ubuntu0.7, OpenSSL 3.0.2 15 Mar 2022\n'); return 0; } else pos.push(a); }
    if (!pos.length) { ctx.err('usage: ssh [-46AaCfGgKkMNnqsTtVvXxYy] [-B bind_interface]\n           [-b bind_address] [-c cipher_spec] [-D [bind_address:]port]\n           [-E log_file] [-e escape_char] [-F configfile] [-I pkcs11]\n           [-i identity_file] [-J [user@]host[:port]] [-L address]\n           [-l login_name] [-m mac_spec] [-O ctl_cmd] [-o option] [-p port]\n           [-Q query_option] [-R address] [-S ctl_path] [-W host:port]\n           [-w local_tun[:remote_tun]] destination [command [argument ...]]\n'); return 255; }
    const t = parseTarget(pos[0], ctx); if (login) t.user = login;
    const cmd = pos.slice(1).join(' ');
    const c = await connect(ctx, t.user, t.host, opts);
    if (c.err) return c.code;
    if (c.self) {
      if (cmd) { const res = await Systemd.runAs(sh, c.user, cmd, { cwd: c.thome }); ctx.out(res.out); return res.code; }
      ctx.out(banner(ctx, c) + '(this is the machine you are already using — add a command to run it, e.g.  ssh localhost hostname)\n'); return 0;
    }
    if (cmd) { const res = await Ctr.execIn({ cs: c.rem.cs }, cmd, { keepState: false }); ctx.out(res.out); return res.code; }
    // interactive login: swap into the remote machine
    const cs = c.rem.cs; cs.becomeUser(c.user); cs.cwd = c.thome; cs.env.PWD = cs.cwd; cs.env.HOME = c.thome;
    const saved = { fs: sh.fs, sys: sh.sys, user: sh.user, cwd: sh.cwd, env: { HOSTNAME: sh.env.HOSTNAME, HOME: sh.env.HOME, USER: sh.env.USER, LOGNAME: sh.env.LOGNAME, PWD: sh.env.PWD } };
    ctx.out(banner(ctx, c));
    sh.containerCtx = { id: 'ssh-' + c.rem.name, name: c.rem.name, saved, prompt: true, exitMsg: `logout\nConnection to ${t.host} closed.\n` };
    sh.fs = c.rem.fs; sh.sys = cs.sys; sh.fs.groupLookup = (u) => sh.groupsOf(u);
    sh.user = c.user; sh.cwd = c.thome; sh.env.HOSTNAME = c.rem.name; sh.env.HOME = c.thome; sh.env.USER = c.user; sh.env.LOGNAME = c.user; sh.env.PWD = c.thome;
    return 0;
  }, 'ssh - OpenSSH remote login client\n\nUsage: ssh [user@]host            log in (the first time you must accept the host key; then it is remembered in ~/.ssh/known_hosts)\n       ssh [user@]host COMMAND    run one command there and come back\n       ssh -i KEYFILE user@host   use a specific private key\n       ssh -p PORT host\n\nLeave a remote session with exit (or Ctrl+D). Try:  ssh student@serverb');

  /* ================= ssh-copy-id ================= */
  register('ssh-copy-id', async (ctx, args) => {
    const sh = ctx.shell; let id = null; let force = false; const pos = [];
    for (let i = 0; i < args.length; i++) { if (args[i] === '-i') id = args[++i]; else if (args[i] === '-f') force = true; else if (args[i] === '-p') i++; else if (!args[i].startsWith('-')) pos.push(args[i]); }
    if (!pos.length) { ctx.err('Usage: /usr/bin/ssh-copy-id [-h|-?|-f|-n|-s] [-i [identity_file]] [-p port] [[-o <ssh -o options>] ...] [user@]hostname\n'); return 1; }
    const dir = Ssh.sshDir(sh, ctx.user);
    let pubPath = id ? sh.fs.norm(id, ctx.cwd, sh.env.HOME) : null;
    if (!pubPath) for (const n of ['id_rsa', 'id_ecdsa', 'id_ed25519']) if (sh.fs.lookup(`${dir}/${n}.pub`)) { pubPath = `${dir}/${n}.pub`; break; }
    if (pubPath && !pubPath.endsWith('.pub') && sh.fs.lookup(pubPath + '.pub')) pubPath += '.pub';
    const pf = pubPath && sh.fs.lookup(pubPath);
    if (!pf) { ctx.err(`/usr/bin/ssh-copy-id: ERROR: No identities found\n`); return 1; }
    ctx.out(`/usr/bin/ssh-copy-id: INFO: Source of key(s) to be installed: "${pubPath}"\n`);
    const t = parseTarget(pos[0], ctx);
    const keyLine = pf.content.split('\n')[0].trim(); const blob = keyLine.split(' ')[1];
    const c = await connectForCopy(ctx, t, keyLine);
    if (!c) return 1;
    return 0;
    async function connectForCopy(ctx2, tt, line) {
      // first try with existing keys, to see which are already installed
      const probe = await tryKeyLogin(ctx2, tt);
      ctx2.out('/usr/bin/ssh-copy-id: INFO: attempting to log in with the new key(s), to filter out any that are already installed\n');
      if (probe && probe.how === 'publickey' && probe.has && !force) { ctx2.out('\n/usr/bin/ssh-copy-id: WARNING: All keys were skipped because they already exist on the remote system.\n\t\t(if you think this is a mistake, you may want to use -f option)\n\n'); return true; }
      ctx2.out('/usr/bin/ssh-copy-id: INFO: 1 key(s) remain to be installed -- if you are prompted now it is to install the new keys\n');
      const cc = await connect(ctx2, tt.user, tt.host, { port: 22, identity: null, strict: null, noCheck: false, forcePassword: true });
      if (cc.err) return null;
      const adir = cc.thome + '/.ssh';
      if (!cc.fs.lookup(adir)) cc.fs.mkdir(adir, { owner: cc.user, group: cc.user, mode: 0o700 });
      const af = cc.fs.lookup(adir + '/authorized_keys');
      if (af) af.content += (af.content && !af.content.endsWith('\n') ? '\n' : '') + line + '\n'; else { const n = cc.fs.writeFile(adir + '/authorized_keys', line + '\n', { owner: cc.user, group: cc.user, mode: 0o600 }); n.mode = 0o600; }
      ctx2.out(`\nNumber of key(s) added: 1\n\nNow try logging into the machine, with:   "ssh '${tt.user}@${tt.host}'"\nand check to make sure that only the key(s) you wanted were added.\n\n`);
      return true;
    }
    async function tryKeyLogin(ctx2, tt) {
      const sh2 = ctx2.shell; const r = Net.resolve(sh2, tt.host); if (!r) { ctx2.err(`ssh: Could not resolve hostname ${tt.host}: Name or service not known\n`); return null; }
      const rem = r.remote ? Ssh.remote(sh2, Object.keys(window.REMOTE_HOSTS).find(k => window.REMOTE_HOSTS[k] === r.host)) : null;
      const fsx = rem ? rem.fs : sh2.fs; const home2 = rem ? '/home/' + tt.user : sh2.homeOf(tt.user);
      const has = Ssh.authorizedBlobs(fsx, home2).includes(blob);
      return { how: has ? 'publickey' : null, has };
    }
  }, 'ssh-copy-id - install your public key on a remote machine\n\nUsage: ssh-copy-id [-i KEYFILE.pub] user@host      (asks for the remote password once; afterwards ssh logs in with the key)');

  /* ================= scp / sftp / rsync helpers ================= */
  const splitRemote = (s) => { const m = /^(?:([^@/:]+)@)?([^/:@]+):(.*)$/.exec(s); return m && !s.startsWith('/') && !s.startsWith('.') ? { user: m[1] || null, host: m[2], path: m[3] || '.' } : null; };
  const nodeBytes = (n) => (n.type === 'file' ? (n.vsize !== undefined ? n.vsize : (n.content || '').length) : 0);
  const copyTree = (srcFs, srcNode, dstFs, dstParent, name, owner, preserveTime) => {
    const c = srcFs.copyNode(srcNode); c.owner = owner; c.group = owner;
    const fix = (n, s) => { n.owner = owner; n.group = owner; if (preserveTime) n.mtime = s.mtime; if (n.type === 'dir') for (const k of Object.keys(n.children)) fix(n.children[k], s.children[k]); };
    fix(c, srcNode); if (!preserveTime) c.mtime = Date.now();
    dstParent.children[name] = c; return c;
  };
  const fmtSize = (b) => (b < 1024 ? `${b}` : b < 1048576 ? `${(b / 1024).toFixed(b < 10240 ? 1 : 0)}KB` : `${(b / 1048576).toFixed(1)}MB`);
  const progress = (ctx, name, bytes) => ctx.out(`${name.padEnd(46)} 100% ${String(bytes).padStart(5)}${bytes < 1024 ? '   ' : ''}   ${(bytes / 1024 + 0.4).toFixed(1).padStart(6)}KB/s   00:00    \n`);

  register('scp', async (ctx, args) => {
    const sh = ctx.shell; let recursive = false; const paths = []; let opts = { port: 22, identity: null, strict: null };
    for (let i = 0; i < args.length; i++) { const a = args[i]; if (a === '-r' || a === '-R') recursive = true; else if (a === '-P') opts.port = args[++i]; else if (a === '-i') opts.identity = sh.fs.norm(args[++i], ctx.cwd, sh.env.HOME); else if (a === '-o') { const kv = args[++i].split(/[= ]/); if (/stricthostkeychecking/i.test(kv[0])) opts.strict = kv[1]; } else if (a === '-q' || a === '-p' || a === '-C' || a === '-v' || a === '-B' || a === '-3') continue; else paths.push(a); }
    if (paths.length < 2) { ctx.err('usage: scp [-346BCOpqRrsTvZ] [-c cipher] [-D sftp_server_path] [-F ssh_config]\n           [-i identity_file] [-J destination] [-l limit] [-P port] [-S program]\n           [-X sftp_option] source ... target\n'); return 1; }
    const dst = paths.pop(); const dr = splitRemote(dst); const srcs = paths.map(p => ({ raw: p, r: splitRemote(p) }));
    const anyRemoteSrc = srcs.some(s => s.r);
    if (!dr && !anyRemoteSrc) { /* local → local copy like cp */ }
    let code = 0;
    const rt = async (u) => { const c = await connect(ctx, u.user, u.host, opts); if (c.err) return null; if (c.self) c.fsx = sh.fs; return c; };
    if (dr) {
      const c = await rt(dr); if (!c) return 1;
      const tfs = c.fs; const base = c.self ? sh.homeOf(c.user) : c.thome;
      let dpath = dr.path.startsWith('/') ? dr.path : (base + '/' + dr.path).replace(/\/\.$/, '');
      let dnode = tfs.lookup(dpath);
      for (const s of srcs) {
        const sp = sh.fs.norm(s.raw, ctx.cwd, sh.env.HOME); const sn = sh.fs.lookup(sp);
        if (!sn) { ctx.err(`scp: ${s.raw}: No such file or directory\n`); code = 1; continue; }
        if (sn.type === 'dir' && !recursive) { ctx.err(`scp: ${s.raw}: not a regular file\n`); code = 1; continue; }
        let target = dpath; let parent;
        if (dnode && dnode.type === 'dir') { parent = dnode; target = dpath.replace(/\/$/, '') + '/' + sp.split('/').pop(); }
        else { parent = tfs.lookup(dpath.replace(/\/[^/]*$/, '') || '/'); if (!parent) { ctx.err(`scp: ${dr.path}: No such file or directory\n`); code = 1; continue; } }
        if (!tfs.can(parent, 'w', c.user)) { ctx.err(`scp: ${target}: Permission denied\n`); code = 1; continue; }
        const name = target.split('/').pop();
        copyTree(sh.fs, sn, tfs, parent, name, c.user, false);
        const walk = (n, pre) => { if (n.type === 'dir') for (const [k, v] of Object.entries(n.children)) walk(v, pre + '/' + k); else progress(ctx, pre, nodeBytes(n)); };
        walk(sn, sn.type === 'dir' ? sp.split('/').pop() : sp.split('/').pop());
      }
      return code;
    }
    // remote source(s) → local destination
    const dp = sh.fs.norm(dst, ctx.cwd, sh.env.HOME); let dnode = sh.fs.lookup(dp);
    for (const s of srcs) {
      if (!s.r) { ctx.err('scp: local to local copies are not supported; use cp\n'); code = 1; continue; }
      const c = await rt(s.r); if (!c) return 1;
      const base = c.self ? sh.homeOf(c.user) : c.thome; const rp = s.r.path.startsWith('/') ? s.r.path : (base + '/' + s.r.path);
      const sn = c.fs.lookup(rp);
      if (!sn) { ctx.err(`scp: ${s.r.path}: No such file or directory\n`); code = 1; continue; }
      if (!c.fs.can(sn, 'r', c.user)) { ctx.err(`scp: ${s.r.path}: Permission denied\n`); code = 1; continue; }
      if (sn.type === 'dir' && !recursive) { ctx.err(`scp: ${s.r.path}: not a regular file\n`); code = 1; continue; }
      let target = dp, parent;
      if (dnode && dnode.type === 'dir') { parent = dnode; target = dp.replace(/\/$/, '') + '/' + rp.split('/').pop(); }
      else { parent = sh.fs.lookup(dp.replace(/\/[^/]*$/, '') || '/'); if (!parent) { ctx.err(`scp: ${dst}: No such file or directory\n`); code = 1; continue; } }
      if (!sh.fs.can(parent, 'w', ctx.user)) { ctx.err(`scp: ${dst}: Permission denied\n`); code = 1; continue; }
      const cp = copyTree(c.fs, sn, sh.fs, parent, target.split('/').pop(), ctx.user, false);
      // private files of the remote machine are not readable for a normal user: skip them
      const strip = (n, srcN, pre) => { if (n.type === 'dir') { for (const k of Object.keys(n.children)) { const sc = srcN.children[k]; if (!c.fs.can(sc, 'r', c.user)) { ctx.err(`scp: ${pre}/${k}: Permission denied\n`); delete n.children[k]; code = 1; } else strip(n.children[k], sc, pre + '/' + k); } } else progress(ctx, pre, nodeBytes(n)); };
      strip(cp, sn, rp.split('/').pop());
    }
    return code;
  }, 'scp - secure copy (remote file copy program)\n\nUsage: scp FILE user@host:DIR            upload\n       scp user@host:FILE LOCALDIR      download\n       scp -r user@host:DIRECTORY ~/backup     whole directory (-r = recursive)\n       scp -P PORT ...                  non-standard ssh port\n\nA path without a leading / on the remote side is relative to the remote home directory.');

  register('sftp', async (ctx, args) => {
    const sh = ctx.shell; const pos = args.filter(a => !a.startsWith('-')); let opts = { port: 22 };
    if (!pos.length) { ctx.err('usage: sftp [-46aCfNpqrv] [-B buffer_size] [-b batchfile] [-c cipher]\n          [-D sftp_server_path] [-F ssh_config] [-i identity_file] [-J destination]\n          [-l limit] [-o ssh_option] [-P port] [-R num_requests] [-S program]\n          [-s subsystem | sftp_server] destination\n'); return 1; }
    const t = parseTarget(pos[0], ctx); const c = await connect(ctx, t.user, t.host, opts);
    if (c.err) return 1;
    const rfs = c.fs; const rhome = c.self ? sh.homeOf(c.user) : c.thome;
    let rcwd = rhome, lcwd = ctx.cwd;
    ctx.out(`Connected to ${t.host}.\n`);
    const rnorm = (p) => rfs.norm(p || '.', rcwd, rhome); const lnorm = (p) => sh.fs.norm(p || '.', lcwd, sh.env.HOME);
    for (;;) {
      const line = await ctx.term.readLine('sftp> ');
      if (line === null || line === undefined) break;
      const w = line.trim().split(/\s+/).filter(Boolean); if (!w.length) continue;
      const [cmd, ...a] = w;
      if (['exit', 'quit', 'bye'].includes(cmd)) break;
      else if (cmd === 'pwd') ctx.out(`Remote working directory: ${rcwd}\n`);
      else if (cmd === 'lpwd') ctx.out(`Local working directory: ${lcwd}\n`);
      else if (cmd === 'cd') { const p = rnorm(a[0]); const n = rfs.lookup(p); if (!n || n.type !== 'dir') ctx.out(`remote readdir("${p}"): No such file or directory\n`); else rcwd = p; }
      else if (cmd === 'lcd') { const p = lnorm(a[0]); const n = sh.fs.lookup(p); if (!n || n.type !== 'dir') ctx.out(`local chdir to ${p} failed: No such file or directory\n`); else lcwd = p; }
      else if (cmd === 'ls' || cmd === 'dir') { const p = rnorm(a.filter(x => !x.startsWith('-'))[0]); const n = rfs.lookup(p); if (!n) ctx.out(`Can't ls: "${p}" not found\n`); else if (n.type === 'dir') ctx.out(Object.keys(n.children).filter(k => !k.startsWith('.') || a.includes('-a')).sort().join('\n') + (Object.keys(n.children).length ? '\n' : '')); else ctx.out(p + '\n'); }
      else if (cmd === 'lls') { const n = sh.fs.lookup(lnorm(a[0])); if (n && n.type === 'dir') ctx.out(Object.keys(n.children).filter(k => !k.startsWith('.')).sort().join('\n') + '\n'); }
      else if (cmd === 'get') {
        const rec = a.includes('-r'); const rest = a.filter(x => !x.startsWith('-'));
        const sp = rnorm(rest[0]); const sn = rfs.lookup(sp);
        if (!sn) { ctx.out(`File "${sp}" not found.\n`); continue; }
        if (sn.type === 'dir' && !rec) { ctx.out(`Cannot download non-regular file: ${sp}\n`); continue; }
        if (!rfs.can(sn, 'r', c.user)) { ctx.out(`remote open("${sp}"): Permission denied\n`); continue; }
        const dp = rest[1] ? lnorm(rest[1]) : lcwd.replace(/\/$/, '') + '/' + sp.split('/').pop(); const dn = sh.fs.lookup(dp);
        const parent = dn && dn.type === 'dir' ? dn : sh.fs.lookup(dp.replace(/\/[^/]*$/, '') || '/'); const nm = dn && dn.type === 'dir' ? sp.split('/').pop() : dp.split('/').pop();
        if (!parent || !sh.fs.can(parent, 'w', ctx.user)) { ctx.out(`local open("${dp}"): Permission denied\n`); continue; }
        ctx.out(`Fetching ${sp} to ${(dn && dn.type === 'dir' ? dp + '/' + nm : dp)}\n`);
        copyTree(rfs, sn, sh.fs, parent, nm, ctx.user, false); progress(ctx, sp, nodeBytes(sn));
      } else if (cmd === 'put') {
        const rec = a.includes('-r'); const rest = a.filter(x => !x.startsWith('-'));
        const sp = lnorm(rest[0]); const sn = sh.fs.lookup(sp);
        if (!sn) { ctx.out(`stat ${sp}: No such file or directory\n`); continue; }
        if (sn.type === 'dir' && !rec) { ctx.out(`${sp}: not a regular file\n`); continue; }
        const dp = rest[1] ? rnorm(rest[1]) : rcwd.replace(/\/$/, '') + '/' + sp.split('/').pop(); const dn = rfs.lookup(dp);
        const parent = dn && dn.type === 'dir' ? dn : rfs.lookup(dp.replace(/\/[^/]*$/, '') || '/'); const nm = dn && dn.type === 'dir' ? sp.split('/').pop() : dp.split('/').pop();
        if (!parent || !rfs.can(parent, 'w', c.user)) { ctx.out(`remote open("${dp}"): Permission denied\n`); continue; }
        ctx.out(`Uploading ${sp} to ${(dn && dn.type === 'dir' ? dp + '/' + nm : dp)}\n`);
        copyTree(sh.fs, sn, rfs, parent, nm, c.user, false); progress(ctx, sp, nodeBytes(sn));
      } else if (cmd === 'mkdir') { const p = rnorm(a[0]); const par = rfs.lookup(p.replace(/\/[^/]*$/, '') || '/'); if (!par || !rfs.can(par, 'w', c.user)) ctx.out(`Couldn't create directory: Permission denied\n`); else rfs.mkdir(p, { owner: c.user, group: c.user, mode: 0o755 }); }
      else if (cmd === 'rm') { const p = rnorm(a[0]); const n = rfs.lookup(p); if (!n) ctx.out(`Couldn't stat remote file: No such file or directory\nRemoving ${p}\n`); else { rfs.remove(p); ctx.out(`Removing ${p}\n`); } }
      else if (cmd === 'help' || cmd === '?') ctx.out('Available commands:\nbye                                Quit sftp\ncd path                            Change remote directory to \'path\'\nget [-r] remote [local]            Download file\nls [path]                          Display remote directory listing\nlcd path / lls / lpwd              Local directory commands\nmkdir path / rm path               Create / remove remote items\nput [-r] local [remote]            Upload file\npwd                                Display remote working directory\nquit                               Quit sftp\n');
      else ctx.out(`Invalid command.\n`);
    }
    return 0;
  }, 'sftp - secure file transfer (interactive)\n\nUsage: sftp user@host\n  Then at the sftp> prompt:  ls   cd DIR   pwd   get FILE   put FILE   lcd / lls (local side)   help   quit');

  /* ================= rsync ================= */
  register('rsync', async (ctx, args) => {
    const sh = ctx.shell; const f = new Set(); const excl = []; const pos = []; let del = false, dry = false;
    for (let i = 0; i < args.length; i++) { const a = args[i]; if (a === '--delete') del = true; else if (a === '--exclude') excl.push(args[++i]); else if (a.startsWith('--exclude=')) excl.push(a.slice(10)); else if (a === '-e' || a === '--rsh') i++; else if (a === '--dry-run') dry = true; else if (a.startsWith('--')) f.add(a.slice(2)); else if (/^-[a-zA-Z]+$/.test(a)) { for (const c of a.slice(1)) { if (c === 'n') dry = true; else f.add(c); } } else pos.push(a); }
    if (pos.length < 2) { ctx.err('rsync  version 3.2.7  protocol version 31\nUsage: rsync [OPTION]... SRC [SRC]... DEST\n  or   rsync [OPTION]... SRC [SRC]... [USER@]HOST:DEST\n  or   rsync [OPTION]... [USER@]HOST:SRC [DEST]\n'); return 1; }
    const arch = f.has('a') || f.has('archive'); const recursive = arch || f.has('r') || f.has('recursive'); const verbose = f.has('v') || f.has('verbose'); const times = arch || f.has('t');
    const dstRaw = pos.pop(); const dr = splitRemote(dstRaw);
    let dfs = sh.fs, downer = ctx.user, dhome = sh.env.HOME;
    if (dr) { const c = await connect(ctx, dr.user, dr.host, { port: 22 }); if (c.err) return 255; dfs = c.fs; downer = c.user; dhome = c.thome || sh.homeOf(c.user); }
    const dpath = dr ? (dr.path.startsWith('/') ? dr.path : dhome + '/' + dr.path) : dfs.norm(dstRaw, ctx.cwd, sh.env.HOME);
    const lines = []; let total = 0, sentBytes = 0, errs = 0;
    if (!dfs.lookup(dpath) && pos.some(x => { const q = splitRemote(x); const n = q ? null : sh.fs.lookup(sh.fs.norm(x, ctx.cwd, sh.env.HOME)); return n && n.type === 'dir'; }) && recursive) { const par = dfs.lookup(dpath.replace(/\/[^/]*$/, '') || '/'); if (par && dfs.can(par, 'w', downer) && !dry) dfs.mkdir(dpath, { owner: downer, group: downer, mode: 0o755 }); }
    const isExcluded = (name) => excl.some(p => new RegExp('^' + p.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$').test(name));
    const parentOf = (path) => dfs.lookup(path.replace(/\/[^/]*$/, '') || '/');
    const mkdirAt = (path, srcNode, label) => {
      if (dfs.lookup(path)) return true;
      const par = parentOf(path);
      if (!par) { ctx.err(`rsync: [Receiver] mkdir "${path}" failed: No such file or directory (2)\n`); errs++; return false; }
      if (!dfs.can(par, 'w', downer)) { ctx.err(`rsync: [Receiver] mkdir "${path}" failed: Permission denied (13)\n`); errs++; return false; }
      lines.push(label);
      if (!dry) { const nn = dfs.mkdir(path, { owner: downer, group: downer, mode: arch ? srcNode.mode & 0o7777 : 0o755 }); if (times) nn.mtime = srcNode.mtime; }
      return true;
    };
    const copyFile = (sfs, sowner, node, path, label) => {
      total += nodeBytes(node);
      const ex = dfs.lookup(path);
      if (ex && ex.type === 'file' && ex.content === node.content && nodeBytes(ex) === nodeBytes(node) && (!times || ex.mtime === node.mtime)) return;
      const par = parentOf(path);
      if (!par) { ctx.err(`rsync: [Receiver] mkstemp "${path}" failed: No such file or directory (2)\n`); errs++; return; }
      if (!dfs.can(par, 'w', downer)) { ctx.err(`rsync: [Receiver] mkstemp "${path}" failed: Permission denied (13)\n`); errs++; return; }
      lines.push(label); sentBytes += nodeBytes(node);
      if (!dry) { const nn = copyTree(sfs, node, dfs, par, path.split('/').pop(), downer, times); if (arch || f.has('p')) nn.mode = node.mode & 0o7777; }
    };
    const syncDir = (sfs, sowner, srcNode, srcPath, dstPath, rel) => {
      for (const [k, v] of Object.entries(srcNode.children).sort()) {
        if (isExcluded(k)) continue;
        if (!sfs.can(v, 'r', sowner)) { ctx.err(`rsync: [sender] send_files failed to open "${srcPath}/${k}": Permission denied (13)\n`); errs++; continue; }
        if (v.type === 'dir') { if (!mkdirAt(dstPath + '/' + k, v, rel + k + '/')) continue; syncDir(sfs, sowner, v, srcPath + '/' + k, dstPath + '/' + k, rel + k + '/'); }
        else copyFile(sfs, sowner, v, dstPath + '/' + k, rel + k);
      }
      if (del) { const dn = dfs.lookup(dstPath); if (dn) for (const k of Object.keys(dn.children)) if (!srcNode.children[k] && !isExcluded(k)) { lines.push(`deleting ${rel}${k}`); if (!dry) dfs.remove(dstPath + '/' + k); } }
    };
    for (const s of pos) {
      const sr = splitRemote(s); let sfs = sh.fs, sowner = ctx.user, sbase = sh.env.HOME;
      if (sr) { const c = await connect(ctx, sr.user, sr.host, { port: 22 }); if (c.err) return 255; sfs = c.fs; sowner = c.user; sbase = c.thome || sh.homeOf(c.user); }
      const raw = sr ? sr.path : s;
      const sp = sr ? (raw.startsWith('/') ? raw : sbase + '/' + raw) : sfs.norm(s, ctx.cwd, sh.env.HOME);
      const trailing = raw.endsWith('/') && raw !== '/';
      const sn = sfs.lookup(sp);
      if (!sn) { ctx.err(`rsync: [sender] link_stat "${sp}" failed: No such file or directory (2)\n`); errs++; continue; }
      const base = sp.split('/').pop();
      if (sn.type === 'dir') {
        if (!recursive) { ctx.out(`skipping directory ${raw.replace(/\/$/, '') || '.'}\n`); continue; }
        const droot = trailing ? dpath : dpath.replace(/\/$/, '') + '/' + base;
        if (trailing) { if (!dfs.lookup(droot)) { if (!mkdirAt(droot, sn, './')) continue; } else lines.push('./'); }
        else if (!mkdirAt(droot, sn, base + '/')) continue;
        syncDir(sfs, sowner, sn, sp, droot, trailing ? '' : base + '/');
      } else {
        const dn = dfs.lookup(dpath); const target = dn && dn.type === 'dir' ? dpath.replace(/\/$/, '') + '/' + base : dpath;
        copyFile(sfs, sowner, sn, target, base);
      }
    }
    if (verbose || dry) { ctx.out('sending incremental file list\n'); for (const l of lines) ctx.out(l + '\n'); ctx.out('\n'); }
    if (verbose || dry || f.has('stats')) { const sent = sentBytes + 90 + lines.length * 24; ctx.out(`sent ${sent.toLocaleString('en-US')} bytes  received ${(35 + lines.length * 3).toLocaleString('en-US')} bytes  ${(2 * sent / 3).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',')} bytes/sec\ntotal size is ${total.toLocaleString('en-US')}  speedup is ${(total / Math.max(1, sent)).toFixed(2)}${dry ? ' (DRY RUN)' : ''}\n`); }
    return errs ? 23 : 0;
  }, 'rsync - fast, versatile file copying tool (local or over ssh)\n\nUsage: rsync -av SOURCE DEST            copy; -a = archive (keep permissions/times, recurse), -v = list what is copied\n       rsync -av user@host:SRC DEST     pull from a server     rsync -av SRC user@host:DEST   push to a server\n  A trailing slash on SOURCE matters:  rsync -av dir /backup  copies the directory itself (/backup/dir);\n                                       rsync -av dir/ /backup  copies only what is INSIDE dir.\n  -n dry run (show what would happen)   --delete remove files at DEST that are gone from SOURCE   --exclude PATTERN');

  /* ================= sshd ================= */
  register('sshd', async (ctx, args) => {
    const sh = ctx.shell;
    if (args.includes('-t') || args.includes('-T')) {
      if (!root(ctx)) { ctx.err('sshd: no hostkeys available -- exiting.\n'); return 1; }
      const err = Ssh.checkConfig(sh.fs);
      if (err) { ctx.err(`/etc/ssh/sshd_config line ${err.line}: ${err.msg}\n/etc/ssh/sshd_config: terminating, 1 bad configuration options\n`); return 255; }
      if (args.includes('-T')) { const e = Ssh.effective(sh, sh.fs); ctx.out(Object.entries({ port: e.port, permitrootlogin: e.permitrootlogin, pubkeyauthentication: e.pubkeyauthentication, passwordauthentication: e.passwordauthentication, kbdinteractiveauthentication: e.kbdinteractiveauthentication, usepam: e.usepam, x11forwarding: e.x11forwarding, maxauthtries: e.maxauthtries }).map(([k, v]) => `${k} ${v}`).join('\n') + '\n'); }
      return 0;
    }
    ctx.err('sshd re-exec requires execution with an absolute path\n'); return 1;
  }, 'sshd - OpenSSH daemon (the server)\n\nUsage: sudo sshd -t     test the configuration file for mistakes (always do this before restarting ssh!)\n       sudo sshd -T     show the settings sshd would actually use');
  
})();

/* the real sshd uses the configuration it read at start / reload — not whatever is in the file now */
window.SYS_INIT.push(function seedSshd(shell) { shell.sys.sshdApplied = Ssh.effective(shell, shell.fs); });
(function () {
  const v = window.SYSTEMD_VENDOR.find(x => x.name === 'ssh.service');
  if (v) {
    v.daemon.onStart = (shell) => { shell.sys.sshdApplied = Ssh.effective(shell, shell.fs); };
    v.daemon.onHup = (shell) => { shell.sys.sshdApplied = Ssh.effective(shell, shell.fs); };
    v.daemon.check = (shell) => { const e = Ssh.checkConfig(shell.fs); return e ? [`/etc/ssh/sshd_config line ${e.line}: ${e.msg}`, '/etc/ssh/sshd_config: terminating, 1 bad configuration options'] : null; };
  }
})();
window.FS_SEEDS.push(function seedSshFiles(fs, mk, mkfile) {
  mk('/etc/ssh'); mk('/etc/ssh/sshd_config.d');
  mkfile('/etc/ssh/sshd_config', '# This is the sshd server system-wide configuration file.  See\n# sshd_config(5) for more information.\n\nInclude /etc/ssh/sshd_config.d/*.conf\n\n#Port 22\n#AddressFamily any\n#ListenAddress 0.0.0.0\n\n#LoginGraceTime 2m\nPermitRootLogin yes\n#StrictModes yes\n#MaxAuthTries 6\n\nPubkeyAuthentication yes\n\n# To disable tunneled clear text passwords, change to no here!\nPasswordAuthentication yes\n#PermitEmptyPasswords no\n\nKbdInteractiveAuthentication no\n\nUsePAM yes\n\nX11Forwarding yes\nPrintMotd no\n\n# Allow client to pass locale environment variables\nAcceptEnv LANG LC_*\n\n# override default of no subsystems\nSubsystem\tsftp\t/usr/lib/openssh/sftp-server\n', { mode: 0o644 });
  const seeded = (seed, n) => Ssh.seeded(seed, n);
  for (const [t, n, bytes] of [['ssh-rsa', 'rsa', 372], ['ecdsa-sha2-nistp256', 'ecdsa', 104], ['ssh-ed25519', 'ed25519', 32]]) {
    const b = seeded('linuxlab' + n, bytes);
    mkfile(`/etc/ssh/ssh_host_${n}_key.pub`, Ssh.pubLine(t, b, 'root@linuxlab') + '\n', { mode: 0o644 });
    mkfile(`/etc/ssh/ssh_host_${n}_key`, Ssh.encodePrivate(t, Ssh.b64(Ssh.blob(t, b)), ''), { mode: 0o600 });
  }
  mkfile('/etc/ssh/ssh_config', 'Include /etc/ssh/ssh_config.d/*.conf\n\nHost *\n    SendEnv LANG LC_*\n    HashKnownHosts yes\n    GSSAPIAuthentication yes\n', { mode: 0o644 });
});
