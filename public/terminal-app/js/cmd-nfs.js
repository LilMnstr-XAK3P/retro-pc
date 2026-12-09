/* Network file systems: the other machines of the lab (servera, serverb) and what they export over NFS,
   mount -t nfs, showmount, and the autofs service (mount a share the first time somebody opens it). */
'use strict';

/* The lab's neighbours. Topic 7 (networking) uses the same table for ping, ssh and name resolution. */
window.REMOTE_HOSTS = window.REMOTE_HOSTS || {
  // `services`: the ports this host answers on (used by ping/ssh/nmap/python-socket/curl). Port 22 also
  // respects the `sshDown` flag that Topic 7 toggles; the other services only respect `down`.
  servera: { ip: '192.168.50.10', fqdn: 'servera.lab.example.com', exports: {},
    services: {
      22: { name: 'ssh', banner: 'SSH-2.0-OpenSSH_8.9p1 Ubuntu-3ubuntu0.7\r\n' },
      21: { name: 'ftp', banner: '220 (vsFTPd 3.0.3)\r\n', users: { invadm: 'Summer2019!' } },
      3306: { name: 'mysql', banner: '5.7.42-0ubuntu0.18.04.1\u0000' },
    } },
  serverb: { ip: '192.168.50.11', fqdn: 'serverb.lab.example.com', exports: { '/shares/public': { clients: '*', opts: 'rw,sync,no_subtree_check' }, '/shares': { clients: '*', opts: 'rw,sync,no_subtree_check' }, '/shares/private': { clients: '192.168.60.0/24', opts: 'rw' } },
    services: { 22: { name: 'ssh', banner: 'SSH-2.0-OpenSSH_8.9p1 Ubuntu-3ubuntu0.7\r\n' } } },
};

(function () {
  const D = Disks;
  const dirNode = (extra = {}) => ({ type: 'dir', children: {}, content: null, target: null, mode: 0o755, owner: 'root', group: 'root', mtime: Date.now(), nlink: 2, ino: 0, ...extra });
  const fileNode = (content, extra = {}) => ({ type: 'file', children: null, content, target: null, mode: 0o644, owner: 'root', group: 'root', mtime: Date.now(), nlink: 1, ino: 0, ...extra });

  // the server-side trees, created once per machine so changes made through NFS persist
  D.remoteTree = function (shell, host, path) {
    const r = shell.sys.remote || (shell.sys.remote = {});
    if (!r[host]) {
      const pub = dirNode({ mode: 0o777, owner: 'nobody', group: 'nogroup' });
      pub.children['README.txt'] = fileNode('Public share on serverb. Everyone may read and write here.\n', { owner: 'nobody', group: 'nogroup', mode: 0o666 });
      pub.children['welcome.txt'] = fileNode('Welcome to serverb!\n', { owner: 'nobody', group: 'nogroup' });
      const priv = dirNode({ mode: 0o700 });
      const shares = dirNode();
      shares.children.public = pub; shares.children.private = priv;
      r[host] = { '/shares': shares, '/shares/public': pub, '/shares/private': priv };
    }
    return r[host][path] || null;
  };
  D.resolveHost = function (shell, name) {
    const hosts = shell.fs.lookup('/etc/hosts');
    if (hosts && hosts.type === 'file') for (const l of hosts.content.split('\n')) { const w = l.replace(/#.*/, '').trim().split(/\s+/); if (w.length > 1 && w.slice(1).includes(name)) return w[0]; }
    if (shell.sys.dnsDown) return null;
    const short = name.replace(/\.lab\.example\.com$/, '');
    if (window.REMOTE_HOSTS[short]) return window.REMOTE_HOSTS[short].ip;
    return null;
  };
  D.remoteUsage = (shell, m) => ({ size: 8 * GiB, used: Math.round(1.2 * GiB + D.treeBytes(m.fsRoot)), avail: Math.round(6.8 * GiB - D.treeBytes(m.fsRoot)) });

  /* ----- mount -t nfs host:/path /mnt/point ----- */
  D.mountNet = async function (ctx, spec, mpAbs, type, optStr) {
    const sh = ctx.shell, fs = sh.fs;
    if (!/^[\w.-]+:\//.test(spec) || (type && !/^nfs4?$/.test(type) && type !== 'auto')) {
      if (/^\/\//.test(spec) || type === 'cifs') { ctx.err(`mount: ${mpAbs}: bad option; for several filesystems (e.g. nfs, cifs) you might need a /sbin/mount.<type> helper program.\n`); return 32; }
      ctx.err(`mount: ${mpAbs}: wrong fs type, bad option, bad superblock on ${spec}, missing codepage or helper program, or other error.\n`); return 32;
    }
    if (!Pkg.installed(sh, 'nfs-common')) { ctx.err(`mount: ${mpAbs}: bad option; for several filesystems (e.g. nfs, cifs) you might need a /sbin/mount.<type> helper program.\n`); return 32; }
    const [host, path] = [spec.slice(0, spec.indexOf(':')), spec.slice(spec.indexOf(':') + 1)];
    const node = fs.lookup(mpAbs);
    if (!node) { ctx.err(`mount.nfs: mount point ${mpAbs} does not exist\n`); return 32; }
    if (node.type !== 'dir') { ctx.err(`mount.nfs: mount point ${mpAbs} is not a directory\n`); return 32; }
    const ip = D.resolveHost(sh, host);
    if (!ip) { ctx.err(`mount.nfs: Failed to resolve server ${host}: Name or service not known\n`); return 32; }
    const rh = window.REMOTE_HOSTS[host.replace(/\.lab\.example\.com$/, '')] || Object.values(window.REMOTE_HOSTS).find(h => h.ip === ip);
    if (!rh) { ctx.err(`mount.nfs: Connection timed out\n`); return 32; }
    if (rh.down) { ctx.err('mount.nfs: Connection timed out\n'); return 32; }
    const exp = rh.exports[path];
    if (!exp) { ctx.err(`mount.nfs: access denied by server while mounting ${spec}\n`); return 32; }
    if (D.st(sh).mounts.some(m => m.dev === spec && m.mp === mpAbs)) { ctx.err(`mount: ${mpAbs}: ${spec} already mounted on ${mpAbs}.\n`); return 32; }
    const tree = D.remoteTree(sh, host.replace(/\.lab\.example\.com$/, ''), path);
    const opts = defaultNfsOpts(ip, optStr);
    const m = D.doMount(sh, { dev: spec, mp: mpAbs, type: 'nfs4', opts, root: tree });
    m.remote = true;
    return 0;
  };
  const defaultNfsOpts = (ip, optStr) => {
    let o = 'rw,relatime,vers=4.2,rsize=1048576,wsize=1048576,namlen=255,hard,proto=tcp,timeo=600,retrans=2,sec=sys,clientaddr=10.0.2.100,local_lock=none,addr=' + ip;
    const user = (optStr || '').split(',').filter(x => x && x !== 'defaults');
    if (user.includes('ro')) o = o.replace(/^rw/, 'ro');
    return o;
  };
  register('showmount', async (ctx, args) => {
    const sh = ctx.shell;
    if (!Pkg.installed(sh, 'nfs-common')) { ctx.err("Command 'showmount' not found, but can be installed with:\n\nsudo apt install nfs-common\n"); return 127; }
    const host = args.filter(a => !a.startsWith('-')).pop();
    if (!host) { ctx.err('Usage: showmount [-adehv]\n\t    [--all] [--directories] [--exports]\n\t    [--help] [--version] [host]\n'); return 1; }
    const ip = D.resolveHost(sh, host);
    if (!ip) { ctx.err(`clnt_create: RPC: Unknown host\n`); return 1; }
    const rh = window.REMOTE_HOSTS[host.replace(/\.lab\.example\.com$/, '')] || Object.values(window.REMOTE_HOSTS).find(h => h.ip === ip);
    if (!rh || !Object.keys(rh.exports).length) { ctx.err(`clnt_create: RPC: Program not registered\n`); return 1; }
    if (args.includes('-e') || args.includes('--exports')) { ctx.out(`Export list for ${host}:\n` + Object.entries(rh.exports).map(([p, e]) => `${p.padEnd(24)} ${e.clients}`).join('\n') + '\n'); return 0; }
    ctx.out(`Hosts on ${host}:\n`);
    return 0;
  }, 'showmount - show information about an NFS server\n\nUsage: showmount -e HOST     list what HOST exports (needs the nfs-common package)');

  /* ===================== autofs ===================== */
  D.autofsMaps = function (shell) {
    const fs = shell.fs; const maps = [];
    const readMaster = (text) => { for (const raw of text.split('\n')) { const l = raw.replace(/#.*/, '').trim(); if (!l || l.startsWith('+')) continue; const w = l.split(/\s+/); if (w.length >= 2 && w[0].startsWith('/')) maps.push({ base: w[0], file: w[1].replace(/^file:/, ''), opts: w.slice(2).join(' ') }); } };
    const m = fs.lookup('/etc/auto.master'); if (m && m.type === 'file') readMaster(m.content);
    const dir = fs.lookup('/etc/auto.master.d');
    if (dir && dir.type === 'dir') for (const [n, nd] of Object.entries(dir.children).sort()) if (/\.autofs$/.test(n) && nd.type === 'file') readMaster(nd.content);
    for (const mp of maps) {
      mp.entries = [];
      const mf = fs.lookup(mp.file);
      if (mf && mf.type === 'file') for (const raw of mf.content.split('\n')) { const l = raw.replace(/#.*/, '').trim(); if (!l) continue; const w = l.split(/\s+/); if (w.length < 2) continue; let opts = '', loc = w[1]; if (w[1].startsWith('-')) { opts = w[1].slice(1); loc = w.slice(2).join(' '); } mp.entries.push({ key: w[0], opts, loc }); }
    }
    return maps;
  };
  D.autofsActive = (shell) => Systemd.rt(shell, 'autofs.service').active === 'active';
  D.autofsStart = function (shell) {
    const d = D.st(shell);
    D.autofsStop(shell);
    for (const mp of D.autofsMaps(shell)) {
      if (!shell.fs.lookup(mp.base)) { let cur = ''; for (const p of mp.base.split('/').filter(Boolean)) { cur += '/' + p; if (!shell.fs.lookup(cur)) shell.fs.mkdir(cur, { owner: 'root', group: 'root', mode: 0o755 }); } }
      const node = shell.fs.lookup(mp.base);
      const rec = D.doMount(shell, { dev: mp.file, mp: mp.base, type: 'autofs', opts: `rw,relatime,fd=${6 + d.mounts.length},pgrp=${Systemd.rt(shell, 'autofs.service').mainPid || 1200},timeout=300,minproto=5,maxproto=5,indirect,pipe_ino=${20000 + d.mounts.length}`, root: { ...node, children: node.children, mode: node.mode, owner: node.owner, group: node.group } });
      rec.auto = true; rec.autoMap = mp;
      Systemd.log(shell, 'autofs.service', `mounted indirect on ${mp.base} with timeout 300, freq 75 seconds`, { ident: 'automount', pid: Systemd.rt(shell, 'autofs.service').mainPid });
    }
  };
  D.autofsStop = function (shell) {
    const d = D.st(shell);
    for (const m of [...d.mounts].reverse()) if (m.auto || (m.autoParent)) { try { D.doUmount(shell, m); } catch (e) { /* already gone */ } }
  };
  D.autofsReload = (shell) => { D.autofsStart(shell); };
  D.autoTrigger = function (shell, abs) {
    const fs = shell.fs; const d = shell.sys.disks; if (!d || fs._inAuto) return;
    if (!d.mounts.some(m => m.auto)) return;
    for (const base of d.mounts.filter(m => m.auto)) {
      if (!abs.startsWith(base.mp + '/')) continue;
      const key = abs.slice(base.mp.length + 1).split('/')[0];
      const mp = base.autoMap; if (!mp) continue;
      const ent = mp.entries.find(e => e.key === key || e.key === '*');
      if (!ent) continue;
      const mpPath = base.mp + '/' + key;
      if (d.mounts.some(m => m.mp === mpPath)) continue;
      fs._inAuto = true;
      try {
        if (!Pkg.installed(shell, 'nfs-common')) return;
        const loc = ent.loc.replace(/&/g, key); const idx = loc.indexOf(':');
        if (idx < 0) return;
        const host = loc.slice(0, idx), path = loc.slice(idx + 1);
        const ip = D.resolveHost(shell, host); const rh = window.REMOTE_HOSTS[host.replace(/\.lab\.example\.com$/, '')];
        const tree = ip && rh && rh.exports[path] ? D.remoteTree(shell, host.replace(/\.lab\.example\.com$/, ''), path) : null;
        if (!tree) return;
        if (!fs.lookup(mpPath)) fs.mkdir(mpPath, { owner: 'root', group: 'root', mode: 0o755 });
        const m = D.doMount(shell, { dev: loc, mp: mpPath, type: 'nfs4', opts: defaultNfsOpts(ip, ent.opts), root: tree });
        m.remote = true; m.autoParent = true;
        Systemd.log(shell, 'autofs.service', `mounted ${mpPath}`, { ident: 'automount' });
      } finally { fs._inAuto = false; }
    }
  };
})();

/* the autofs service starts and stops the automount maps */
(function () {
  const v = window.SYSTEMD_VENDOR.find(x => x.name === 'autofs.service');
  if (v) { v.daemon.onStart = (shell) => Disks.autofsStart(shell); v.daemon.onStop = (shell) => Disks.autofsStop(shell); v.daemon.hupLog = 're-reading maps'; v.daemon.onHup = (shell) => Disks.autofsReload(shell); }
  const p = window.PKGS.find(x => x.name === 'autofs');
  if (p) { p.files = ['/etc/auto.master', '/etc/auto.misc', '/etc/autofs.conf']; p.conf = ['/etc/auto.master', '/etc/auto.misc', '/etc/autofs.conf']; p.post = (shell) => { if (!shell.fs.lookup('/etc/auto.master.d')) shell.fs.mkdir('/etc/auto.master.d', { owner: 'root', group: 'root', mode: 0o755 }); const m = shell.fs.lookup('/etc/auto.master'); if (m) m.content = '#\n# Sample auto.master file\n# This is a "master" automounter map and it has the following format:\n# mount-point [map-type[,format]:]map [options]\n#\n+dir:/etc/auto.master.d\n+auto.master\n'; }; }
  const nfs = window.PKGS.find(x => x.name === 'nfs-common'); if (nfs) nfs.bins = ['showmount', 'mount.nfs', 'umount.nfs', 'nfsstat'];
  for (const n of ['lvm2', 'xfsprogs']) { const q = window.PKGS.find(x => x.name === n); if (q) q.base = true; }
})();
