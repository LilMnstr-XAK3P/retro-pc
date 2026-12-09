/* Account database helpers: read/write /etc/passwd, /etc/group, /etc/shadow,
   /etc/gshadow as the real text files, so `cat /etc/passwd` is always the
   truth and any tool (useradd, vipw-style editing, sed -i) stays consistent. */
'use strict';

const Acct = {
  _file(fs, path) { const n = fs.lookup(path); return n && n.type === 'file' ? n : null; },

  passwd(fs) {
    const f = this._file(fs, '/etc/passwd');
    if (!f) return [];
    return f.content.split('\n').filter(l => l && !l.startsWith('#')).map(l => {
      const p = l.split(':');
      return { name: p[0], pw: p[1], uid: parseInt(p[2], 10), gid: parseInt(p[3], 10), gecos: p[4] || '', home: p[5] || '', shell: p[6] || '' };
    });
  },
  group(fs) {
    const f = this._file(fs, '/etc/group');
    if (!f) return [];
    return f.content.split('\n').filter(l => l && !l.startsWith('#')).map(l => {
      const p = l.split(':');
      return { name: p[0], pw: p[1], gid: parseInt(p[2], 10), members: (p[3] || '').split(',').filter(Boolean) };
    });
  },
  shadow(fs) {
    const f = this._file(fs, '/etc/shadow');
    if (!f) return [];
    return f.content.split('\n').filter(Boolean).map(l => {
      const p = l.split(':');
      return { name: p[0], hash: p[1], lastchg: p[2], min: p[3], max: p[4], warn: p[5], inactive: p[6], expire: p[7] };
    });
  },
  gshadow(fs) {
    const f = this._file(fs, '/etc/gshadow');
    if (!f) return [];
    return f.content.split('\n').filter(Boolean).map(l => {
      const p = l.split(':');
      return { name: p[0], hash: p[1], admins: p[2] || '', members: p[3] || '' };
    });
  },

  _set(fs, path, text, mode, group) {
    const f = this._file(fs, path);
    if (f) { f.content = text; f.mtime = Date.now(); }
    else fs.writeFile(path, text, { owner: 'root', group: group || 'root', mode: mode || 0o644 });
  },
  writePasswd(fs, list) {
    this._set(fs, '/etc/passwd', list.map(u => [u.name, u.pw === undefined ? 'x' : u.pw, u.uid, u.gid, u.gecos, u.home, u.shell].join(':')).join('\n') + '\n', 0o644);
  },
  writeGroup(fs, list) {
    this._set(fs, '/etc/group', list.map(g => [g.name, g.pw === undefined ? 'x' : g.pw, g.gid, g.members.join(',')].join(':')).join('\n') + '\n', 0o644);
  },
  writeShadow(fs, list) {
    this._set(fs, '/etc/shadow', list.map(s => [s.name, s.hash, s.lastchg, s.min, s.max, s.warn, s.inactive || '', s.expire || '', ''].join(':')).join('\n') + '\n', 0o640, 'shadow');
  },
  writeGshadow(fs, list) {
    this._set(fs, '/etc/gshadow', list.map(g => [g.name, g.hash === undefined ? '!' : g.hash, g.admins || '', g.members || ''].join(':')).join('\n') + '\n', 0o640, 'shadow');
  },

  user(fs, nameOrId) {
    const list = this.passwd(fs);
    if (/^\d+$/.test(String(nameOrId))) { const u = list.find(x => x.uid === parseInt(nameOrId, 10)); if (u) return u; }
    return list.find(x => x.name === nameOrId) || null;
  },
  grp(fs, nameOrId) {
    const list = this.group(fs);
    if (/^\d+$/.test(String(nameOrId))) { const g = list.find(x => x.gid === parseInt(nameOrId, 10)); if (g) return g; }
    return list.find(x => x.name === nameOrId) || null;
  },
  uidOf(fs, name) { const u = this.user(fs, name); return u ? u.uid : null; },
  gidOf(fs, name) { const g = this.grp(fs, name); return g ? g.gid : null; },
  nameOfUid(fs, uid) { const u = this.passwd(fs).find(x => x.uid === uid); return u ? u.name : String(uid); },
  nameOfGid(fs, gid) { const g = this.group(fs).find(x => x.gid === gid); return g ? g.name : String(gid); },

  primaryGroupName(fs, user) {
    const u = this.user(fs, user);
    if (!u) return user;
    return this.nameOfGid(fs, u.gid);
  },
  // all groups of a user, primary first (matches `id -Gn`)
  groupsOf(fs, user) {
    const u = this.user(fs, user);
    const out = [];
    if (u) out.push(this.nameOfGid(fs, u.gid));
    for (const g of this.group(fs)) if (g.members.includes(user) && !out.includes(g.name)) out.push(g.name);
    return out;
  },

  nextUid(fs, system) {
    const used = new Set(this.passwd(fs).map(u => u.uid));
    let id = system ? 100 : 1000;
    const max = system ? 999 : 60000;
    while (used.has(id) && id < max) id++;
    return id;
  },
  nextGid(fs, system) {
    const used = new Set(this.group(fs).map(g => g.gid));
    let id = system ? 100 : 1000;
    const max = system ? 999 : 60000;
    while (used.has(id) && id < max) id++;
    return id;
  },

  /* ----- fake-but-realistic password hashes ($y$ = yescrypt, the Ubuntu 22.04 default) ----- */
  _h53(str, seed) {
    let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
    for (let i = 0; i < str.length; i++) {
      const ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return 4294967296 * (2097151 & h2) + (h1 >>> 0);
  },
  _b64(n, len) {
    const A = './0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
    let out = '';
    for (let i = 0; i < len; i++) out += A[Math.floor(this._h53(String(n) + i, i * 7 + 1) % 64)];
    return out;
  },
  hashPassword(pw, salt) {
    salt = salt || this._b64(Math.random() + Date.now(), 22);
    return '$y$j9T$' + salt + '$' + this._b64(this._h53(salt + '|' + pw, 99), 43);
  },
  verifyHash(pw, hash) {
    const m = /^\$y\$j9T\$([^$]+)\$/.exec(hash || '');
    return !!m && this.hashPassword(pw, m[1]) === hash;
  },
  isLocked(hash) { return !hash || hash.startsWith('!') || hash === '*'; },

  validName(n) { return /^[a-z_][a-z0-9_-]{0,31}\$?$/.test(n); },
  daysSinceEpoch() { return Math.floor(Date.now() / 86400000); },
};

window.Acct = Acct;
