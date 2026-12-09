/* Users, groups, passwords, privilege: id groups getent useradd adduser usermod
   userdel deluser groupadd addgroup groupmod groupdel delgroup gpasswd passwd
   chpasswd chage chsh su sudo visudo. They read and write the real /etc files
   (see acct.js), and follow Ubuntu/Debian behaviour (useradd vs adduser differ!). */
'use strict';

(function () {
  const A = Acct;
  const P = (ctx, p) => ctx.fs.norm(p, ctx.cwd, ctx.env.HOME);

  function getopt(args, spec) {
    const o = { flags: new Set(), vals: {}, rest: [] };
    let done = false;
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (done || a === '-' || !a.startsWith('-')) { o.rest.push(a); continue; }
      if (a === '--') { done = true; continue; }
      if (a.startsWith('--')) {
        const eq = a.indexOf('=');
        const name = eq === -1 ? a.slice(2) : a.slice(2, eq);
        if (spec.longArg && spec.longArg[name]) o.vals[spec.longArg[name]] = eq === -1 ? args[++i] : a.slice(eq + 1);
        else if (spec.long && spec.long[name]) o.flags.add(spec.long[name]);
        else o.flags.add(name);
        continue;
      }
      for (let k = 1; k < a.length; k++) {
        const c = a[k];
        if (spec.arg && spec.arg.includes(c)) { o.vals[c] = a.length > k + 1 ? a.slice(k + 1) : args[++i]; break; }
        o.flags.add(c);
      }
    }
    return o;
  }

  const nowStamp = () => {
    const d = new Date();
    const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()];
    const p = (n) => String(n).padStart(2, '0');
    return `${mon} ${String(d.getDate()).padStart(2, ' ')} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
  };
  window.logLine = function (shell, file, prog, msg) {
    const f = shell.fs.lookup(file);
    if (f && f.type === 'file') f.content += `${nowStamp()} ${shell.env.HOSTNAME || 'linuxlab'} ${prog}: ${msg}\n`;
  };
  const authLog = (ctx, prog, msg) => window.logLine(ctx.shell, '/var/log/auth.log', prog, msg);

  const dayStr = (days) => {
    const d = new Date(days * 86400000);
    return ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()] + ' ' + String(d.getUTCDate()).padStart(2, '0') + ', ' + d.getUTCFullYear();
  };
  const slashDate = (days) => { const d = new Date(days * 86400000); return `${String(d.getUTCMonth() + 1).padStart(2, '0')}/${String(d.getUTCDate()).padStart(2, '0')}/${d.getUTCFullYear()}`; };
  const parseDate = (s) => { if (/^-?\d+$/.test(s)) return parseInt(s, 10); const t = Date.parse(s + (/T|Z/.test(s) ? '' : 'T00:00:00Z')); return isNaN(t) ? null : Math.floor(t / 86400000); };

  const needRoot = (ctx, cmd, extra) => {
    if (ctx.user === 'root') return false;
    ctx.err(extra || `${cmd}: Permission denied.\n`);
    return true;
  };

  /* ---------- helpers that edit the account files ---------- */

  function addGroupEntry(ctx, name, gid, members) {
    const groups = A.group(ctx.fs);
    groups.push({ name, gid, members: members || [] });
    A.writeGroup(ctx.fs, groups);
    const gs = A.gshadow(ctx.fs);
    gs.push({ name, hash: '!', admins: '', members: (members || []).join(',') });
    A.writeGshadow(ctx.fs, gs);
  }
  function setMembers(ctx, gname, members) {
    const groups = A.group(ctx.fs);
    const g = groups.find(x => x.name === gname);
    if (!g) return;
    g.members = members;
    A.writeGroup(ctx.fs, groups);
    const gs = A.gshadow(ctx.fs);
    const e = gs.find(x => x.name === gname);
    if (e) { e.members = members.join(','); A.writeGshadow(ctx.fs, gs); }
  }
  function ensureSkel(ctx, home, owner, group, mode) {
    const skel = ctx.fs.lookup('/etc/skel');
    ctx.fs.mkdir(home, { owner, group, mode });
    if (skel) for (const [n, c] of Object.entries(skel.children)) {
      const copy = ctx.fs.copyNode(c); copy.owner = owner; copy.group = group; copy.mtime = Date.now();
      ctx.fs.lookup(home).children[n] = copy;
    }
  }

  const NAME_RE = /^[a-z_][a-z0-9_-]*[$]?$/;

  /* ======================= id / groups / getent ======================= */

  register('id', async (ctx, args) => {
    const o = getopt(args, {});
    const f = o.flags;
    const who = o.rest[0] || ctx.user;
    const u = A.user(ctx.fs, who);
    if (!u) { ctx.err(`id: '${who}': no such user\n`); return 1; }
    const gnames = A.groupsOf(ctx.fs, u.name);
    const g = (n) => A.gidOf(ctx.fs, n);
    const names = f.has('n');
    if (f.has('u')) { ctx.out((names ? u.name : u.uid) + '\n'); return 0; }
    if (f.has('g')) { ctx.out((names ? gnames[0] : u.gid) + '\n'); return 0; }
    if (f.has('G')) { ctx.out(gnames.map(n => names ? n : g(n)).join(' ') + '\n'); return 0; }
    ctx.out(`uid=${u.uid}(${u.name}) gid=${u.gid}(${gnames[0]}) groups=${gnames.map(n => `${g(n)}(${n})`).join(',')}\n`);
    return 0;
  }, 'id - print real and effective user and group IDs\n\nUsage: id [OPTION]... [USER]\n\n  -u   print only the effective user ID\n  -g   print only the effective group ID\n  -G   print all group IDs\n  -n   print a name instead of a number, for -u, -g, -G');

  register('groups', async (ctx, args) => {
    const who = args.filter(a => !a.startsWith('-'));
    if (!who.length) { ctx.out(A.groupsOf(ctx.fs, ctx.user).join(' ') + '\n'); return 0; }
    let code = 0;
    for (const w of who) {
      if (!A.user(ctx.fs, w)) { ctx.err(`groups: '${w}': no such user\n`); code = 1; continue; }
      ctx.out(`${w} : ${A.groupsOf(ctx.fs, w).join(' ')}\n`);
    }
    return code;
  }, 'groups - print the groups a user is in\n\nUsage: groups [USERNAME]...');

  register('logname', async (ctx) => { ctx.out(ctx.shell.userStack.length ? ctx.shell.userStack[0].user || ctx.user : ctx.user); ctx.out('\n'); return 0; }, 'logname - print user\'s login name');

  const getentFn = async (ctx, args) => {
    const db = args[0];
    const keys = args.slice(1);
    if (!db) { ctx.err('Usage: getent [OPTION...] database [key ...]\n'); return 1; }
    if (db === 'passwd') {
      const list = A.passwd(ctx.fs);
      const rows = keys.length ? keys.map(k => list.find(u => u.name === k || String(u.uid) === k)) : list;
      let code = 0;
      for (const u of rows) { if (!u) { code = 2; continue; } ctx.out(`${u.name}:${u.pw}:${u.uid}:${u.gid}:${u.gecos}:${u.home}:${u.shell}\n`); }
      return code;
    }
    if (db === 'group') {
      const list = A.group(ctx.fs);
      const rows = keys.length ? keys.map(k => list.find(g => g.name === k || String(g.gid) === k)) : list;
      let code = 0;
      for (const g of rows) { if (!g) { code = 2; continue; } ctx.out(`${g.name}:${g.pw}:${g.gid}:${g.members.join(',')}\n`); }
      return code;
    }
    if (db === 'shadow') {
      if (ctx.user !== 'root') { ctx.err('Permission denied\n'); return 1; }
      const list = A.shadow(ctx.fs);
      for (const s of (keys.length ? list.filter(x => keys.includes(x.name)) : list)) ctx.out(`${s.name}:${s.hash}:${s.lastchg}:${s.min}:${s.max}:${s.warn}:${s.inactive || ''}:${s.expire || ''}:\n`);
      return 0;
    }
    if (window.GETENT && window.GETENT[db]) return window.GETENT[db](ctx, keys);
    return 2;
  };
  register('getent', getentFn, 'getent - get entries from administrative databases\n\nUsage: getent DATABASE [KEY ...]\n\nDATABASE is one of passwd, group, shadow, hosts, services. Example: getent passwd student');

  /* ======================= useradd ======================= */

  register('useradd', async (ctx, args) => {
    if (needRoot(ctx, 'useradd', 'useradd: Permission denied.\nuseradd: cannot lock /etc/passwd; try again later.\n')) return 1;
    const o = getopt(args, { arg: 'cdgGsupefkbK', long: { 'create-home': 'm', 'no-create-home': 'M', system: 'r', 'user-group': 'U', 'no-user-group': 'N', 'non-unique': 'o', defaults: 'D' }, longArg: { comment: 'c', 'home-dir': 'd', gid: 'g', groups: 'G', shell: 's', uid: 'u', password: 'p', expiredate: 'e', 'base-dir': 'b', skel: 'k' } });
    const f = o.flags;
    if (f.has('D')) {
      ctx.out('GROUP=100\nHOME=/home\nINACTIVE=-1\nEXPIRE=\nSHELL=/bin/sh\nSKEL=/etc/skel\nCREATE_MAIL_SPOOL=no\n');
      return 0;
    }
    const name = o.rest[0];
    if (!name) { ctx.err('Usage: useradd [options] LOGIN\n       useradd -D\n       useradd -D [options]\n\nOptions:\n  -c, --comment COMMENT         GECOS field of the new account\n  -d, --home-dir HOME_DIR       home directory of the new account\n  -g, --gid GROUP               name or ID of the primary group\n  -G, --groups GROUPS           list of supplementary groups\n  -m, --create-home             create the user\'s home directory\n  -s, --shell SHELL             login shell of the new account\n  -u, --uid UID                 user ID of the new account\n  -r, --system                  create a system account\n'); return 2; }
    if (!NAME_RE.test(name) || name.length > 32) { ctx.err(`useradd: invalid user name '${name}': use --badname to ignore\n`); return 3; }
    if (A.user(ctx.fs, name) && !/^\d+$/.test(name)) { ctx.err(`useradd: user '${name}' already exists\n`); return 9; }
    const sys = f.has('r');
    let uid = o.vals.u !== undefined ? parseInt(o.vals.u, 10) : A.nextUid(ctx.fs, sys);
    if (isNaN(uid) || uid < 0) { ctx.err(`useradd: invalid user ID '${o.vals.u}'\n`); return 3; }
    if (o.vals.u !== undefined && A.passwd(ctx.fs).some(x => x.uid === uid) && !f.has('o')) { ctx.err(`useradd: UID ${uid} is not unique\n`); return 4; }
    // primary group
    let gid, newGroup = null;
    if (o.vals.g !== undefined) {
      const g = A.grp(ctx.fs, o.vals.g);
      if (!g) { ctx.err(`useradd: group '${o.vals.g}' does not exist\n`); return 6; }
      gid = g.gid;
    } else if (f.has('N')) gid = 100;
    else {
      const taken = A.group(ctx.fs).some(g => g.name === name);
      if (taken) { ctx.err(`useradd: group ${name} exists - if you want to add this user to that group, use -g.\n`); return 9; }
      gid = A.group(ctx.fs).some(g => g.gid === uid) ? A.nextGid(ctx.fs, sys) : uid;
      newGroup = { name, gid };
    }
    // supplementary groups
    const extra = [];
    if (o.vals.G) {
      for (const gn of o.vals.G.split(',').filter(Boolean)) {
        const g = A.grp(ctx.fs, gn);
        if (!g) { ctx.err(`useradd: group '${gn}' does not exist\n`); return 6; }
        extra.push(g.name);
      }
    }
    const shell = o.vals.s !== undefined ? o.vals.s : '/bin/sh';
    const home = o.vals.d || ((o.vals.b || '/home') + '/' + name);
    let expire = '';
    if (o.vals.e) { const d = parseDate(o.vals.e); if (d === null) { ctx.err(`useradd: invalid date '${o.vals.e}'\n`); return 3; } expire = String(d); }
    if (newGroup) addGroupEntry(ctx, newGroup.name, newGroup.gid, []);
    const pw = A.passwd(ctx.fs);
    pw.push({ name, pw: 'x', uid, gid, gecos: o.vals.c || '', home: sys ? (o.vals.d || '/nonexistent') : home, shell: sys && o.vals.s === undefined ? '/usr/sbin/nologin' : shell });
    A.writePasswd(ctx.fs, pw);
    const sh = A.shadow(ctx.fs);
    sh.push({ name, hash: o.vals.p || '!', lastchg: String(A.daysSinceEpoch()), min: '0', max: '99999', warn: '7', inactive: '', expire });
    A.writeShadow(ctx.fs, sh);
    for (const gn of extra) { const g = A.grp(ctx.fs, gn); setMembers(ctx, gn, [...new Set([...g.members, name])]); }
    ctx.shell.userdb[name] = { pw: null };
    if (f.has('m') && !sys || (f.has('m') && sys)) {
      if (ctx.fs.exists(home)) ctx.err(`useradd: warning: the home directory ${home} already exists.\nuseradd: Not copying any file from skel directory into it.\n`);
      else ensureSkel(ctx, home, name, A.nameOfGid(ctx.fs, gid), 0o755);
    }
    authLog(ctx, 'useradd', `new user: name=${name}, UID=${uid}, GID=${gid}, home=${home}, shell=${shell}, from=/dev/pts/0`);
    return 0;
  }, 'useradd - create a new user or update default new user information\n\nUsage: useradd [options] LOGIN\n\nLow-level tool. On Debian/Ubuntu it does NOT create a home directory unless you ask for one,\nand the default login shell is /bin/sh. Run as root (sudo).\n\n  -m, --create-home       create the user\'s home directory\n  -d, --home-dir DIR      home directory of the new account\n  -s, --shell SHELL       login shell (for example /bin/bash)\n  -c, --comment TEXT      GECOS field (usually the full name)\n  -g, --gid GROUP         primary group name or ID\n  -G, --groups GROUPS     comma-separated supplementary groups\n  -u, --uid UID           numeric user ID\n  -r, --system            create a system account\n  -e, --expiredate DATE   account expiration date (YYYY-MM-DD)\n\nThe friendlier front end is adduser.');

  /* ======================= adduser / addgroup / deluser / delgroup ======================= */

  const askPassword = async (ctx, name, tries = 3) => {
    for (let t = 0; t < tries; t++) {
      const p1 = await ctx.term.readSecret('New password: ');
      const p2 = await ctx.term.readSecret('Retype new password: ');
      if (p1 === p2) return p1;
      ctx.out('Sorry, passwords do not match.\n');
      ctx.out('passwd: Authentication token manipulation error\npasswd: password unchanged\n');
      ctx.out('Try again? [y/N] ');
    }
    return null;
  };

  function setPassword(ctx, name, pw) {
    const sh = A.shadow(ctx.fs);
    const e = sh.find(x => x.name === name);
    if (e) { e.hash = A.hashPassword(pw); e.lastchg = String(A.daysSinceEpoch()); A.writeShadow(ctx.fs, sh); }
    ctx.shell.userdb[name] = { pw };
  }
  window.setAccountPassword = setPassword;

  register('adduser', async (ctx, args) => {
    const o = getopt(args, { arg: '', longArg: { gecos: 'gecos', home: 'home', shell: 'shell', ingroup: 'ingroup', uid: 'uid', gid: 'gid', 'add_extra_groups': 'x' }, long: { system: 'system', 'disabled-password': 'dp', 'disabled-login': 'dl', quiet: 'quiet', group: 'group' } });
    // getopt treats --gecos "x" as flag + positional when no '='; handle by hand
    const rest = []; const vals = {}; const fl = new Set();
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (['--gecos', '--home', '--shell', '--ingroup', '--uid', '--gid'].includes(a)) { vals[a.slice(2)] = args[++i]; continue; }
      const m = /^--(gecos|home|shell|ingroup|uid|gid)=(.*)$/.exec(a);
      if (m) { vals[m[1]] = m[2]; continue; }
      if (a.startsWith('--')) { fl.add(a.slice(2)); continue; }
      rest.push(a);
    }
    void o;
    if (ctx.user !== 'root') { ctx.err('adduser: Only root may add a user or group to the system.\n'); return 1; }
    if (fl.has('group')) return Commands['addgroup'].fn(ctx, args.filter(a => a !== '--group'));
    if (rest.length === 2) {
      // adduser USER GROUP — add an existing user to an existing group
      const [un, gn] = rest;
      const u = A.user(ctx.fs, un);
      if (!u) { ctx.err(`adduser: The user \`${un}' does not exist.\n`); return 1; }
      const g = A.grp(ctx.fs, gn);
      if (!g) { ctx.err(`adduser: The group \`${gn}' does not exist.\n`); return 1; }
      if (g.members.includes(un)) { ctx.out(`The user \`${un}' is already a member of \`${gn}'.\n`); return 0; }
      ctx.out(`Adding user \`${un}' to group \`${gn}' ...\nDone.\n`);
      setMembers(ctx, gn, [...g.members, un]);
      return 0;
    }
    const name = rest[0];
    if (!name) { ctx.err('adduser: Only one or two names allowed.\n'); return 1; }
    if (!NAME_RE.test(name)) { ctx.err('adduser: To avoid problems, the username should consist only of letters, digits, underscores, periods, at signs and dashes, and not start with a dash (as defined by IEEE Std 1003.1-2001). For compatibility with Samba machine accounts $ is also supported at the end of the username\n'); return 1; }
    if (A.user(ctx.fs, name)) { ctx.err(`adduser: The user \`${name}' already exists.\n`); return 1; }
    const sys = fl.has('system');
    const uid = vals.uid !== undefined ? parseInt(vals.uid, 10) : A.nextUid(ctx.fs, sys);
    let gid, createGroup = false;
    if (vals.ingroup) { const g = A.grp(ctx.fs, vals.ingroup); if (!g) { ctx.err(`adduser: The group \`${vals.ingroup}' does not exist.\n`); return 1; } gid = g.gid; }
    else if (A.group(ctx.fs).some(g => g.name === name)) { ctx.err(`adduser: The group \`${name}' already exists.\n`); return 1; }
    else { createGroup = true; gid = A.group(ctx.fs).some(g => g.gid === uid) ? A.nextGid(ctx.fs, sys) : uid; }
    const home = vals.home || (sys ? '/nonexistent' : '/home/' + name);
    const sh = vals.shell || (sys ? '/usr/sbin/nologin' : '/bin/bash');
    ctx.out(`Adding ${sys ? 'system ' : ''}user \`${name}' ...\n`);
    if (createGroup) { ctx.out(`Adding new group \`${name}' (${gid}) ...\n`); addGroupEntry(ctx, name, gid, []); }
    ctx.out(`Adding new user \`${name}' (${uid}) with group \`${vals.ingroup || name}' ...\n`);
    const pw = A.passwd(ctx.fs);
    pw.push({ name, pw: 'x', uid, gid, gecos: '', home, shell: sh });
    A.writePasswd(ctx.fs, pw);
    const shd = A.shadow(ctx.fs);
    shd.push({ name, hash: '!', lastchg: String(A.daysSinceEpoch()), min: '0', max: '99999', warn: '7', inactive: '', expire: '' });
    A.writeShadow(ctx.fs, shd);
    ctx.shell.userdb[name] = { pw: null };
    if (!sys) {
      ctx.out(`Creating home directory \`${home}' ...\n`);
      ensureSkel(ctx, home, name, A.nameOfGid(ctx.fs, gid), 0o750);
      ctx.out("Copying files from `/etc/skel' ...\n");
    }
    authLog(ctx, 'useradd', `new user: name=${name}, UID=${uid}, GID=${gid}, home=${home}, shell=${sh}, from=/dev/pts/0`);
    if (!fl.has('disabled-password') && !fl.has('disabled-login') && !sys) {
      const p = await askPassword(ctx, name);
      if (p === null) { ctx.err('adduser: `/usr/bin/passwd name\' returned error code 10. Exiting.\n'); return 1; }
      if (p) { setPassword(ctx, name, p); ctx.out('passwd: password updated successfully\n'); }
      if (vals.gecos === undefined) {
        ctx.out(`Changing the user information for ${name}\nEnter the new value, or press ENTER for the default\n`);
        const full = await ctx.term.readLine('\tFull Name []: ');
        const room = await ctx.term.readLine('\tRoom Number []: ');
        const wp = await ctx.term.readLine('\tWork Phone []: ');
        const hp = await ctx.term.readLine('\tHome Phone []: ');
        const other = await ctx.term.readLine('\tOther []: ');
        const ok = await ctx.term.readLine('Is the information correct? [Y/n] ');
        if (!/^n/i.test(ok || '')) {
          const list = A.passwd(ctx.fs);
          const e = list.find(x => x.name === name);
          e.gecos = [full, room, wp, hp, other].map(x => x || '').join(',').replace(/,+$/, (m) => ',,,'.slice(0, Math.max(0, 3))).replace(/^,+$/, ',,,,');
          if (!full && !room && !wp && !hp && !other) e.gecos = ',,,';
          A.writePasswd(ctx.fs, list);
        }
      }
    } else if (vals.gecos !== undefined) {
      const list = A.passwd(ctx.fs);
      list.find(x => x.name === name).gecos = vals.gecos;
      A.writePasswd(ctx.fs, list);
    }
    return 0;
  }, 'adduser - add a user or group to the system\n\nUsage: adduser [--disabled-password] [--gecos TEXT] [--home DIR] [--shell SH] [--ingroup GROUP] USER\n       adduser USER GROUP      add an existing user to an existing group\n       adduser --system USER   create a system user\n\nThe friendly Debian/Ubuntu front end to useradd: it creates the home directory (copied from\n/etc/skel), a matching group, sets the shell to /bin/bash and asks for a password.');

  register('addgroup', async (ctx, args) => {
    if (ctx.user !== 'root') { ctx.err('addgroup: Only root may add a user or group to the system.\n'); return 1; }
    const rest = []; let sys = false, gidv;
    for (let i = 0; i < args.length; i++) { if (args[i] === '--system') sys = true; else if (args[i] === '--gid') gidv = parseInt(args[++i], 10); else if (!args[i].startsWith('--')) rest.push(args[i]); }
    if (rest.length === 2) return Commands['adduser'].fn(ctx, rest);
    const name = rest[0];
    if (!name) { ctx.err('addgroup: Only one or two names allowed.\n'); return 1; }
    if (!NAME_RE.test(name)) { ctx.err(`addgroup: To avoid problems, the group name should consist only of letters, digits, underscores, periods, at signs and dashes, and not start with a dash (as defined by IEEE Std 1003.1-2001). For compatibility with Samba machine accounts $ is also supported at the end of the group name.\n`); return 1; }
    if (A.grp(ctx.fs, name)) { ctx.err(`addgroup: The group \`${name}' already exists.\n`); return 1; }
    const gid = gidv || A.nextGid(ctx.fs, sys);
    ctx.out(`Adding group \`${name}' (GID ${gid}) ...\n`);
    addGroupEntry(ctx, name, gid, []);
    ctx.out('Done.\n');
    return 0;
  }, 'addgroup - add a group to the system\n\nUsage: addgroup [--system] [--gid GID] GROUP\n       addgroup USER GROUP    add an existing user to a group\n\nDebian/Ubuntu front end to groupadd. Run as root (sudo).');

  register('deluser', async (ctx, args) => {
    if (ctx.user !== 'root') { ctx.err('deluser: Only root may remove a user or group from the system.\n'); return 1; }
    const rest = args.filter(a => !a.startsWith('--'));
    const removeHome = args.includes('--remove-home'), removeAll = args.includes('--remove-all-files');
    if (args.includes('--group')) return Commands['delgroup'].fn(ctx, rest);
    if (rest.length === 2) {
      const [un, gn] = rest;
      if (!A.user(ctx.fs, un)) { ctx.err(`deluser: The user \`${un}' does not exist.\n`); return 1; }
      const g = A.grp(ctx.fs, gn);
      if (!g) { ctx.err(`deluser: The group \`${gn}' does not exist.\n`); return 1; }
      if (!g.members.includes(un)) { ctx.err(`deluser: The user \`${un}' is not a member of group \`${gn}'.\n`); return 1; }
      ctx.out(`Removing user \`${un}' from group \`${gn}' ...\nDone.\n`);
      setMembers(ctx, gn, g.members.filter(m => m !== un));
      return 0;
    }
    const name = rest[0];
    if (!name) { ctx.err('deluser: Only one or two names allowed.\n'); return 1; }
    const u = A.user(ctx.fs, name);
    if (!u) { ctx.err(`deluser: The user \`${name}' does not exist.\n`); return 1; }
    if (u.uid === 0) { ctx.err('WARNING: You are just about to delete the root account (uid 0)\nUsually this is never required as it may render the whole system unusable\n'); return 1; }
    ctx.out(`Removing user \`${name}' ...\nWarning: group \`${name}' has no more members.\n`);
    await removeUser(ctx, u, removeHome || removeAll);
    ctx.out('Done.\n');
    return 0;
  }, 'deluser - remove a user or a user from a group\n\nUsage: deluser [--remove-home] USER\n       deluser USER GROUP     remove USER from GROUP\n\nDebian/Ubuntu front end to userdel. Run as root (sudo).');

  register('delgroup', async (ctx, args) => {
    if (ctx.user !== 'root') { ctx.err('delgroup: Only root may remove a user or group from the system.\n'); return 1; }
    const name = args.filter(a => !a.startsWith('--'))[0];
    if (!name) { ctx.err('delgroup: Only one or two names allowed.\n'); return 1; }
    const g = A.grp(ctx.fs, name);
    if (!g) { ctx.err(`delgroup: The group \`${name}' does not exist.\n`); return 1; }
    const prim = A.passwd(ctx.fs).find(u => u.gid === g.gid);
    if (prim) { ctx.err(`/usr/sbin/delgroup: \`${name}' is the primary group of user \`${prim.name}'.\n`); return 1; }
    ctx.out(`Removing group \`${name}' ...\nDone.\n`);
    A.writeGroup(ctx.fs, A.group(ctx.fs).filter(x => x.name !== name));
    A.writeGshadow(ctx.fs, A.gshadow(ctx.fs).filter(x => x.name !== name));
    return 0;
  }, 'delgroup - remove a group from the system\n\nUsage: delgroup GROUP\n\nDebian/Ubuntu front end to groupdel. Run as root (sudo).');

  async function removeUser(ctx, u, removeHome) {
    A.writePasswd(ctx.fs, A.passwd(ctx.fs).filter(x => x.name !== u.name));
    A.writeShadow(ctx.fs, A.shadow(ctx.fs).filter(x => x.name !== u.name));
    // drop from group member lists; remove the private group if nobody else uses it
    const groups = A.group(ctx.fs);
    for (const g of groups) g.members = g.members.filter(m => m !== u.name);
    const priv = groups.find(g => g.name === u.name && g.gid === u.gid);
    const keep = priv && A.passwd(ctx.fs).some(x => x.gid === priv.gid);
    const out = groups.filter(g => !(priv && g === priv && !keep));
    A.writeGroup(ctx.fs, out);
    A.writeGshadow(ctx.fs, A.gshadow(ctx.fs).filter(x => out.some(g => g.name === x.name)).map(x => ({ ...x, members: (out.find(g => g.name === x.name).members || []).join(',') })));
    delete ctx.shell.userdb[u.name];
    if (removeHome && u.home && ctx.fs.exists(u.home) && u.home !== '/') ctx.fs.remove(u.home);
    ctx.shell.fs.remove('/var/mail/' + u.name);
  }

  /* ======================= userdel / usermod ======================= */

  register('userdel', async (ctx, args) => {
    if (needRoot(ctx, 'userdel')) return 1;
    const o = getopt(args, {}); const f = o.flags;
    const name = o.rest[0];
    if (!name) { ctx.err('Usage: userdel [options] LOGIN\n'); return 2; }
    const u = A.user(ctx.fs, name);
    if (!u) { ctx.err(`userdel: user '${name}' does not exist\n`); return 6; }
    const loggedIn = name === ctx.shell.userStack.slice(-1)[0]?.user;
    if (loggedIn && !f.has('f')) { ctx.err(`userdel: user ${name} is currently used by process 1234\n`); return 8; }
    const groups = A.group(ctx.fs);
    const priv = groups.find(g => g.name === u.name && g.gid === u.gid);
    if (priv && A.passwd(ctx.fs).some(x => x.name !== name && x.gid === priv.gid)) ctx.err(`userdel: group ${name} not removed because it is not the primary group of user ${name}.\n`);
    else if (priv && priv.members.some(m => m !== name)) ctx.err(`userdel: group ${name} not removed because it has other members.\n`);
    if (f.has('r')) {
      if (!ctx.fs.exists('/var/mail/' + name)) ctx.err(`userdel: ${name} mail spool (/var/mail/${name}) not found\n`);
      if (u.home && !ctx.fs.exists(u.home)) ctx.err(`userdel: ${u.home} not found\n`);
    }
    await removeUser(ctx, u, f.has('r'));
    authLog(ctx, 'userdel', `delete user '${name}'`);
    return 0;
  }, 'userdel - delete a user account and related files\n\nUsage: userdel [options] LOGIN\n\n  -r, --remove   remove the user\'s home directory and mail spool\n  -f, --force    force removal even if the user is logged in\n\nWithout -r the home directory is left behind. Run as root (sudo).');

  register('usermod', async (ctx, args) => {
    if (needRoot(ctx, 'usermod')) return 1;
    const o = getopt(args, { arg: 'cdgGsulpefm', long: { append: 'a', lock: 'L', unlock: 'U', 'move-home': 'm' }, longArg: { comment: 'c', home: 'd', gid: 'g', groups: 'G', shell: 's', uid: 'u', login: 'l', expiredate: 'e' } });
    const f = o.flags;
    const name = o.rest[0];
    if (!name) { ctx.err('Usage: usermod [options] LOGIN\n'); return 2; }
    const list = A.passwd(ctx.fs);
    const u = list.find(x => x.name === name);
    if (!u) { ctx.err(`usermod: user '${name}' does not exist\n`); return 6; }
    if (f.has('a') && o.vals.G === undefined) { ctx.err('usermod: -a flag is only allowed with the -G flag\nUsage: usermod [options] LOGIN\n'); return 2; }
    if (o.vals.G !== undefined) {
      const wanted = [];
      for (const gn of o.vals.G.split(',').filter(Boolean)) {
        const g = A.grp(ctx.fs, gn);
        if (!g) { ctx.err(`usermod: group '${gn}' does not exist\n`); return 6; }
        wanted.push(g.name);
      }
      const groups = A.group(ctx.fs);
      for (const g of groups) {
        const has = g.members.includes(name);
        if (wanted.includes(g.name)) { if (!has) g.members.push(name); }
        else if (!f.has('a') && has) g.members = g.members.filter(m => m !== name);
      }
      A.writeGroup(ctx.fs, groups);
      const gs = A.gshadow(ctx.fs);
      for (const e of gs) { const g = groups.find(x => x.name === e.name); if (g) e.members = g.members.join(','); }
      A.writeGshadow(ctx.fs, gs);
    }
    if (o.vals.g !== undefined) { const g = A.grp(ctx.fs, o.vals.g); if (!g) { ctx.err(`usermod: group '${o.vals.g}' does not exist\n`); return 6; } u.gid = g.gid; }
    if (o.vals.s !== undefined) u.shell = o.vals.s;
    if (o.vals.c !== undefined) u.gecos = o.vals.c;
    if (o.vals.u !== undefined) u.uid = parseInt(o.vals.u, 10);
    if (o.vals.d !== undefined) {
      const old = u.home; u.home = o.vals.d;
      if (f.has('m') && ctx.fs.exists(old)) { const nd = ctx.fs.lookup(old); ctx.fs.remove(old); const info = ctx.fs.parentOf(o.vals.d); if (info) info.parent.children[info.name] = nd; }
    }
    if (o.vals.l !== undefined) {
      if (list.some(x => x.name === o.vals.l)) { ctx.err(`usermod: user '${o.vals.l}' already exists\n`); return 9; }
      const sh = A.shadow(ctx.fs); const se = sh.find(x => x.name === name); if (se) se.name = o.vals.l; A.writeShadow(ctx.fs, sh);
      for (const g of A.group(ctx.fs)) void g;
      const groups = A.group(ctx.fs); for (const g of groups) g.members = g.members.map(m => m === name ? o.vals.l : m); A.writeGroup(ctx.fs, groups);
      if (ctx.shell.userdb[name]) { ctx.shell.userdb[o.vals.l] = ctx.shell.userdb[name]; delete ctx.shell.userdb[name]; }
      u.name = o.vals.l;
    }
    A.writePasswd(ctx.fs, list);
    if (f.has('L') || f.has('U') || o.vals.e !== undefined || o.vals.p !== undefined) {
      const sh = A.shadow(ctx.fs);
      const se = sh.find(x => x.name === u.name);
      if (se) {
        if (f.has('L') && !se.hash.startsWith('!')) se.hash = '!' + se.hash;
        if (f.has('U')) { if (se.hash === '!') { ctx.err('usermod: unlocking the user\'s password would result in a passwordless account.\nYou should set a password with usermod -p to unlock this user\'s password.\n'); return 1; } se.hash = se.hash.replace(/^!/, ''); }
        if (o.vals.e !== undefined) { if (o.vals.e === '') se.expire = ''; else { const d = parseDate(o.vals.e); if (d === null) { ctx.err(`usermod: invalid date '${o.vals.e}'\n`); return 3; } se.expire = String(d); } }
        if (o.vals.p !== undefined) se.hash = o.vals.p;
        A.writeShadow(ctx.fs, sh);
      }
    }
    return 0;
  }, 'usermod - modify a user account\n\nUsage: usermod [options] LOGIN\n\n  -aG, --append --groups GROUPS   ADD the user to these supplementary groups (keep existing ones)\n  -G, --groups GROUPS             set the supplementary groups (REPLACES all others - use -aG to add!)\n  -g, --gid GROUP                 change the primary group\n  -s, --shell SHELL               change the login shell (/sbin/nologin or /usr/sbin/nologin blocks logins)\n  -c, --comment TEXT              change the GECOS (full name) field\n  -d, --home DIR [-m]             change the home directory (-m moves its contents)\n  -l, --login NEW_LOGIN           change the login name\n  -L, --lock                      lock the password (puts ! in front of the hash in /etc/shadow)\n  -U, --unlock                    unlock the password\n  -e, --expiredate DATE           set the account expiration date (YYYY-MM-DD)\n\nRun as root (sudo).');

  /* ======================= groupadd / groupmod / groupdel / gpasswd ======================= */

  register('groupadd', async (ctx, args) => {
    if (needRoot(ctx, 'groupadd')) return 1;
    const o = getopt(args, { arg: 'gKp', long: { system: 'r', force: 'f', 'non-unique': 'o' }, longArg: { gid: 'g' } });
    const name = o.rest[0];
    if (!name) { ctx.err('Usage: groupadd [options] GROUP\n'); return 2; }
    if (!NAME_RE.test(name)) { ctx.err(`groupadd: '${name}' is not a valid group name\n`); return 3; }
    if (A.grp(ctx.fs, name) && !/^\d+$/.test(name)) { if (o.flags.has('f')) return 0; ctx.err(`groupadd: group '${name}' already exists\n`); return 9; }
    let gid;
    if (o.vals.g !== undefined) {
      gid = parseInt(o.vals.g, 10);
      if (isNaN(gid) || gid < 0) { ctx.err(`groupadd: invalid group ID '${o.vals.g}'\n`); return 3; }
      if (A.group(ctx.fs).some(g => g.gid === gid) && !o.flags.has('o')) { if (o.flags.has('f')) gid = A.nextGid(ctx.fs, o.flags.has('r')); else { ctx.err(`groupadd: GID '${gid}' already exists\n`); return 4; } }
    } else gid = A.nextGid(ctx.fs, o.flags.has('r'));
    addGroupEntry(ctx, name, gid, []);
    return 0;
  }, 'groupadd - create a new group\n\nUsage: groupadd [options] GROUP\n\n  -g, --gid GID   use GID for the new group\n  -r, --system    create a system group\n  -f, --force     exit successfully if the group already exists\n\nRun as root (sudo).');

  register('groupmod', async (ctx, args) => {
    if (needRoot(ctx, 'groupmod')) return 1;
    const o = getopt(args, { arg: 'gn', longArg: { gid: 'g', 'new-name': 'n' } });
    const name = o.rest[0];
    if (!name) { ctx.err('Usage: groupmod [options] GROUP\n'); return 2; }
    const groups = A.group(ctx.fs);
    const g = groups.find(x => x.name === name);
    if (!g) { ctx.err(`groupmod: group '${name}' does not exist\n`); return 6; }
    if (o.vals.n) { if (groups.some(x => x.name === o.vals.n)) { ctx.err(`groupmod: group '${o.vals.n}' already exists\n`); return 9; } g.name = o.vals.n; }
    if (o.vals.g !== undefined) {
      const old = g.gid; g.gid = parseInt(o.vals.g, 10);
      const pw = A.passwd(ctx.fs); for (const u of pw) if (u.gid === old) u.gid = g.gid; A.writePasswd(ctx.fs, pw);
    }
    A.writeGroup(ctx.fs, groups);
    return 0;
  }, 'groupmod - modify a group definition\n\nUsage: groupmod [options] GROUP\n\n  -n, --new-name NEW_GROUP   change the name\n  -g, --gid GID              change the group ID');

  register('groupdel', async (ctx, args) => {
    if (needRoot(ctx, 'groupdel')) return 1;
    const name = args.filter(a => !a.startsWith('-'))[0];
    if (!name) { ctx.err('Usage: groupdel [options] GROUP\n'); return 2; }
    const g = A.grp(ctx.fs, name);
    if (!g) { ctx.err(`groupdel: group '${name}' does not exist\n`); return 6; }
    const prim = A.passwd(ctx.fs).find(u => u.gid === g.gid);
    if (prim) { ctx.err(`groupdel: cannot remove the primary group of user '${prim.name}'\n`); return 8; }
    A.writeGroup(ctx.fs, A.group(ctx.fs).filter(x => x.name !== g.name));
    A.writeGshadow(ctx.fs, A.gshadow(ctx.fs).filter(x => x.name !== g.name));
    return 0;
  }, 'groupdel - delete a group\n\nUsage: groupdel GROUP\n\nYou cannot remove the primary group of an existing user. Run as root (sudo).');

  register('gpasswd', async (ctx, args) => {
    const o = getopt(args, { arg: 'adAM' });
    const gname = o.rest[o.rest.length - 1];
    if (!gname) { ctx.err('Usage: gpasswd [option] GROUP\n'); return 2; }
    const g = A.grp(ctx.fs, gname);
    if (!g) { ctx.err(`gpasswd: group '${gname}' does not exist\n`); return 3; }
    if (ctx.user !== 'root') { ctx.err('gpasswd: Permission denied.\n'); return 1; }
    if (o.vals.a !== undefined) {
      const u = A.user(ctx.fs, o.vals.a);
      if (!u) { ctx.err(`gpasswd: user '${o.vals.a}' does not exist\n`); return 3; }
      if (g.members.includes(u.name)) { ctx.out(`gpasswd: user '${u.name}' is already a member of '${g.name}'\n`); return 0; }
      setMembers(ctx, g.name, [...g.members, u.name]);
      ctx.out(`Adding user ${u.name} to group ${g.name}\n`);
      return 0;
    }
    if (o.vals.d !== undefined) {
      if (!g.members.includes(o.vals.d)) { ctx.err(`gpasswd: user '${o.vals.d}' is not a member of '${g.name}'\n`); return 3; }
      setMembers(ctx, g.name, g.members.filter(m => m !== o.vals.d));
      ctx.out(`Removing user ${o.vals.d} from group ${g.name}\n`);
      return 0;
    }
    if (o.vals.M !== undefined) { setMembers(ctx, g.name, o.vals.M.split(',').filter(Boolean)); return 0; }
    ctx.err('Usage: gpasswd [option] GROUP\n');
    return 2;
  }, 'gpasswd - administer /etc/group\n\nUsage: gpasswd -a USER GROUP    add USER to GROUP\n       gpasswd -d USER GROUP    remove USER from GROUP\n       gpasswd -M u1,u2 GROUP   set the member list of GROUP\n\nRun as root (sudo). Users already logged in must log in again to get the new group.');

  /* ======================= passwd / chpasswd / chage / chsh ======================= */

  const DICT = ['password', '12345678', 'qwerty123', 'qwertyui', 'iloveyou', 'letmein1', 'administrator'];
  function pwQuality(pw, user) {
    if (pw.length < 8) return 'The password is shorter than 8 characters';
    if (pw.toLowerCase().includes(user.toLowerCase())) return 'The password contains the user name in some form';
    if (DICT.includes(pw.toLowerCase())) return 'The password fails the dictionary check - it is based on a dictionary word';
    return null;
  }

  register('passwd', async (ctx, args) => {
    const o = getopt(args, { arg: 'nxwi', long: { lock: 'l', unlock: 'u', delete: 'd', expire: 'e', status: 'S', stdin: 'stdin' } });
    const f = o.flags;
    const target = o.rest[0] || ctx.user;
    const entry = A.user(ctx.fs, target);
    if (!entry) { ctx.err(`passwd: user '${target}' does not exist\n`); return 1; }
    const sh = A.shadow(ctx.fs);
    const se = sh.find(x => x.name === target);
    const isRoot = ctx.user === 'root';
    if (f.has('S')) {
      if (!isRoot && target !== ctx.user) { ctx.err(`passwd: You may not view or modify password information for ${target}.\n`); return 1; }
      const st = A.isLocked(se.hash) ? (se.hash === '!' || se.hash === '*' || se.hash === '!*' ? (se.hash.startsWith('!') && se.hash.length > 1 ? 'L' : (se.hash === '*' ? 'L' : 'NP')) : 'L') : 'P';
      ctx.out(`${target} ${se.hash === '!' ? 'L' : st} ${slashDate(parseInt(se.lastchg, 10) || 0)} ${se.min || 0} ${se.max || 99999} ${se.warn || 7} ${se.inactive === '' || se.inactive === undefined ? -1 : se.inactive}\n`);
      return 0;
    }
    if (f.has('l') || f.has('u') || f.has('d') || f.has('e') || o.vals.n !== undefined || o.vals.x !== undefined || o.vals.w !== undefined || o.vals.i !== undefined) {
      if (!isRoot) { ctx.err(`passwd: You may not view or modify password information for ${target}.\n`); return 1; }
      if (f.has('l') && !se.hash.startsWith('!')) se.hash = '!' + se.hash;
      if (f.has('u')) { if (se.hash === '!') { ctx.err('passwd: unlocking the password would result in a passwordless account.\nYou should set a password with usermod -p to unlock the password of this account.\n'); return 1; } se.hash = se.hash.replace(/^!/, ''); }
      if (f.has('d')) se.hash = '';
      if (f.has('e')) se.lastchg = '0';
      if (o.vals.n !== undefined) se.min = o.vals.n;
      if (o.vals.x !== undefined) se.max = o.vals.x;
      if (o.vals.w !== undefined) se.warn = o.vals.w;
      if (o.vals.i !== undefined) se.inactive = o.vals.i;
      A.writeShadow(ctx.fs, sh);
      ctx.out(`passwd: password expiry information changed.\n`);
      return 0;
    }
    if (!isRoot && target !== ctx.user) { ctx.err(`passwd: You may not view or modify password information for ${target}.\n`); return 1; }
    if (!isRoot) ctx.out(`Changing password for ${target}.\n`);
    const db = ctx.shell.userdb;
    if (!isRoot) {
      const cur = await ctx.term.readSecret('Current password: ');
      const ok = db[target] && db[target].pw !== null && cur === db[target].pw;
      if (!ok) { ctx.err('passwd: Authentication token manipulation error\npasswd: password unchanged\n'); return 10; }
    }
    let pw = null;
    for (let tries = 0; tries < 3; tries++) {
      const p1 = await ctx.term.readSecret('New password: ');
      if (p1 === '' || p1 === null) { ctx.err('No password has been supplied.\n'); continue; }
      const bad = pwQuality(p1, target);
      if (bad) {
        ctx.out(`BAD PASSWORD: ${bad}\n`);
        if (!isRoot) continue;        // root is only warned
      }
      const p2 = await ctx.term.readSecret('Retype new password: ');
      if (p1 !== p2) { ctx.err('Sorry, passwords do not match.\n'); continue; }
      pw = p1; break;
    }
    if (pw === null) { ctx.err('passwd: Have exhausted maximum number of retries for service\npasswd: password unchanged\n'); return 10; }
    setPassword(ctx, target, pw);
    ctx.out('passwd: password updated successfully\n');
    authLog(ctx, 'passwd', `pam_unix(passwd:chauthtok): password changed for ${target}`);
    return 0;
  }, 'passwd - change user password\n\nUsage: passwd [OPTIONS] [USER]\n\nWithout USER, changes your own password (you are asked for the current one). Root can\nchange anyone\'s password:  sudo passwd USER\n\n  -l, --lock      lock the account password\n  -u, --unlock    unlock the account password\n  -d, --delete    delete the password (make it empty)\n  -e, --expire    force the user to change the password at next login\n  -S, --status    report the password status (L=locked, P=usable, NP=none)\n  -n MIN -x MAX -w WARN -i INACTIVE   password aging, in days (root)');

  register('chpasswd', async (ctx) => {
    if (needRoot(ctx, 'chpasswd', 'chpasswd: Permission denied.\n')) return 1;
    let code = 0;
    for (const line of ctx.stdin.split('\n').filter(Boolean)) {
      const i = line.indexOf(':');
      if (i === -1) { ctx.err(`chpasswd: line ${line.length}: missing new password\n`); code = 1; continue; }
      const user = line.slice(0, i), pw = line.slice(i + 1);
      if (!A.user(ctx.fs, user)) { ctx.err(`chpasswd: line 1: user '${user}' does not exist\n`); code = 1; continue; }
      setPassword(ctx, user, pw);
    }
    return code;
  }, 'chpasswd - update passwords in batch mode\n\nUsage: echo "user:password" | sudo chpasswd\n\nReads lines of the form user:password from standard input. Useful in scripts.');

  register('chage', async (ctx, args) => {
    const o = getopt(args, { arg: 'dEImMW', long: { list: 'l' }, longArg: { lastday: 'd', expiredate: 'E', inactive: 'I', mindays: 'm', maxdays: 'M', warndays: 'W' } });
    const f = o.flags;
    const name = o.rest[0] || (f.has('l') ? ctx.user : null);
    if (!name) { ctx.err('Usage: chage [options] LOGIN\n'); return 2; }
    const sh = A.shadow(ctx.fs);
    const se = sh.find(x => x.name === name);
    if (!se) { ctx.err(`chage: user '${name}' does not exist\n`); return 1; }
    if (f.has('l')) {
      if (ctx.user !== 'root' && name !== ctx.user) { ctx.err(`chage: Permission denied\n`); return 1; }
      const last = parseInt(se.lastchg, 10);
      const max = se.max === '' || se.max === undefined ? 99999 : parseInt(se.max, 10);
      const expires = (last === 0) ? 'password must be changed' : (max >= 99999 ? 'never' : dayStr(last + max));
      const inactive = se.inactive === '' || se.inactive === undefined || se.inactive === '-1' ? 'never' : (max >= 99999 ? 'never' : dayStr(last + max + parseInt(se.inactive, 10)));
      ctx.out(`Last password change\t\t\t\t\t: ${last === 0 ? 'password must be changed' : dayStr(last)}\nPassword expires\t\t\t\t\t: ${expires}\nPassword inactive\t\t\t\t\t: ${inactive}\nAccount expires\t\t\t\t\t\t: ${se.expire ? dayStr(parseInt(se.expire, 10)) : 'never'}\nMinimum number of days between password change\t\t: ${se.min || 0}\nMaximum number of days between password change\t\t: ${se.max || 99999}\nNumber of days of warning before password expires\t: ${se.warn || 7}\n`);
      return 0;
    }
    if (ctx.user !== 'root') { ctx.err('chage: Permission denied\n'); return 1; }
    const num = (v, flag) => { if (!/^-?\d+$/.test(v)) { ctx.err(`chage: invalid numeric argument '${v}'\n`); return null; } return v; };
    if (o.vals.M !== undefined) { const v = num(o.vals.M); if (v === null) return 1; se.max = v; }
    if (o.vals.m !== undefined) { const v = num(o.vals.m); if (v === null) return 1; se.min = v; }
    if (o.vals.W !== undefined) { const v = num(o.vals.W); if (v === null) return 1; se.warn = v; }
    if (o.vals.I !== undefined) { const v = num(o.vals.I); if (v === null) return 1; se.inactive = v === '-1' ? '' : v; }
    if (o.vals.d !== undefined) { const d = parseDate(o.vals.d); if (d === null) { ctx.err(`chage: invalid date '${o.vals.d}'\n`); return 1; } se.lastchg = String(d); }
    if (o.vals.E !== undefined) { if (o.vals.E === '-1' || o.vals.E === '') se.expire = ''; else { const d = parseDate(o.vals.E); if (d === null) { ctx.err(`chage: invalid date '${o.vals.E}'\n`); return 1; } se.expire = String(d); } }
    A.writeShadow(ctx.fs, sh);
    return 0;
  }, 'chage - change user password expiry information\n\nUsage: chage [options] LOGIN\n\n  -l, --list           show account aging information\n  -M, --maxdays N      maximum number of days between password changes\n  -m, --mindays N      minimum number of days between password changes\n  -W, --warndays N     number of days of warning before the password expires\n  -I, --inactive N     days of inactivity after expiry before the account is locked\n  -E, --expiredate D   date (YYYY-MM-DD) on which the account expires; -1 = never\n  -d, --lastday D      date of the last password change; 0 forces a change at next login\n\nOnly root can change values; any user may list their own with chage -l.');

  register('chsh', async (ctx, args) => {
    const o = getopt(args, { arg: 's', longArg: { shell: 's' } });
    const target = o.rest[0] || ctx.user;
    if (!o.vals.s) { ctx.err('Usage: chsh [-s SHELL] [LOGIN]\n'); return 1; }
    if (ctx.user !== 'root' && target !== ctx.user) { ctx.err('chsh: Permission denied\n'); return 1; }
    const shells = (ctx.fs.lookup('/etc/shells').content || '').split('\n');
    if (!shells.includes(o.vals.s) && ctx.user !== 'root') { ctx.err(`chsh: ${o.vals.s} is an invalid shell\n`); return 1; }
    const list = A.passwd(ctx.fs); const u = list.find(x => x.name === target);
    if (!u) { ctx.err(`chsh: user '${target}' does not exist\n`); return 1; }
    u.shell = o.vals.s; A.writePasswd(ctx.fs, list);
    return 0;
  }, 'chsh - change your login shell\n\nUsage: chsh -s SHELL [USER]\n\nValid shells are listed in /etc/shells.');

  /* ======================= su ======================= */

  function passwordOk(ctx, user, pw) {
    const entry = ctx.shell.userdb[user];
    const se = A.shadow(ctx.fs).find(x => x.name === user);
    if (!entry || entry.pw === null || entry.pw === undefined) return false;
    if (se && A.isLocked(se.hash)) return false;
    return pw === entry.pw;
  }
  window.accountPasswordOk = passwordOk;

  register('su', async (ctx, args) => {
    const sh = ctx.shell;
    let login = false, cmd = null, shellOverride = null;
    const rest = [];
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (a === '-' || a === '-l' || a === '--login') login = true;
      else if (a === '-c' || a === '--command') cmd = args[++i];
      else if (a === '-s' || a === '--shell') shellOverride = args[++i];
      else rest.push(a);
    }
    const target = rest[0] || 'root';
    const u = A.user(ctx.fs, target);
    if (!u) { ctx.err(`su: user ${target} does not exist or the user entry does not contain all the required fields\n`); return 1; }
    if (ctx.user !== 'root') {
      const pw = await ctx.term.readSecret('Password: ');
      if (!passwordOk(ctx, target, pw)) {
        await new Promise(r => setTimeout(r, 50));
        ctx.err('su: Authentication failure\n');
        authLog(ctx, 'su', `pam_unix(su:auth): authentication failure; logname=${ctx.user} uid=${sh.uidOf(ctx.user)} euid=${sh.uidOf(ctx.user)} tty=/dev/pts/0 ruser=${ctx.user} rhost=  user=${target}`);
        return 1;
      }
    }
    const loginShell = shellOverride || u.shell;
    if (/nologin$|\/false$/.test(loginShell)) { ctx.out('This account is currently not available.\n'); return 1; }
    authLog(ctx, 'su', `(to ${target}) ${ctx.user} on pts/0`);
    authLog(ctx, 'su', `pam_unix(su:session): session opened for user ${target}(uid=${u.uid}) by ${ctx.user}(uid=${sh.uidOf(ctx.user)})`);
    if (cmd !== null) {
      const saved = { user: sh.user, cwd: sh.cwd, home: sh.env.HOME };
      sh.becomeUser(target);
      if (login) sh.cwd = sh.env.HOME;
      try { return await sh.runScript(cmd, ctx.ctrl, 'su', [], { sourced: true }); }
      finally { sh.becomeUser(saved.user); sh.cwd = saved.cwd; }
    }
    sh.userStack.push({ kind: 'su', user: sh.user, cwd: sh.cwd });
    sh.becomeUser(target);
    if (login) {
      sh.cwd = sh.env.HOME; sh.env.PWD = sh.cwd;
      sh.env.PATH = '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin' + (target === 'root' ? '' : ':/usr/games:/usr/local/games');
      sh.env.SHELL = loginShell;
    }
    return 0;
  }, 'su - change user ID or become superuser\n\nUsage: su [-] [-c COMMAND] [USER]\n\nWithout USER, becomes root (you need root\'s password). A lone - gives a full login shell\n(home directory and environment of that user). Type exit to return.');

  /* ======================= sudo / sudoers ======================= */

  function parseSudoers(ctx) {
    const fs = ctx.fs;
    const result = { rules: [], aliases: { user: {}, cmnd: {} }, errors: [], warnings: [], defaults: [] };
    const seen = new Set();
    const readFile = (path) => {
      if (seen.has(path)) return;
      seen.add(path);
      const nd = fs.lookup(path);
      if (!nd || nd.type !== 'file') return;
      if (nd.owner !== 'root') { result.warnings.push(`sudo: ${path} is owned by uid ${A.uidOf(fs, nd.owner) ?? 1000}, should be 0`); return; }
      if (nd.mode & 0o002) { result.warnings.push(`sudo: ${path} is world writable`); return; }
      const lines = (nd.content || '').replace(/\\\n/g, '').split('\n');
      lines.forEach((raw, idx) => {
        const line = raw.replace(/(^|\s)#.*$/, '').trim();
        const incl = /^[#@](includedir|include)\s+(\S+)/.exec(raw.trim());
        if (incl) {
          if (incl[1] === 'includedir') {
            const d = fs.lookup(incl[2]);
            if (d && d.type === 'dir') for (const n of Object.keys(d.children).sort()) if (!n.includes('.') && !n.endsWith('~')) readFile(incl[2] + '/' + n);
          } else readFile(incl[2]);
          return;
        }
        if (!line) return;
        const bad = (msg) => result.errors.push({ file: path, line: idx + 1, msg });
        if (/^Defaults/.test(line)) { result.defaults.push(line); return; }
        let m = /^(User_Alias|Runas_Alias|Host_Alias|Cmnd_Alias)\s+(\w+)\s*=\s*(.+)$/.exec(line);
        if (m) { const kind = m[1] === 'Cmnd_Alias' ? 'cmnd' : 'user'; result.aliases[kind][m[2]] = m[3].split(',').map(s => s.trim()); return; }
        m = /^(\S+(?:\s*,\s*\S+)*)\s+(\S+)\s*=\s*(.+)$/.exec(line);
        if (!m) { bad('syntax error'); return; }
        let rest = m[3].trim();
        let runas = 'ALL';
        const rm = /^\(([^)]*)\)\s*(.*)$/.exec(rest);
        if (rm) { runas = rm[1].trim() || 'root'; rest = rm[2]; }
        const specs = [];
        let tags = { nopasswd: false };
        for (let spec of rest.split(/,(?![^"]*")/)) {
          spec = spec.trim();
          let tm;
          while ((tm = /^(NOPASSWD|PASSWD|SETENV|NOSETENV|NOEXEC|EXEC|LOG_INPUT|NOLOG_INPUT|LOG_OUTPUT|NOLOG_OUTPUT|MAIL|NOMAIL):\s*(.*)$/.exec(spec))) {
            if (tm[1] === 'NOPASSWD') tags.nopasswd = true; if (tm[1] === 'PASSWD') tags.nopasswd = false;
            spec = tm[2];
          }
          const neg = spec.startsWith('!');
          if (neg) spec = spec.slice(1).trim();
          if (!(spec === 'ALL' || spec.startsWith('/') || /^[A-Z][A-Z0-9_]*$/.test(spec) || spec.startsWith('sudoedit'))) { bad('syntax error'); return; }
          specs.push({ spec, neg, nopasswd: tags.nopasswd });
        }
        result.rules.push({ who: m[1].split(',').map(s => s.trim()), host: m[2], runas, cmds: specs, file: path, line: idx + 1 });
      });
    };
    readFile('/etc/sudoers');
    return result;
  }
  window.parseSudoers = parseSudoers;

  const normCmdPath = (p) => p.replace(/^\/bin\//, '/usr/bin/').replace(/^\/sbin\//, '/usr/sbin/');
  function whichPath(ctx, name) {
    if (name.includes('/')) return normCmdPath(ctx.fs.norm(name, ctx.cwd, ctx.env.HOME));
    for (const d of (ctx.env.PATH || '').split(':')) {
      const n = ctx.fs.lookup(ctx.fs.norm(d + '/' + name, '/', '/'));
      if (n && n.type !== 'dir') return normCmdPath(d + '/' + name);
    }
    const sbin = ['mount', 'umount', 'fdisk', 'parted', 'mkfs', 'useradd', 'usermod', 'userdel', 'groupadd', 'groupdel', 'groupmod', 'adduser', 'addgroup', 'deluser', 'delgroup', 'chpasswd', 'visudo', 'ip', 'ss', 'reboot', 'shutdown', 'poweroff', 'swapon', 'swapoff', 'mkswap', 'blkid', 'pvcreate', 'vgcreate', 'lvcreate', 'iptables', 'ufw', 'sshd', 'cron'];
    return (sbin.includes(name) || /^mkfs\./.test(name) ? '/usr/sbin/' : '/usr/bin/') + name;
  }

  function sudoAllowed(ctx, rules, user, groups, cmdPath, cmdArgs, runas) {
    let allowed = null; // { nopasswd }
    const expandUsers = (names) => names.flatMap(n => rules.aliases.user[n] ? expandUsers(rules.aliases.user[n]) : [n]);
    const expandCmds = (specs) => specs.flatMap(s => (!s.spec.startsWith('/') && s.spec !== 'ALL' && rules.aliases.cmnd[s.spec]) ? expandCmds(rules.aliases.cmnd[s.spec].map(x => ({ spec: x.replace(/^!/, ''), neg: x.startsWith('!') !== s.neg, nopasswd: s.nopasswd }))) : [s]);
    for (const r of rules.rules) {
      const who = expandUsers(r.who);
      const userMatch = who.some(w => w === 'ALL' || w === user || (w.startsWith('%') && groups.includes(w.slice(1))) || (w.startsWith('%#') && groups.some(g => String(A.gidOf(ctx.fs, g)) === w.slice(2))));
      if (!userMatch) continue;
      if (!(r.host === 'ALL' || r.host === ctx.shell.env.HOSTNAME || r.host === 'localhost')) continue;
      const ra = r.runas.split(':')[0].trim();
      const raOk = ra === 'ALL' || ra.split(',').map(x => x.trim()).includes(runas) || (ra === '' );
      if (!raOk) continue;
      for (const s of expandCmds(r.cmds)) {
        let match = false;
        if (s.spec === 'ALL') match = true;
        else {
          const parts = s.spec.split(/\s+/);
          const sp = normCmdPath(parts[0]);
          if (sp.endsWith('/')) match = cmdPath.startsWith(sp);
          else if (/[*?]/.test(sp)) match = ShellParse.globMatch(sp, cmdPath);
          else match = sp === cmdPath;
          if (match && parts.length > 1) match = ShellParse.globMatch(parts.slice(1).join(' '), cmdArgs.join(' '));
        }
        if (match) allowed = s.neg ? null : { nopasswd: s.nopasswd };
      }
    }
    return allowed;
  }

  register('sudo', async (ctx, args) => {
    const sh = ctx.shell;
    let runasUser = 'root', i = 0, mode = null, nopass = false;
    for (; i < args.length; i++) {
      const a = args[i];
      if (a === '-u' || a === '--user') { runasUser = args[++i]; continue; }
      if (a.startsWith('--user=')) { runasUser = a.slice(7); continue; }
      if (a === '-i' || a === '--login') { mode = 'login'; continue; }
      if (a === '-s' || a === '--shell') { mode = 'shell'; continue; }
      if (a === '-l' || a === '--list') { mode = 'list'; continue; }
      if (a === '-k' || a === '--reset-timestamp') { sh.sudoTs = 0; if (i === args.length - 1) return 0; continue; }
      if (a === '-K') { sh.sudoTs = 0; return 0; }
      if (a === '-v' || a === '--validate') { mode = 'validate'; continue; }
      if (a === '-n' || a === '--non-interactive') { nopass = true; continue; }
      if (a === '-E' || a === '-H' || a === '-b' || a === '-S') continue;
      if (a === '-V' || a === '--version') { ctx.out('Sudo version 1.9.9\nSudoers policy plugin version 1.9.9\n'); return 0; }
      if (a === '-h' || a === '--help') { ctx.out('sudo - execute a command as another user\n\nusage: sudo -h | -K | -k | -V\nusage: sudo -v [-ABkNnS] [-g group] [-h host] [-p prompt] [-u user]\nusage: sudo -l [-ABkNnS] [-g group] [-h host] [-p prompt] [-U user] [-u user] [command]\nusage: sudo [-ABbEHkNnPS] [-r role] [-t type] [-C num] [-D directory] [-g group] [-h host] [-p prompt] [-R directory] [-T timeout] [-u user] [VAR=value] [-i|-s] [<command>]\n'); return 0; }
      break;
    }
    const cmd = args.slice(i);
    if (!cmd.length && !mode) { ctx.err('usage: sudo -h | -K | -k | -V\nusage: sudo -v [-ABkNnS] [-g group] [-h host] [-p prompt] [-u user]\nusage: sudo -l [-ABkNnS] [-g group] [-h host] [-p prompt] [-U user] [-u user] [command]\nusage: sudo [-ABbEHkNnPS] [-r role] [-t type] [-C num] [-D directory] [-g group] [-h host] [-p prompt] [-R directory] [-T timeout] [-u user] [VAR=value] [-i|-s] [<command>]\n'); return 1; }

    const caller = ctx.user;
    const target = A.user(ctx.fs, runasUser);
    if (!target) { ctx.err(`sudo: unknown user ${runasUser}\nsudo: error initializing audit plugin sudoers_audit\n`); return 1; }
    const rules = parseSudoers(ctx);
    for (const w of rules.warnings) ctx.err(w + '\n');
    if (rules.errors.length) {
      for (const e of rules.errors) ctx.err(`sudo: >>> ${e.file}: syntax error near line ${e.line} <<<\n`);
      ctx.err(`sudo: parse error in ${rules.errors[0].file} near line ${rules.errors[0].line}\nsudo: no valid sudoers sources found, quitting\nsudo: unable to initialize policy plugin\n`);
      return 1;
    }

    const groups = A.groupsOf(ctx.fs, caller);
    // the command being requested
    let reqPath = '', reqArgs = [];
    if (mode === 'login' || mode === 'shell') reqPath = '/usr/bin/bash';
    if (cmd.length) { reqPath = whichPath(ctx, cmd[0]); reqArgs = cmd.slice(1); }
    const isRoot = caller === 'root';
    let allow = isRoot ? { nopasswd: true } : sudoAllowed(ctx, rules, caller, groups, mode === 'list' || mode === 'validate' ? '/usr/bin/ALL' : reqPath, reqArgs, runasUser);
    if (!isRoot && (mode === 'list' || mode === 'validate')) {
      const anyRule = rules.rules.filter(r => r.who.some(w => w === 'ALL' || w === caller || (w.startsWith('%') && groups.includes(w.slice(1)))));
      allow = anyRule.length ? { nopasswd: anyRule.some(r => r.cmds.some(c => c.nopasswd)) && false } : null;
      if (anyRule.length) allow = { nopasswd: false };
    }

    // authenticate (unless NOPASSWD, root, or a fresh timestamp)
    const fresh = sh.sudoTs && (Date.now() - sh.sudoTs < 15 * 60 * 1000) && sh.sudoUser === caller;
    if (!isRoot && !(allow && allow.nopasswd) && !fresh) {
      if (nopass) { ctx.err('sudo: a password is required\n'); return 1; }
      let ok = false;
      for (let t = 0; t < 3; t++) {
        const pw = await ctx.term.readSecret(`[sudo] password for ${caller}: `);
        if (passwordOk(ctx, caller, pw)) { ok = true; break; }
        if (t < 2) ctx.err('Sorry, try again.\n'); else ctx.err('sudo: 3 incorrect password attempts\n');
        authLog(ctx, 'sudo', `pam_unix(sudo:auth): authentication failure; logname=${caller} uid=${sh.uidOf(caller)} euid=${sh.uidOf(caller)} tty=/dev/pts/0 ruser=${caller} rhost=  user=${caller}`);
      }
      if (!ok) return 1;
      sh.sudoTs = Date.now(); sh.sudoUser = caller;
    } else if (!isRoot && !allow) {
      /* fallthrough to the denial below without prompting twice */
    }
    if (!isRoot && !allow) {
      if (!groups.includes('sudo') && !groups.includes('admin') && !rules.rules.some(r => r.who.some(w => w === caller || (w.startsWith('%') && groups.includes(w.slice(1)))))) {
        ctx.err(`${caller} is not in the sudoers file.  This incident will be reported.\n`);
        authLog(ctx, 'sudo', `${caller} : user NOT in sudoers ; TTY=pts/0 ; PWD=${ctx.cwd} ; USER=${runasUser} ; COMMAND=${reqPath} ${reqArgs.join(' ')}`.trim());
      } else {
        ctx.err(`Sorry, user ${caller} is not allowed to execute '${[reqPath, ...reqArgs].join(' ')}' as ${runasUser} on ${ctx.env.HOSTNAME}.\n`);
        authLog(ctx, 'sudo', `${caller} : command not allowed ; TTY=pts/0 ; PWD=${ctx.cwd} ; USER=${runasUser} ; COMMAND=${[reqPath, ...reqArgs].join(' ')}`);
      }
      return 1;
    }
    if (!isRoot && allow.nopasswd === false && !fresh) { sh.sudoTs = sh.sudoTs || Date.now(); sh.sudoUser = caller; }

    if (mode === 'validate') return 0;
    if (mode === 'list') {
      ctx.out(`Matching Defaults entries for ${caller} on ${ctx.env.HOSTNAME}:\n    env_reset, mail_badpass, secure_path=/usr/local/sbin\\:/usr/local/bin\\:/usr/sbin\\:/usr/bin\\:/sbin\\:/bin\\:/snap/bin, use_pty\n\nUser ${caller} may run the following commands on ${ctx.env.HOSTNAME}:\n`);
      for (const r of rules.rules) {
        if (!r.who.some(w => w === 'ALL' || w === caller || (w.startsWith('%') && groups.includes(w.slice(1))))) continue;
        ctx.out(`    (${r.runas.includes(':') ? r.runas.replace(':', ' : ') : r.runas}) ${r.cmds.map(c => (c.nopasswd ? 'NOPASSWD: ' : '') + (c.neg ? '!' : '') + c.spec).join(', ')}\n`);
      }
      return 0;
    }

    authLog(ctx, 'sudo', ` ${caller} : TTY=pts/0 ; PWD=${ctx.cwd} ; USER=${runasUser} ; COMMAND=${mode ? '/usr/bin/bash' : [reqPath, ...reqArgs].join(' ')}`.replace('sudo:  ', 'sudo:  '));
    authLog(ctx, 'sudo', `pam_unix(sudo:session): session opened for user ${runasUser}(uid=${target.uid}) by ${caller}(uid=${sh.uidOf(caller)})`);

    if (mode === 'login' || mode === 'shell') {
      if (cmd.length) { // sudo -i command  /  sudo -s command
        const saved = { user: sh.user, cwd: sh.cwd };
        sh.becomeUser(runasUser);
        if (mode === 'login') { sh.cwd = sh.env.HOME; }
        try { return await sh.runScript(cmd.join(' '), ctx.ctrl, 'sudo', [], { sourced: true }); } finally { sh.becomeUser(saved.user); sh.cwd = saved.cwd; }
      }
      sh.userStack.push({ kind: 'su', user: sh.user, cwd: sh.cwd });
      sh.becomeUser(runasUser);
      if (mode === 'login') { sh.cwd = sh.env.HOME; sh.env.PWD = sh.cwd; }
      return 0;
    }

    // run the command as the target user
    if (cmd[0] === 'su' && cmd.length === 1) { sh.userStack.push({ kind: 'su', user: sh.user, cwd: sh.cwd }); sh.becomeUser(runasUser); return 0; }
    if (window.SHELL_BUILTINS && window.SHELL_BUILTINS.has(cmd[0]) && !Commands[cmd[0]]) { ctx.err(`sudo: ${cmd[0]}: command not found\n`); return 1; }
    if (['cd', 'export', 'alias', 'source', '.', 'ulimit', 'umask', 'unset', 'exit'].includes(cmd[0])) { ctx.err(`sudo: ${cmd[0]}: command not found\n`); return 1; }
    const prevUser = sh.user, prevHome = sh.env.HOME, prevUmask = sh.umask;
    sh.user = runasUser;
    // sudo's default umask is 022: the command runs with the stricter of your umask and 022
    sh.umask = prevUmask | 0o022; VFS.umask = sh.umask;
    const subCtx = { ...ctx, user: runasUser, cwd: sh.cwd, sudoRealUser: caller };
    let code;
    try {
      code = await sh.runCommand(subCtx, cmd);
    } finally {
      if (!(cmd[0] === 'su' || sh.containerCtx) && sh.user === runasUser) sh.user = prevUser;
      sh.env.HOME = prevHome;
      sh.umask = prevUmask; VFS.umask = prevUmask;
    }
    return code;
  }, 'sudo - execute a command as another user (usually root)\n\nUsage: sudo [-u USER] COMMAND [ARG]...\n       sudo -i | -s      start a root shell (exit to leave)\n       sudo -l           list what you are allowed to run\n       sudo -k           forget your cached password\n\nYou are asked for YOUR OWN password the first time. Who may use sudo is decided by\n/etc/sudoers and the files in /etc/sudoers.d/. Note: a redirect like  sudo echo x > file\nis performed by YOUR shell, not by sudo; use  echo x | sudo tee file  instead.');

  /* ======================= visudo ======================= */

  register('visudo', async (ctx, args) => {
    const o = getopt(args, { arg: 'f', longArg: { file: 'f' }, long: { check: 'c' } });
    const file = o.vals.f || '/etc/sudoers';
    if (ctx.user !== 'root') { ctx.err(`visudo: ${file}: Permission denied\n`); return 1; }
    const checkSyntax = (text) => {
      const tmpCtx = { ...ctx, fs: ctx.fs };
      const real = ctx.fs.lookup(file);
      const before = real ? real.content : null;
      if (real) real.content = text; else ctx.fs.writeFile(file, text, { owner: 'root', group: 'root', mode: 0o440 });
      const res = parseSudoers(tmpCtx);
      if (real) real.content = before; else ctx.fs.remove(file);
      return res.errors.filter(e => e.file === file);
    };
    const nd = ctx.fs.lookup(file);
    if (o.flags.has('c')) {
      if (!nd) { ctx.err(`visudo: unable to open ${file}: No such file or directory\n`); return 1; }
      const errs = checkSyntax(nd.content);
      if (errs.length) { for (const e of errs) ctx.out(`>>> ${e.file}: syntax error near line ${e.line} <<<\nparse error in ${e.file} near line ${e.line}\n`); return 1; }
      ctx.out(`${file}: parsed OK\n`);
      return 0;
    }
    const content = nd ? nd.content : '';
    for (;;) {
      const r = await ctx.term.openEditor('nano', file, content, true);
      if (!r || !r.saved) return 0;
      const errs = checkSyntax(r.content);
      if (!errs.length) {
        if (nd) { nd.content = r.content; nd.mtime = Date.now(); } else ctx.fs.writeFile(file, r.content, { owner: 'root', group: 'root', mode: 0o440 });
        return 0;
      }
      for (const e of errs) ctx.out(`>>> ${e.file}: syntax error near line ${e.line} <<<\n`);
      const ans = await ctx.term.readLine('What now? ');
      if (/^Q/.test(ans || '')) { if (nd) nd.content = r.content; return 1; }
      if (/^x/i.test(ans || '')) return 1;
    }
  }, 'visudo - edit the sudoers file safely\n\nUsage: sudo visudo [-f FILE]\n       sudo visudo -c [-f FILE]    check the syntax only\n\nvisudo checks the syntax before saving, so a typo cannot lock you out of sudo.\nUse  sudo visudo -f /etc/sudoers.d/NAME  to edit a drop-in file.');
})();
