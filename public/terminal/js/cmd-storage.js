/* Storage: disks and partition tables, filesystems that keep their contents between mounts, mount/umount
   with /etc/fstab, df, swap, LVM, and the tools around them (lsblk, blkid, parted, fdisk, mkfs.*, resize2fs, xfs_growfs).
   A filesystem owns a directory tree; mounting plugs that tree into the mount point (hiding what was there)
   and unmounting puts the old contents back — so data survives unmount/remount like on a real disk. */
'use strict';

const MiB = 1048576, GiB = 1073741824, SECT = 512;

const Disks = {
  /* ---------- sizes ---------- */
  parseSize(str, defUnit = 'M') {
    const m = /^([+-]?)(\d+(?:\.\d+)?)\s*([a-zA-Z]*)$/.exec(String(str).trim());
    if (!m) return null;
    const unit = (m[3] || defUnit).toLowerCase();
    const mult = { b: 1, k: 1024, kb: 1000, kib: 1024, m: MiB, mb: 1e6, mib: MiB, g: GiB, gb: 1e9, gib: GiB, t: 1024 * GiB, tb: 1e12, tib: 1024 * GiB, s: SECT }[unit];
    if (mult === undefined) return null;
    return { sign: m[1], bytes: Math.round(parseFloat(m[2]) * mult) };
  },
  human(b) {                              // like coreutils df -h (rounds up, one decimal below 10)
    if (b < 1024) return String(b);
    const u = ['K', 'M', 'G', 'T']; let v = b / 1024, i = 0;
    while (v >= 1024 && i < 3) { v /= 1024; i++; }
    const r = v < 10 ? Math.ceil(v * 10 - 1e-6) / 10 : Math.ceil(v - 1e-6);
    return (v < 10 ? r.toFixed(1) : String(r)) + u[i];
  },
  lsSize(b) {                             // like lsblk
    const u = ['B', 'K', 'M', 'G', 'T']; let v = b, i = 0;
    while (v >= 1024 && i < 4) { v /= 1024; i++; }
    if (Math.abs(v - Math.round(v)) < 0.005) return Math.round(v) + u[i];
    return (v < 100 ? v.toFixed(1) : String(Math.round(v))) + u[i];
  },
  lvmSize(mib) {
    let val = mib, unit = 'm';
    if (mib >= 1024) { val = mib / 1024; unit = 'g'; }
    const r = val.toFixed(2);
    return (parseFloat(r) > val + 0.0001 ? '<' : '') + r + unit;
  },
  hex(n) { return Array.from({ length: n }, () => '0123456789abcdef'[Math.floor(Math.random() * 16)]).join(''); },
  uuid() { const h = this.hex(32); return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`; },

  /* ---------- state ---------- */
  st(shell) {
    if (!shell.sys.disks) {
      const D = (name, sizeB, major, minor, model, parts, table = 'gpt') => ({ name, size: sizeB, major, minor, model, table, id: this.hex(8).toUpperCase(), parts });
      const P = (n, start, end, type, name) => ({ n, start, end, type: type || 'linux', name: name || '' });
      const disks = {
        vda: D('vda', 20 * GiB, 252, 0, 'Virtio Block Device', [P(1, 227328, 41943006, 'linux', ''), P(14, 2048, 10239, 'bios', ''), P(15, 10240, 227327, 'efi', '')]),
        vdb: D('vdb', 5 * GiB, 252, 16, 'Virtio Block Device', [P(1, 2048, 10483711, 'linux', 'data')]),
        vdc: D('vdc', 2 * GiB, 252, 32, 'Virtio Block Device', [P(1, 2048, 4192255, 'linux', 'archive')]),
        sdb: D('sdb', 10 * GiB, 8, 16, 'QEMU HARDDISK', [], null),
        sdc: D('sdc', 4 * GiB, 8, 32, 'QEMU HARDDISK', [], null),
        sdd: D('sdd', 10 * GiB, 8, 48, 'QEMU HARDDISK', [], null),
      };
      const root = () => ({ type: 'dir', children: {}, content: null, target: null, mode: 0o755, owner: 'root', group: 'root', mtime: Date.now(), nlink: 2, ino: 0 });
      const mkfsRec = (type, uuid, label, size) => ({ type, uuid, label, size, root: root() });
      shell.sys.disks = {
        disks,
        fs: {
          '/dev/vda1': mkfsRec('ext4', '3d2c1b0a-8f7e-4d6c-9b5a-4e3f2a1b0c9d', 'cloudimg-rootfs', Math.round(19.9 * GiB)),
          '/dev/vda15': mkfsRec('vfat', '8A1B-4C2D', 'UEFI', 104 * MiB),
          '/dev/vdb1': mkfsRec('ext4', 'b0d31a2c-4e7f-42d8-9c15-6ae30f8b7d24', 'data', 5 * GiB - 4 * MiB),
          '/dev/vdc1': mkfsRec('ext4', 'f4a2c6e8-1b3d-45f7-8a9c-0e2d4b6f8a1c', 'archive', 2 * GiB - 4 * MiB),
        },
        lvm: { pvs: {}, vgs: {} },
        mounts: [],
        swaps: [],
        fstabSig: null,
      };
      const d = shell.sys.disks;
      d.fs['/dev/vdb1'].root.children['report.csv'] = { type: 'file', children: null, content: 'date,total\n2026-11-01,120\n2026-11-02,98\n', target: null, mode: 0o644, owner: 'root', group: 'root', mtime: Date.now(), nlink: 1, ino: 0 };
      d.fs['/dev/vdb1'].root.children['lost+found'] = { ...root(), mode: 0o700 };
      d.fs['/dev/vdc1'].root.children['2025-archive.tar'] = { type: 'file', children: null, content: 'archive placeholder\n', target: null, mode: 0o644, owner: 'root', group: 'root', mtime: Date.now(), nlink: 1, ino: 0 };
      d.fs['/dev/vdc1'].root.children['lost+found'] = { ...root(), mode: 0o700 };
      // the always-mounted base system
      d.mounts.push({ dev: '/dev/vda1', mp: '/', type: 'ext4', opts: 'rw,relatime,discard,errors=remount-ro', base: true });
      d.mounts.push({ dev: '/dev/vda15', mp: '/boot/efi', type: 'vfat', opts: 'rw,relatime,fmask=0077,dmask=0077,codepage=437,iocharset=iso8859-1,shortname=mixed,errors=remount-ro', base: true });
    }
    return shell.sys.disks;
  },

  /* ---------- device resolution ---------- */
  partDev(disk, p) { return `/dev/${disk.name}${p.n}`; },
  partSize(p) { return (p.end - p.start + 1) * SECT; },
  allBlk(shell) {
    const d = this.st(shell); const out = [];
    for (const disk of Object.values(d.disks)) {
      out.push({ path: `/dev/${disk.name}`, kind: 'disk', size: disk.size, disk, major: disk.major, minor: disk.minor });
      for (const p of disk.parts.slice().sort((a, b) => a.n - b.n)) out.push({ path: this.partDev(disk, p), kind: 'part', size: this.partSize(p), disk, part: p, major: disk.major, minor: disk.minor + p.n });
    }
    for (const [vg, v] of Object.entries(d.lvm.vgs)) for (const [lv, l] of Object.entries(v.lvs)) out.push({ path: `/dev/mapper/${vg}-${lv}`, alias: `/dev/${vg}/${lv}`, kind: 'lv', size: l.ext * v.pe, vg, lv, lvr: l, major: 253, minor: l.minor });
    return out;
  },
  blk(shell, spec) {
    if (!spec) return null;
    const d = this.st(shell);
    let path = spec;
    const by = /^(UUID|LABEL|PARTUUID|PARTLABEL)=(.+)$/.exec(spec);
    const bi = /^\/dev\/disk\/by-(uuid|label)\/(.+)$/.exec(spec);
    if (by || bi) {
      const key = (by ? by[1] : bi[1]).toUpperCase(), val = by ? by[2].replace(/^"|"$/g, '') : bi[2];
      const hit = Object.entries(d.fs).find(([, f]) => (key === 'UUID' && f.uuid === val) || (key === 'LABEL' && f.label === val));
      if (key === 'PARTLABEL') { const b = this.allBlk(shell).find(x => x.part && x.part.name === val); return b || null; }
      if (!hit) return null; path = hit[0];
    }
    return this.allBlk(shell).find(b => b.path === path || b.alias === path) || (path.startsWith('/dev/dm-') ? null : null);
  },
  fsOf(shell, blk) { return blk ? this.st(shell).fs[blk.path] || null : null; },
  mountOfDev(shell, blk) { return this.st(shell).mounts.find(m => m.dev === blk.path) || null; },
  inUse(shell, blk) {
    const d = this.st(shell);
    if (d.mounts.some(m => m.dev === blk.path)) return 'mounted';
    if (d.swaps.some(s => s.dev === blk.path)) return 'swap';
    if (d.lvm.pvs[blk.path] && d.lvm.pvs[blk.path].vg) return 'lvm';
    return null;
  },

  /* ---------- /dev nodes and /proc files ---------- */
  syncDevNodes(shell) {
    const fs = shell.fs;
    if (!fs.lookup('/dev')) return;
    const d = this.st(shell);
    const want = new Map();
    for (const b of this.allBlk(shell)) if (b.kind !== 'lv') want.set(b.path, b);
    // remove stale partition nodes of managed disks
    const dev = fs.lookup('/dev');
    for (const [n, nd] of Object.entries(dev.children)) if (/^(sd|vd|nvme)[a-z0-9]*$/.test(n) && !want.has('/dev/' + n)) delete dev.children[n];
    for (const [p, b] of want) {
      const n = p.slice(5);
      if (!dev.children[n]) { const nd = fs.writeFile(p, '', { owner: 'root', group: 'disk', mode: 0o660 }); nd.dev = { t: 'b', major: b.major, minor: b.minor }; }
    }
    // loop devices of the snaps
    for (let i = 0; i < 3; i++) if (!dev.children['loop' + i]) { const nd = fs.writeFile('/dev/loop' + i, '', { owner: 'root', group: 'disk', mode: 0o660 }); nd.dev = { t: 'b', major: 7, minor: i }; }
    // LVM nodes: /dev/mapper/vg-lv and /dev/vg/lv (symlinks to /dev/dm-N)
    for (const [k, c] of Object.entries(dev.children)) if (/^dm-\d+$/.test(k)) delete dev.children[k];
    if (dev.children.mapper) { for (const [k, c] of Object.entries(dev.children.mapper.children)) if (k !== 'control') delete dev.children.mapper.children[k]; }
    for (const [k, c] of Object.entries(dev.children)) if (c.type === 'dir' && d.lvm.vgs[k] === undefined && c.isVg) delete dev.children[k];
    if (!dev.children.mapper) fs.mkdir('/dev/mapper', { owner: 'root', group: 'root', mode: 0o755 });
    let dm = 0;
    for (const [vg, v] of Object.entries(d.lvm.vgs)) {
      if (!dev.children[vg]) { const dn = fs.mkdir('/dev/' + vg, { owner: 'root', group: 'root', mode: 0o755 }); dn.isVg = true; }
      dev.children[vg].children = {};
      for (const [lv, l] of Object.entries(v.lvs)) {
        l.minor = dm;
        const nd = fs.writeFile(`/dev/dm-${dm}`, '', { owner: 'root', group: 'disk', mode: 0o660 }); nd.dev = { t: 'b', major: 253, minor: dm };
        fs.symlink(`/dev/mapper/${vg}-${lv}`, `../dm-${dm}`, { owner: 'root', group: 'root', mode: 0o777 });
        fs.symlink(`/dev/${vg}/${lv}`, `../dm-${dm}`, { owner: 'root', group: 'root', mode: 0o777 });
        dm++;
      }
    }
    // /dev/disk/by-uuid and by-label
    for (const k of ['by-uuid', 'by-label']) { fs.remove('/dev/disk/' + k); }
    if (!fs.lookup('/dev/disk')) fs.mkdir('/dev/disk', { owner: 'root', group: 'root', mode: 0o755 });
    fs.mkdir('/dev/disk/by-uuid', { owner: 'root', group: 'root', mode: 0o755 }); fs.mkdir('/dev/disk/by-label', { owner: 'root', group: 'root', mode: 0o755 });
    for (const [path, f] of Object.entries(d.fs)) {
      const blk = this.allBlk(shell).find(b => b.path === path); if (!blk) continue;
      const tgt = blk.kind === 'lv' ? `../../dm-${blk.lvr.minor}` : `../../${path.slice(5)}`;
      fs.symlink(`/dev/disk/by-uuid/${f.uuid}`, tgt, { owner: 'root', group: 'root', mode: 0o777 });
      if (f.label) fs.symlink(`/dev/disk/by-label/${f.label}`, tgt, { owner: 'root', group: 'root', mode: 0o777 });
    }
  },
  syncProc(shell) {
    const fs = shell.fs; const d = this.st(shell);
    const w = (p, t) => { const n = fs.lookup(p); if (n && n.type === 'file') n.content = t; else if (fs.lookup('/proc')) fs.writeFile(p, t, { owner: 'root', group: 'root', mode: 0o444 }); };
    w('/proc/mounts', this.mountLines(shell).join('\n') + '\n');
    w('/proc/swaps', 'Filename\t\t\t\tType\t\tSize\t\tUsed\t\tPriority\n' + d.swaps.map(s => `${s.dev.padEnd(39)} ${s.type.padEnd(15)} ${String(Math.round(s.size / 1024)).padEnd(15)} ${String(Math.round(s.used / 1024)).padEnd(15)} ${s.prio}`).join('\n') + (d.swaps.length ? '\n' : ''));
    w('/proc/partitions', 'major minor  #blocks  name\n\n' + this.allBlk(shell).filter(b => b.kind !== 'lv' || true).map(b => `${String(b.major).padStart(4)} ${String(b.minor).padStart(7)} ${String(Math.round(b.size / 1024)).padStart(10)} ${b.path.replace(/^\/dev\/(mapper\/)?/, '')}`).join('\n') + '\n');
    const total = 3938 * 1024, swapT = d.swaps.reduce((a, s) => a + s.size, 0) / 1024;
    const mi = fs.lookup('/proc/meminfo');
    if (mi && mi.type === 'file') mi.content = mi.content.replace(/SwapTotal:.*\n/, `SwapTotal:     ${String(Math.round(swapT)).padStart(8)} kB\n`).replace(/SwapFree:.*\n/, `SwapFree:      ${String(Math.round(swapT - d.swaps.reduce((a, s) => a + s.used, 0) / 1024)).padStart(8)} kB\n`);
    void total;
  },
  swapInfo(shell) { const d = this.st(shell); return { total: d.swaps.reduce((a, s) => a + s.size, 0), used: d.swaps.reduce((a, s) => a + s.used, 0) }; },

  /* ---------- filesystem usage ---------- */
  treeBytes(node) { if (!node) return 0; if (node.type === 'file') return node.vsize !== undefined ? node.vsize : (node.content || '').length; if (node.type !== 'dir') return 0; let t = 0; for (const c of Object.values(node.children || {})) t += this.treeBytes(c); return t; },
  usage(shell, fsRec, mount) {
    const size = fsRec.size;
    const overhead = fsRec.type === 'ext4' ? Math.min(512 * MiB, Math.max(8 * MiB, size * 0.0025)) + 16384 + (fsRec.type === 'ext4' ? size * 0.0004 : 0) : fsRec.type === 'xfs' ? Math.max(64 * MiB, size * 0.0108) : fsRec.type === 'vfat' ? 0 : 4 * MiB;
    const data = this.treeBytes(mount ? mount.fsRoot || fsRec.root : fsRec.root);
    const used = Math.min(size, Math.round(overhead + data));
    const reserved = fsRec.type === 'ext4' ? size * 0.05 : 0;
    return { size, used, avail: Math.max(0, Math.round(size - used - reserved)) };
  },
  baseUsage(mp) { const m = { '/': [Math.round(19.5 * GiB), Math.round(2.4 * GiB)], '/boot/efi': [104 * MiB, 6 * MiB] }[mp]; return m || [GiB, 0]; },

  /* ---------- mounts ---------- */
  staticMounts(shell) {
    return [
      ['sysfs', '/sys', 'sysfs', 'rw,nosuid,nodev,noexec,relatime'], ['proc', '/proc', 'proc', 'rw,nosuid,nodev,noexec,relatime'], ['udev', '/dev', 'devtmpfs', 'rw,nosuid,relatime,size=1957048k,nr_inodes=489262,mode=755,inode64'],
      ['devpts', '/dev/pts', 'devpts', 'rw,nosuid,noexec,relatime,gid=5,mode=620,ptmxmode=000'], ['tmpfs', '/run', 'tmpfs', 'rw,nosuid,nodev,noexec,relatime,size=402864k,mode=755,inode64'],
    ];
  },
  mountLines(shell) {
    const d = this.st(shell);
    const lines = [];
    const root = d.mounts.find(m => m.mp === '/');
    for (const [a, mp, t, o] of this.staticMounts(shell)) lines.push(`${a} ${mp} ${t} ${o} 0 0`);
    if (root) lines.splice(0, 0, `${root.dev} / ${root.type} ${root.opts} 0 0`);
    lines.push('tmpfs /dev/shm tmpfs rw,nosuid,nodev,inode64 0 0', 'tmpfs /run/lock tmpfs rw,nosuid,nodev,noexec,relatime,size=5120k,inode64 0 0');
    for (let i = 0; i < 3; i++) lines.push(`/dev/loop${i} /snap/${['core20/2318', 'lxd/28463', 'snapd/21759'][i]} squashfs ro,nodev,relatime,errors=continue 0 0`);
    for (const m of d.mounts) if (m.mp !== '/') lines.push(`${m.dev} ${m.mp} ${m.type} ${m.opts} 0 0`);
    lines.push('tmpfs /run/user/1000 tmpfs rw,nosuid,nodev,relatime,size=402860k,nr_inodes=100715,mode=700,uid=1000,gid=1000,inode64 0 0');
    return lines;
  },
  // which mount contains an absolute path (longest prefix)
  mountFor(shell, abs) {
    const d = this.st(shell); let best = null;
    for (const m of d.mounts) if (abs === m.mp || abs.startsWith(m.mp === '/' ? '/' : m.mp + '/')) if (!best || m.mp.length > best.mp.length) best = m;
    return best;
  },
  doMount(shell, o) {         // o: { dev (blk path or remote spec), mp, type, opts, fsRec, root (dir node to plug in) }
    const fs = shell.fs; const d = this.st(shell);
    const node = fs.lookup(o.mp);
    const rec = { dev: o.dev, mp: o.mp, type: o.type, opts: o.opts, node, hidden: node.children, hiddenMeta: { mode: node.mode, owner: node.owner, group: node.group }, fsRoot: o.root };
    node.children = o.root.children;
    node.mode = o.root.mode; node.owner = o.root.owner; node.group = o.root.group;
    d.mounts.push(rec);
    this.syncProc(shell);
    return rec;
  },
  doUmount(shell, rec) {
    const d = this.st(shell);
    rec.fsRoot.mode = rec.node.mode; rec.fsRoot.owner = rec.node.owner; rec.fsRoot.group = rec.node.group;
    rec.node.children = rec.hidden;
    rec.node.mode = rec.hiddenMeta.mode; rec.node.owner = rec.hiddenMeta.owner; rec.node.group = rec.hiddenMeta.group;
    d.mounts.splice(d.mounts.indexOf(rec), 1);
    this.syncProc(shell);
  },

  /* ---------- fstab ---------- */
  fstab(shell) {
    const f = shell.fs.lookup('/etc/fstab');
    const rows = [];
    if (!f || f.type !== 'file') return rows;
    f.content.split('\n').forEach((l, i) => {
      const t = l.trim();
      if (!t || t[0] === '#') return;
      const c = t.split(/\s+/);
      if (c.length < 4) { rows.push({ bad: true, line: i + 1, raw: t }); return; }
      rows.push({ spec: c[0], mp: c[1], type: c[2], opts: c[3], dump: c[4] || '0', pass: c[5] || '0', line: i + 1 });
    });
    return rows;
  },
};
window.Disks = Disks;

/* block devices show up as b-type files */
(function () {
  const ms = VFS.prototype.modeString;
  VFS.prototype.modeString = function (node) {
    const s = ms.call(this, node);
    if (node.dev) return node.dev.t + s.slice(1);
    return s;
  };
})();

window.SYS_INIT.push(function seedStorage(shell) {
  Disks.st(shell);
  // the base machine knows /etc/fstab at boot: systemd compares against it later (the "fstab modified" hint)
  const f = shell.fs.lookup('/etc/fstab');
  Disks.st(shell).fstabSig = f ? f.content : '';
  Disks.syncDevNodes(shell);
  Disks.syncProc(shell);
  shell.fs.autoHook = (p) => Disks.autoTrigger(shell, p);
});
window.FS_SEEDS = window.FS_SEEDS || [];
window.FS_SEEDS.push(function seedFstab(fs, mk, mkfile) {
  mkfile('/etc/fstab', '# /etc/fstab: static file system information.\n#\n# Use \'blkid\' to print the universally unique identifier for a\n# device; this may be used with UUID= as a more robust way to name devices\n# that works even if disks are added and removed. See fstab(5).\n#\n# <file system> <mount point>   <type>  <options>       <dump>  <pass>\nLABEL=cloudimg-rootfs\t/\t ext4\tdiscard,errors=remount-ro\t0 1\nLABEL=UEFI\t/boot/efi\tvfat\tumask=0077\t0 1\n', { mode: 0o644 });
  mk('/mnt'); mk('/media');
});
