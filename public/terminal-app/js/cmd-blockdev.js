/* Storage commands: lsblk blkid parted fdisk mkfs.* mkswap swapon swapoff wipefs partprobe
   mount umount findmnt df fsck resize2fs xfs_growfs + LVM (pv/vg/lv). Uses the model in cmd-storage.js. */
'use strict';

(function () {
  const D = Disks;
  const root = (ctx) => ctx.user === 'root';
  const pad = (s, n) => String(s).padEnd(n);
  const lpad = (s, n) => String(s).padStart(n);
  const FS_TYPES = ['ext2', 'ext3', 'ext4', 'xfs', 'vfat', 'btrfs', 'swap', 'iso9660', 'nfs', 'nfs4', 'tmpfs'];
  const defaultOpts = (type) => ({ ext4: 'rw,relatime', ext3: 'rw,relatime', ext2: 'rw,relatime', xfs: 'rw,relatime,attr2,inode64,logbufs=8,logbsize=32k,noquota', vfat: 'rw,relatime,fmask=0022,dmask=0022,codepage=437,iocharset=iso8859-1,shortname=mixed,errors=remount-ro', btrfs: 'rw,relatime,space_cache=v2,subvolid=5,subvol=/', tmpfs: 'rw,relatime', nfs: 'rw,relatime,vers=3,rsize=1048576,wsize=1048576,namlen=255,hard,proto=tcp,timeo=600,retrans=2,sec=sys', nfs4: 'rw,relatime,vers=4.2,rsize=1048576,wsize=1048576,namlen=255,hard,proto=tcp,timeo=600,retrans=2,sec=sys' }[type] || 'rw,relatime');

  // interactive tools read answers from a pipe (printf 'n\n\n\n+1G\nw\n' | sudo fdisk /dev/sdb) or from the keyboard
  const reader = (ctx) => {
    const piped = ctx.stdin ? ctx.stdin.split('\n') : null;
    if (piped && piped[piped.length - 1] === '') piped.pop();
    return async (prompt) => { if (piped) { ctx.out(prompt); return piped.length ? piped.shift() : null; } return ctx.term.readLine(prompt); };
  };
  const sectorsOf = (disk) => disk.size / SECT;
  const lastUsable = (disk) => (disk.table === 'gpt' ? sectorsOf(disk) - 34 : sectorsOf(disk) - 1);
  const partuuid = (disk, p) => `${disk.id.toLowerCase()}-${String(p.n).padStart(2, '0')}`;
  const TYPE_NAME = { linux: 'Linux filesystem', swap: 'Linux swap', lvm: 'Linux LVM', efi: 'EFI System', bios: 'BIOS boot', raid: 'Linux RAID' };
  const parseDevArg = (ctx, arg) => D.blk(ctx.shell, arg);
  const nodeBlk = (ctx, arg) => { const b = D.blk(ctx.shell, arg); return b; };
  const lsRows = (sh) => {
    const d = D.st(sh);
    const rows = [];
    for (let i = 0; i < 3; i++) rows.push({ name: 'loop' + i, major: 7, minor: i, rm: 0, size: [66486272, 48586752, 44331008][i], ro: 1, type: 'loop', mp: ['/snap/core20/2318', '/snap/lxd/28463', '/snap/snapd/21759'][i], fstype: 'squashfs', depth: 0, loop: true, uuid: '', label: '' });
    const disks = Object.values(d.disks).sort((a, b) => a.major - b.major || a.minor - b.minor);
    for (const disk of disks) {
      rows.push({ name: disk.name, path: `/dev/${disk.name}`, major: disk.major, minor: disk.minor, rm: 0, size: disk.size, ro: 0, type: 'disk', mp: '', fstype: '', depth: 0, disk, pttype: disk.table || '' });
      const parts = disk.parts.slice().sort((a, b) => a.n - b.n);
      parts.forEach((p, idx) => {
        const path = D.partDev(disk, p); const fsr = d.fs[path]; const m = d.mounts.find(x => x.dev === path);
        const sw = d.swaps.find(s => s.dev === path);
        rows.push({ name: `${disk.name}${p.n}`, path, major: disk.major, minor: disk.minor + p.n, rm: 0, size: D.partSize(p), ro: 0, type: 'part', mp: m ? m.mp : (sw ? '[SWAP]' : ''), fstype: fsr ? fsr.type : (d.lvm.pvs[path] ? 'LVM2_member' : ''), uuid: fsr ? fsr.uuid : (d.lvm.pvs[path] ? d.lvm.pvs[path].uuid : ''), label: fsr ? fsr.label || '' : '', depth: 1, last: idx === parts.length - 1, part: p, disk, fsr, partlabel: p.name, partuuid: partuuid(disk, p) });
        // LVs living on this PV
        const pv = d.lvm.pvs[path];
        if (pv && pv.vg && d.lvm.vgs[pv.vg]) for (const [lv, l] of Object.entries(d.lvm.vgs[pv.vg].lvs)) {
          const mp = `/dev/mapper/${pv.vg}-${lv}`; const fsr2 = d.fs[mp]; const m2 = d.mounts.find(x => x.dev === mp);
          rows.push({ name: `${pv.vg}-${lv}`, path: mp, major: 253, minor: l.minor, rm: 0, size: l.ext * d.lvm.vgs[pv.vg].pe, ro: 0, type: 'lvm', mp: m2 ? m2.mp : '', fstype: fsr2 ? fsr2.type : '', uuid: fsr2 ? fsr2.uuid : '', label: fsr2 ? fsr2.label || '' : '', depth: 2, parentLast: idx === parts.length - 1, fsr: fsr2 });
        }
      });
    }
    return rows;
  };

  /* ================= lsblk ================= */
  register('lsblk', async (ctx, args) => {
    const sh = ctx.shell; const d = D.st(sh);
    const f = new Set(); let cols = null; const devs = [];
    for (let i = 0; i < args.length; i++) { const a = args[i]; if (a === '-o' || a === '--output') cols = args[++i].split(','); else if (a.startsWith('--output=')) cols = a.slice(9).split(','); else if (a.startsWith('-') && a.length > 1) for (const c of a.slice(1)) f.add(c); else devs.push(a); }
    let rows = lsRows(sh);
    if (devs.length) { const want = devs.map(x => nodeBlk(ctx, x)); if (want.some(w => !w)) { ctx.err(`lsblk: ${devs[want.findIndex(w => !w)]}: not a block device\n`); return 32; } const names = new Set(want.map(w => w.path.replace(/^\/dev\//, '').replace('mapper/', ''))); rows = rows.filter(r => names.has(r.name) || names.has(r.name.replace('-', '/'))); }
    if (f.has('d')) rows = rows.filter(r => r.depth === 0);
    if (!devs.length) rows = rows.filter(r => !r.loop || true);
    if (f.has('f')) cols = cols || ['NAME', 'FSTYPE', 'FSVER', 'LABEL', 'UUID', 'FSAVAIL', 'FSUSE%', 'MOUNTPOINTS'];
    cols = cols || ['NAME', 'MAJ:MIN', 'RM', 'SIZE', 'RO', 'TYPE', 'MOUNTPOINTS'];
    const list = f.has('l') || f.has('r');
    const prefix = (r, i) => {
      if (list || r.depth === 0) return '';
      // tree glyphs: last sibling at depth 1 uses └─, others ├─; LVs nest under their partition
      if (r.depth === 1) return r.last ? '└─' : '├─';
      return (r.parentLast ? '  ' : '│ ') + '└─';
    };
    const val = (r, col) => {
      const fsr = r.fsr, m = r.mp && r.mp[0] === '/' ? d.mounts.find(x => x.mp === r.mp) : null;
      switch (col) {
        case 'NAME': return (f.has('p') && r.path ? r.path : r.name);
        case 'MAJ:MIN': return `${r.major}:${r.minor}`;
        case 'RM': return String(r.rm); case 'RO': return String(r.ro);
        case 'SIZE': return f.has('b') ? String(r.size) : D.lsSize(r.size);
        case 'TYPE': return r.type;
        case 'MOUNTPOINT': case 'MOUNTPOINTS': return r.mp || '';
        case 'FSTYPE': return r.fstype || ''; case 'FSVER': return r.fstype === 'ext4' ? '1.0' : r.fstype === 'xfs' ? '' : r.fstype === 'vfat' ? 'FAT32' : r.fstype === 'swap' ? '1' : '';
        case 'LABEL': return r.label || ''; case 'UUID': return r.uuid || '';
        case 'FSAVAIL': { if (!m || !fsr) return ''; return D.human(D.usage(sh, fsr, m).avail); }
        case 'FSUSE%': { if (!m || !fsr) return ''; const u = D.usage(sh, fsr, m); return Math.ceil(u.used / (u.size - 0) * 100) + '%'; }
        case 'PARTLABEL': return r.partlabel || ''; case 'PARTUUID': return r.partuuid || ''; case 'PTTYPE': return r.pttype || ''; case 'MODEL': return r.disk && r.type === 'disk' ? r.disk.model : '';
        case 'PATH': return r.path || '/dev/' + r.name;
        default: return '';
      }
    };
    const table = rows.map((r, i) => cols.map(c => c === 'NAME' ? prefix(r, i) + val(r, c) : val(r, c)));
    const w = cols.map((c, i) => Math.max(c.length, ...table.map(t => t[i].length)));
    const right = new Set(['MAJ:MIN', 'RM', 'SIZE', 'RO', 'FSAVAIL', 'FSUSE%']);
    const fmt = (arr, header) => arr.map((v, i) => i === arr.length - 1 ? (right.has(cols[i]) ? lpad(v, w[i]) : v) : (right.has(cols[i]) ? lpad(v, w[i]) : pad(v, w[i]))).join(' ');
    if (!f.has('n')) ctx.out(fmt(cols) + '\n');
    for (const t of table) ctx.out(fmt(t).replace(/\s+$/, '') + '\n');
    return 0;
  }, 'lsblk - list block devices\n\nUsage: lsblk [-f] [-o COLUMNS] [DEVICE]\n  -f    show file system type, label, UUID and free space\n  -l    list instead of tree     -p  full /dev paths     -d  disks only     -b  sizes in bytes');

  /* ================= blkid ================= */
  register('blkid', async (ctx, args) => {
    const sh = ctx.shell; const d = D.st(sh);
    if (!root(ctx)) return 2;
    let want = args.filter(a => !a.startsWith('-'));
    let sFilter = null, oMode = 'full';
    for (let i = 0; i < args.length; i++) { if (args[i] === '-s') sFilter = args[++i]; else if (args[i] === '-o') oMode = args[++i]; }
    want = want.filter(x => x !== sFilter && x !== oMode);
    const lines = [];
    for (const b of D.allBlk(sh)) {
      if (want.length && !want.includes(b.path) && !want.includes(b.alias)) continue;
      const fsr = d.fs[b.path]; const pv = d.lvm.pvs[b.path];
      if (b.kind === 'disk') { if (b.disk.table && !b.disk.parts.length) continue; if (!b.disk.table) continue; lines.push([b.path, { PTUUID: b.disk.id.toLowerCase().replace(/(.{8})(.{0})/, '$1'), PTTYPE: b.disk.table === 'gpt' ? 'gpt' : 'dos' }]); continue; }
      if (!fsr && !pv) { if (b.kind === 'part' && b.disk.parts.length) { const p = b.part; lines.push([b.path, { PARTUUID: partuuid(b.disk, p) }]); } continue; }
      const f = {};
      if (fsr) { if (fsr.label) f.LABEL = fsr.label; f.UUID = fsr.uuid; if (fsr.type === 'ext4' || fsr.type === 'xfs') f.BLOCK_SIZE = '4096'; f.TYPE = fsr.type; }
      else { f.UUID = pv.uuid; f.TYPE = 'LVM2_member'; }
      if (b.kind === 'part') { if (b.part.name) f.PARTLABEL = b.part.name; f.PARTUUID = partuuid(b.disk, b.part); }
      lines.push([b.path, f]);
    }
    for (let i = 0; i < 3; i++) if (!want.length) lines.push([`/dev/loop${i}`, { TYPE: 'squashfs' }]);
    lines.sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }));
    if (!lines.length) return 2;
    for (const [p, f] of lines) {
      if (oMode === 'value') { for (const k of (sFilter ? [sFilter] : Object.keys(f))) if (f[k]) ctx.out(f[k] + '\n'); continue; }
      const keys = sFilter ? [sFilter] : Object.keys(f);
      ctx.out(`${p}: ${keys.filter(k => f[k] !== undefined).map(k => `${k}="${f[k]}"`).join(' ')}\n`);
    }
    return 0;
  }, 'blkid - locate and print block device attributes (UUID, label, file system type)\n\nUsage: sudo blkid [DEVICE]\n       sudo blkid -s UUID -o value DEVICE\n\nUUIDs identify a file system no matter which /dev/ name the disk gets — use them in /etc/fstab.');

  /* ================= parted ================= */
  const fmtDec = (b) => { if (b >= 1e12) return (b / 1e12).toFixed(1).replace(/\.0$/, '') + 'TB'; if (b >= 1e9) return (b / 1e9).toFixed(b >= 1e10 ? 1 : 1).replace(/\.0$/, '') + 'GB'; if (b >= 1e6) return Math.round(b / 1e6) + 'MB'; return Math.round(b / 1e3) + 'kB'; };
  const fmtDecP = (b) => { if (b >= 1e9) return (b / 1e9).toFixed(1).replace(/\.0$/, '') + 'GB'; if (b >= 1e6) return Math.round(b / 1e6) + 'MB'; return Math.round(b / 1e3) + 'kB'; };
  function partedPrint(ctx, disk, unit) {
    const sh = ctx.shell; const d = D.st(sh);
    const dec = (b) => (b >= 1e13 ? (b / 1e12).toFixed(1) + 'TB' : b >= 1e10 ? (b / 1e9).toFixed(1) + 'GB' : b >= 1e7 ? Math.round(b / 1e6) + 'MB' : Math.round(b / 1e3) + 'kB');
    const U = (b) => {
      if (unit === 'MiB') return (b / MiB).toFixed(2).replace(/\.?0+$/, '') + 'MiB';
      if (unit === 'GiB') return (b / GiB).toFixed(2).replace(/\.?0+$/, '') + 'GiB';
      if (unit === 's') return Math.round(b / SECT) + 's';
      if (unit === 'B') return b + 'B';
      return dec(b);
    };
    const model = `${disk.model}${disk.name.startsWith('vd') ? ' (virtblk)' : ' (scsi)'}`;
    ctx.out(`Model: ${model}\nDisk /dev/${disk.name}: ${unit ? U(disk.size) : dec(disk.size)}\nSector size (logical/physical): 512B/512B\nPartition Table: ${disk.table || 'unknown'}\nDisk Flags: \n`);
    if (!disk.table) return;
    ctx.out('\n');
    const gpt = disk.table === 'gpt';
    const parts = disk.parts.slice().sort((a, b) => a.n - b.n);
    const head = gpt ? ['Number', 'Start', 'End', 'Size', 'File system', 'Name', 'Flags'] : ['Number', 'Start', 'End', 'Size', 'Type', 'File system', 'Flags'];
    const rows = parts.map(p => {
      const path = D.partDev(disk, p); const fsr = d.fs[path];
      const fst = fsr ? (fsr.type === 'vfat' ? 'fat32' : fsr.type) : (p.fsHint === 'linux-swap' || p.type === 'swap' ? 'linux-swap(v1)' : p.fsHint && p.fsHint !== 'ext2' ? p.fsHint : '');
      const flags = [p.type === 'efi' ? 'boot, esp' : '', p.type === 'bios' ? 'bios_grub' : '', p.type === 'lvm' ? 'lvm' : '', p.type === 'swap' && !gpt ? 'swap' : ''].filter(Boolean).join(', ');
      const common = [String(p.n), U(p.start * SECT), U((p.end + 1) * SECT - 1), U(D.partSize(p))];
      return gpt ? [...common, fst, p.name || '', flags] : [...common, 'primary', fst, flags];
    });
    const w = head.map((h, i) => Math.max(h.length, ...rows.map(r => r[i].length)));
    ctx.out(pad(head[0], w[0] + 1) + ' ' + head.slice(1).map((h, i) => pad(h, w[i + 1])).join('  ').replace(/\s+$/, '') + '\n');
    for (const r of rows) ctx.out(pad(' ' + r[0], w[0] + 1) + ' ' + r.slice(1).map((c, i) => pad(c, w[i + 1])).join('  ').replace(/\s+$/, '') + '\n');
    ctx.out('\n');
  }
  const parsePos = (txt, disk, isEnd) => {
    const total = sectorsOf(disk);
    let m = /^(\d+(?:\.\d+)?)%$/.exec(txt);
    if (m) { const v = Math.floor(total * parseFloat(m[1]) / 100); return isEnd ? Math.min(v - 1, lastUsable(disk)) : Math.max(2048, Math.floor(v / 2048) * 2048); }
    if (/^-/.test(txt)) { const s = D.parseSize(txt.slice(1), 'M'); if (!s) return null; return Math.floor((disk.size - s.bytes) / SECT) - (isEnd ? 1 : 0); }
    const s = D.parseSize(txt, 'M');
    if (!s) return null;
    let sec = Math.round(s.bytes / SECT);
    if (/^\d+s$/i.test(txt)) sec = parseInt(txt, 10);
    return isEnd ? sec - 1 : sec;
  };
  register('parted', async (ctx, argv) => {
    const sh = ctx.shell; const d = D.st(sh); const rl = reader(ctx);
    const flags = new Set(); const rest = [];
    for (const a of argv) { if (a === '-s' || a === '--script') flags.add('s'); else if (a === '-l' || a === '--list') flags.add('l'); else if (a === '-a') continue; else if (/^-/.test(a) && !/^-\d/.test(a)) flags.add(a.replace(/^-+/, '')); else rest.push(a); }
    if (flags.has('l')) { for (const disk of Object.values(d.disks)) { partedPrint(ctx, disk); } return 0; }
    let devArg = rest[0];
    if (devArg && !/^\/dev\//.test(devArg) && D.blk(sh, '/dev/' + devArg) === null && false) devArg = null;
    let disk = null;
    if (devArg && /^\/dev\//.test(devArg)) { const b = D.blk(sh, devArg); if (!b || b.kind !== 'disk') { ctx.err(`Error: Could not stat device ${devArg} - No such file or directory.\n`); return 1; } disk = b.disk; rest.shift(); }
    else disk = d.disks.sdb;
    if (!root(ctx)) { ctx.err(`Error: Could not stat device /dev/${disk.name} - Permission denied.\n`); return 1; }
    let unit = null;
    const run = async (cmd) => {
      const [c, ...a] = cmd;
      switch (c) {
        case 'print': case 'p': partedPrint(ctx, disk, unit); return 0;
        case 'unit': unit = a[0] === 'MB' ? null : a[0]; return 0;
        case 'mklabel': case 'mktable': {
          const t = a[0];
          if (!['gpt', 'msdos', 'loop', 'bsd', 'mac', 'sun'].includes(t)) { ctx.err(`Error: Expecting a disk label type.\n`); return 1; }
          if (disk.parts.some(p => D.inUse(sh, { path: D.partDev(disk, p) }))) { ctx.err(`Error: Partition(s) ${disk.parts.filter(p => D.inUse(sh, { path: D.partDev(disk, p) })).map(p => p.n).join(', ')} on /dev/${disk.name} have been written, but we have been unable to inform the kernel of the change, probably because it/they are in use.  As a result, the old partition(s) will remain in use.  You should reboot now before making further changes.\n`); return 1; }
          if (disk.table && !flags.has('s')) {
            const ans = await rl('Warning: The existing disk label on /dev/' + disk.name + ' will be destroyed and all data on this disk will be lost. Do you want to continue?\nYes/No? ');
            if (!/^y/i.test((ans || '').trim())) return 1;
          }
          for (const p of disk.parts) delete d.fs[D.partDev(disk, p)];
          disk.table = t === 'msdos' ? 'msdos' : t; disk.parts = []; disk.id = D.hex(8).toUpperCase();
          D.syncDevNodes(sh); D.syncProc(sh);
          return 0;
        }
        case 'mkpart': {
          if (!disk.table) { ctx.err('Error: /dev/' + disk.name + ': unrecognised disk label\n'); return 1; }
          let ptype = 'primary', name = '', fsh = '';
          let args = a.slice();
          if (disk.table === 'msdos') { if (['primary', 'logical', 'extended'].includes(args[0])) ptype = args.shift(); else { ctx.err('Error: Expecting a partition type.\n'); return 1; } if (args.length === 3) fsh = args.shift(); }
          else { if (args.length >= 3) name = args.shift(); if (args.length === 3) fsh = args.shift(); }
          if (args.length < 2) { ctx.err('Error: Expecting a start and end position.\n'); return 1; }
          if (ptype === 'extended') { ctx.err('Error: Extended partitions are not supported in this lab; use primary partitions.\n'); return 1; }
          let start = parsePos(args[0], disk, false), end = parsePos(args[1], disk, true);
          if (start === null || end === null) { ctx.err(`Error: Invalid number: ${start === null ? args[0] : args[1]}\n`); return 1; }
          if (start < 2048) start = 2048;
          if (end > lastUsable(disk)) { if (end > sectorsOf(disk) - 1) { ctx.err(`Error: The location ${args[1]} is outside of the device /dev/${disk.name}.\n`); return 1; } end = lastUsable(disk); }
          if (end <= start) { ctx.err('Error: The end of the partition must be after its start.\n'); return 1; }
          if (disk.parts.some(p => !(end < p.start || start > p.end))) { ctx.err("Error: Can't have overlapping partitions.\n"); return 1; }
          if (disk.table === 'msdos' && disk.parts.length >= 4) { ctx.err('Error: Too many primary partitions.\n'); return 1; }
          let n = 1; while (disk.parts.some(p => p.n === n)) n++;
          const type = /swap/.test(fsh) ? 'swap' : 'linux';
          disk.parts.push({ n, start, end, type, name: disk.table === 'gpt' ? (name || '') : '', fsHint: fsh });
          D.syncDevNodes(sh); D.syncProc(sh);
          return 0;
        }
        case 'rm': {
          const n = parseInt(a[0], 10); const p = disk.parts.find(x => x.n === n);
          if (!p) { ctx.err(`Error: Partition doesn't exist.\n`); return 1; }
          const path = D.partDev(disk, p);
          if (D.inUse(sh, { path })) { ctx.err(`Error: Partition ${path} is being used. You must unmount it before you modify it with Parted.\n`); return 1; }
          disk.parts.splice(disk.parts.indexOf(p), 1); delete d.fs[path]; delete d.lvm.pvs[path];
          D.syncDevNodes(sh); D.syncProc(sh);
          return 0;
        }
        case 'name': { const p = disk.parts.find(x => x.n === parseInt(a[0], 10)); if (!p) { ctx.err(`Error: Partition doesn't exist.\n`); return 1; } p.name = a[1] || ''; return 0; }
        case 'set': { const p = disk.parts.find(x => x.n === parseInt(a[0], 10)); if (!p) { ctx.err(`Error: Partition doesn't exist.\n`); return 1; } if (a[1] === 'lvm') p.type = a[2] === 'off' ? 'linux' : 'lvm'; if (a[1] === 'swap') p.type = a[2] === 'off' ? 'linux' : 'swap'; return 0; }
        case 'align-check': ctx.out(`${a[1] || 1} aligned\n`); return 0;
        case 'quit': case 'q': return -1;
        case 'help': case 'h': ctx.out('  align-check TYPE N                        check partition N for TYPE(min|opt) alignment\n  mklabel,mktable LABEL-TYPE               create a new disklabel (partition table)\n  mkpart PART-TYPE [FS-TYPE] START END     make a partition\n  print                                    display the partition table\n  quit                                     exit program\n  rm NUMBER                                delete partition NUMBER\n  set NUMBER FLAG STATE                    change the FLAG on partition NUMBER\n  unit UNIT                                set the default unit to UNIT\n'); return 0;
        default: ctx.err(`Error: Expecting a command: unknown command '${c}'\n`); return 1;
      }
    };
    if (rest.length) {
      // several commands may follow one device: parted /dev/sdb mklabel gpt mkpart ...  (split at known verbs)
      const verbs = ['print', 'p', 'unit', 'mklabel', 'mktable', 'mkpart', 'rm', 'name', 'set', 'align-check', 'quit', 'help'];
      const cmds = []; let cur = [];
      for (const w of rest) { if (verbs.includes(w) && cur.length && !(cur[0] === 'mkpart' && ['primary', 'logical', 'extended'].includes(cur[cur.length - 1]) && false) && !(cur[0] === 'unit' && cur.length === 1) && !(cur[0] === 'mklabel' && cur.length === 1) && !(cur[0] === 'set' && false)) { cmds.push(cur); cur = [w]; } else cur.push(w); }
      if (cur.length) cmds.push(cur);
      for (const c of cmds) { const r = await run(c); if (r > 0) return r; }
      return 0;
    }
    // interactive session
    ctx.out(`GNU Parted 3.4\nUsing /dev/${disk.name}\nWelcome to GNU Parted! Type 'help' to view a list of commands.\n`);
    for (;;) {
      const line = await rl('(parted) ');
      if (line === null || line === undefined) { ctx.out('\n'); return 0; }
      const w = line.trim().split(/\s+/).filter(Boolean);
      if (!w.length) continue;
      const r = await run(w);
      if (r === -1) return 0;
    }
  }, 'parted - a partition manipulation program\n\nUsage: sudo parted DEVICE print\n       sudo parted DEVICE mklabel gpt          (start a new partition table — erases the disk!)\n       sudo parted DEVICE mkpart NAME FSTYPE START END     e.g.  mkpart data xfs 1MiB 1GiB\n       sudo parted DEVICE rm NUMBER\n       sudo parted -s ...                        no confirmation questions\n\nOn an msdos label give a partition type instead of a name:  mkpart primary ext4 1MiB 1GiB.\nmkpart only reserves the space — create the file system afterwards with mkfs.');

  /* ================= fdisk ================= */
  const sizeHuman = (b) => D.lsSize(b);
  register('fdisk', async (ctx, argv) => {
    const sh = ctx.shell; const d = D.st(sh); const rl = reader(ctx);
    const list = argv.includes('-l'); const devs = argv.filter(a => !a.startsWith('-'));
    if (!root(ctx)) { ctx.err(`fdisk: cannot open ${devs[0] || '/dev/sda'}: Permission denied\n`); return 1; }
    const show = (disk) => {
      ctx.out(`Disk /dev/${disk.name}: ${sizeHuman(disk.size).replace(/(\d)([A-Z])$/, '$1 $2')}iB, ${disk.size} bytes, ${disk.size / SECT} sectors\nDisk model: ${disk.model.padEnd(14)}\nUnits: sectors of 1 * 512 = 512 bytes\nSector size (logical/physical): 512 bytes / 512 bytes\nI/O size (minimum/optimal): 512 bytes / 512 bytes\n`);
      if (disk.table) ctx.out(`Disklabel type: ${disk.table === 'msdos' ? 'dos' : 'gpt'}\nDisk identifier: ${disk.table === 'msdos' ? '0x' + disk.id.toLowerCase() : disk.id.replace(/(.{8})(.{4})(.{4})/, '$1-$2-$3-') + '-0000-000000000000'}\n`);
      if (disk.parts.length) {
        ctx.out('\n');
        const rows = disk.parts.slice().sort((a, b) => a.start - b.start).map(p => [D.partDev(disk, p), String(p.start), String(p.end), String(p.end - p.start + 1), sizeHuman(D.partSize(p)), TYPE_NAME[p.type] || 'Linux filesystem']);
        const head = ['Device', 'Start', 'End', 'Sectors', 'Size', 'Type'];
        const w = head.map((h, i) => Math.max(h.length, ...rows.map(r => r[i].length)));
        ctx.out(head.map((h, i) => i === 0 || i === 5 ? pad(h, w[i]) : lpad(h, w[i])).join(' ') + '\n');
        for (const r of rows) ctx.out(r.map((c, i) => i === 0 || i === 5 ? pad(c, w[i]) : lpad(c, w[i])).join(' ') + '\n');
      }
      ctx.out('\n');
    };
    if (list) { const ds = devs.length ? devs.map(x => D.blk(sh, x)).filter(Boolean).map(b => b.disk) : Object.values(d.disks); for (const disk of ds) show(disk); return 0; }
    const b = devs[0] ? D.blk(sh, devs[0]) : null;
    if (!devs[0]) { ctx.err('Usage:\n fdisk [options] <disk>    change partition table\n fdisk [options] -l [<disk>] list partition table(s)\n'); return 1; }
    if (!b || b.kind !== 'disk') { ctx.err(`fdisk: cannot open ${devs[0]}: No such file or directory\n`); return 1; }
    const disk = b.disk;
    const work = { table: disk.table, parts: disk.parts.map(p => ({ ...p })), id: disk.id };
    ctx.out('\nWelcome to fdisk (util-linux 2.37.2).\nChanges will remain in memory only, until you decide to write them.\nBe careful before using the write command.\n\n');
    if (!work.table) { ctx.out('Device does not contain a recognized partition table.\nCreated a new DOS disklabel with disk identifier 0x' + D.hex(8) + '.\n\n'); work.table = 'msdos'; }
    const total = sectorsOf(disk);
    for (;;) {
      const line = await rl('Command (m for help): ');
      if (line === null || line === undefined) { ctx.out('\n'); return 0; }
      const c = line.trim()[0];
      if (!c) continue;
      if (c === 'm') ctx.out('\nHelp:\n\n  Generic\n   d   delete a partition\n   l   list known partition types\n   n   add a new partition\n   p   print the partition table\n   t   change a partition type\n   v   verify the partition table\n\n  Misc\n   m   print this menu\n\n  Create a new label\n   g   create a new empty GPT partition table\n   o   create a new empty DOS partition table\n\n  Save & Exit\n   w   write table to disk and exit\n   q   quit without saving changes\n\n');
      else if (c === 'p') { show({ ...disk, table: work.table, parts: work.parts, id: work.id }); }
      else if (c === 'g') { work.table = 'gpt'; work.parts = []; ctx.out('Created a new GPT disklabel (GUID: ' + D.uuid().toUpperCase() + ').\n'); }
      else if (c === 'o') { work.table = 'msdos'; work.parts = []; ctx.out('Created a new DOS disklabel with disk identifier 0x' + D.hex(8) + '.\n'); }
      else if (c === 'n') {
        const used = new Set(work.parts.map(p => p.n)); let def = 1; while (used.has(def)) def++;
        if (work.table === 'msdos') { if (work.parts.length >= 4) { ctx.out('No free sectors available.\n'); continue; } ctx.out('Partition type\n   p   primary (' + work.parts.length + ' primary, 0 extended, ' + (4 - work.parts.length) + ' free)\n   e   extended (container for logical partitions)\n'); const t = await rl('Select (default p): '); void t; }
        const pn = await rl(`Partition number (${def}-${work.table === 'gpt' ? 128 : 4}, default ${def}): `);
        const n = pn && pn.trim() ? parseInt(pn, 10) : def;
        if (used.has(n)) { ctx.out(`Partition number ${n} is in use.\n`); continue; }
        const lastEnd = work.parts.length ? Math.max(...work.parts.map(p => p.end)) : 2047;
        const firstDef = Math.ceil((lastEnd + 1) / 2048) * 2048;
        const fs0 = await rl(`First sector (${firstDef}-${lastUsable({ ...disk, table: work.table })}, default ${firstDef}): `);
        const first = fs0 && fs0.trim() ? parseInt(fs0, 10) : firstDef;
        const lastDef = lastUsable({ ...disk, table: work.table });
        const ls0 = await rl(`Last sector, +/-sectors or +/-size{K,M,G,T,P} (${first}-${lastDef}, default ${lastDef}): `);
        let last = lastDef;
        if (ls0 && ls0.trim()) { const t = ls0.trim(); if (/^\+/.test(t)) { const s = /s$/.test(t) ? { bytes: parseInt(t.slice(1), 10) * SECT } : D.parseSize(t.slice(1), 'S'); if (!s) { ctx.out('Value out of range.\n'); continue; } last = first + Math.round(s.bytes / SECT) - 1; } else last = parseInt(t, 10); }
        if (isNaN(first) || isNaN(last) || first < 2048 || last > lastDef || last <= first) { ctx.out('Value out of range.\n'); continue; }
        if (work.parts.some(p => !(last < p.start || first > p.end))) { ctx.out('Value out of range.\n'); continue; }
        work.parts.push({ n, start: first, end: last, type: 'linux', name: '' });
        ctx.out(`\nCreated a new partition ${n} of type 'Linux filesystem' and of size ${sizeHuman((last - first + 1) * SECT)}.\n\n`);
      } else if (c === 'd') {
        if (!work.parts.length) { ctx.out('No partition is defined yet!\n'); continue; }
        let n;
        if (work.parts.length === 1) n = work.parts[0].n; else { const a = await rl(`Partition number (${work.parts.map(p => p.n).join(',')}, default ${work.parts[work.parts.length - 1].n}): `); n = a && a.trim() ? parseInt(a, 10) : work.parts[work.parts.length - 1].n; }
        const p = work.parts.find(x => x.n === n);
        if (!p) { ctx.out(`Partition ${n} does not exist.\n`); continue; }
        work.parts.splice(work.parts.indexOf(p), 1); ctx.out(`\nPartition ${n} has been deleted.\n\n`);
      } else if (c === 't') {
        let n = work.parts.length === 1 ? work.parts[0].n : null;
        if (n === null) { const a = await rl(`Partition number (${work.parts.map(p => p.n).join(',')}): `); n = parseInt(a, 10); }
        const p = work.parts.find(x => x.n === n); if (!p) { ctx.out(`Partition ${n} does not exist.\n`); continue; }
        const t = await rl('Partition type or alias (type L to list all): ');
        const tt = (t || '').trim().toLowerCase();
        const map = { '82': 'swap', swap: 'swap', '8e': 'lvm', lvm: 'lvm', '83': 'linux', linux: 'linux', '19': 'swap', '44': 'lvm', '20': 'linux', '1': 'efi', ef: 'efi', uefi: 'efi' };
        if (tt === 'l') { ctx.out('  1 EFI System\n 19 Linux swap\n 20 Linux filesystem\n 44 Linux LVM\n'); continue; }
        if (!map[tt]) { ctx.out(`Type of partition ${n} is unchanged: ${TYPE_NAME[p.type]}.\n`); continue; }
        p.type = map[tt]; ctx.out(`Changed type of partition '${TYPE_NAME[p.type === 'swap' ? 'linux' : 'linux']}' to '${TYPE_NAME[p.type]}'.\n`);
      } else if (c === 'v') ctx.out('No errors detected.\n');
      else if (c === 'w') {
        for (const p of disk.parts) { const path = D.partDev(disk, p); if (!work.parts.some(x => x.n === p.n && x.start === p.start && x.end === p.end)) { if (D.inUse(sh, { path })) { ctx.out('\nThe partition table has been altered.\nCalling ioctl() to re-read partition table.\nRe-reading the partition table failed.: Device or resource busy\n'); return 1; } delete d.fs[path]; delete d.lvm.pvs[path]; } }
        disk.table = work.table; disk.parts = work.parts; disk.id = work.id;
        D.syncDevNodes(sh); D.syncProc(sh);
        ctx.out('The partition table has been altered.\nCalling ioctl() to re-read partition table.\nSyncing disks.\n');
        return 0;
      } else if (c === 'q') return 0;
      else ctx.out(`${c}: unknown command\n`);
    }
  }, 'fdisk - manipulate disk partition table\n\nUsage: sudo fdisk -l [DEVICE]     list partition tables\n       sudo fdisk DEVICE          interactive: n = new partition, d = delete, t = type, p = print, g = new GPT table, w = WRITE and exit, q = quit without saving\n\nNothing is changed on the disk until you type w.');

  /* ================= mkfs / wipefs / partprobe ================= */
  async function mkfs(ctx, type, args) {
    const sh = ctx.shell; const d = D.st(sh);
    let label = null, force = false; const rest = [];
    for (let i = 0; i < args.length; i++) { const a = args[i]; if (a === '-L') label = args[++i]; else if (a === '-F' || a === '-f' || a === '--force') force = true; else if (a === '-q' || a === '-n') continue; else if (a === '-t') i++; else if (a.startsWith('-')) { if (['-b', '-i', '-m', '-N', '-O', '-d', '-l', '-s', '-r'].includes(a)) i++; continue; } else rest.push(a); }
    const name = `mkfs.${type}`;
    const target = rest[0];
    if (!target) { ctx.err(type === 'xfs' ? 'mkfs.xfs: no device specified\n' : `Usage: ${name} [-c|-l filename] [-b block-size] [-C cluster-size]\n\t[-i bytes-per-inode] [-I inode-size] [-J journal-options]\n\t[-L volume-label] device [blocks-count]\n`); return 1; }
    const b = D.blk(sh, target);
    if (!b) { ctx.err(type === 'xfs' ? `${name}: cannot open ${target}: No such file or directory\n` : `${name}: No such file or directory while trying to determine filesystem size\n`); return 1; }
    if (!root(ctx)) { ctx.err(type === 'xfs' ? `${name}: cannot open ${target}: Permission denied\n` : `mke2fs 1.46.5 (30-Dec-2021)\n${name}: Permission denied while trying to determine filesystem size\n`); return 1; }
    if (D.mountOfDev(sh, b)) { ctx.err(type === 'xfs' ? `${name}: cannot open ${target}: Device or resource busy\n` : `mke2fs 1.46.5 (30-Dec-2021)\n${target} is mounted; will not make a filesystem here!\n`); return 1; }
    const use = D.inUse(sh, b);
    if (use === 'lvm') { ctx.err(`${name}: cannot open ${target}: Device or resource busy\n`); return 1; }
    if (b.kind === 'disk' && b.disk.parts.length && !force) { ctx.out(`${target} contains a partition table.\n`); }
    const existing = d.fs[b.path];
    if (existing && !force) {
      if (type === 'xfs') { ctx.err(`${name}: ${target} appears to contain an existing filesystem (${existing.type}).\n${name}: Use the -f option to force overwrite.\n`); return 1; }
      ctx.out(`mke2fs 1.46.5 (30-Dec-2021)\n${target} contains a ${existing.type} file system${existing.label ? ' labelled \'' + existing.label + '\'' : ''}\n\tlast mounted on ${existing.lastMount || '/mnt'} on Tue Nov 17 09:12:40 2026\n`);
      const ans = await ctx.term.readLine('Proceed anyway? (y,N) ');
      if (!/^y/i.test((ans || '').trim())) { ctx.out('Aborting...\n'); return 1; }
    } else if (type !== 'xfs') ctx.out('mke2fs 1.46.5 (30-Dec-2021)\n');
    const size = b.size;
    const uuid = type === 'vfat' ? `${D.hex(4)}-${D.hex(4)}`.toUpperCase() : D.uuid();
    const rootNode = { type: 'dir', children: {}, content: null, target: null, mode: type === 'xfs' || type === 'vfat' ? 0o755 : 0o755, owner: 'root', group: 'root', mtime: Date.now(), nlink: 2, ino: 0 };
    if (type.startsWith('ext')) rootNode.children['lost+found'] = { ...rootNode, children: {}, mode: 0o700 };
    d.fs[b.path] = { type, uuid, label: label || '', size: type === 'ext4' || type === 'ext3' || type === 'ext2' ? size - Math.min(4 * MiB, size / 100) : size, root: rootNode };
    delete d.lvm.pvs[b.path];
    const blocks = Math.floor(size / 4096);
    if (type.startsWith('ext')) ctx.out(`Creating filesystem with ${blocks} 4k blocks and ${Math.floor(size / 16384)} inodes\nFilesystem UUID: ${uuid}\nSuperblock backups stored on blocks: \n\t32768, 98304, 163840, 229376, 294912\n\nAllocating group tables: done                            \nWriting inode tables: done                            \nCreating journal (${Math.min(16384, Math.max(1024, Math.floor(blocks / 64)))} blocks): done\nWriting superblocks and filesystem accounting information: done\n\n`);
    else if (type === 'xfs') ctx.out(`meta-data=${pad(target, 22)} isize=512    agcount=4, agsize=${Math.floor(blocks / 4)} blks\n         =                       sectsz=512   attr=2, projid32bit=1\n         =                       crc=1        finobt=1, sparse=1, rmapbt=0\n         =                       reflink=1    bigtime=0 inobtcount=0\ndata     =                       bsize=4096   blocks=${blocks}, imaxpct=25\n         =                       sunit=0      swidth=0 blks\nnaming   =version 2              bsize=4096   ascii-ci=0, ftype=1\nlog      =internal log           bsize=4096   blocks=${Math.max(1368, Math.floor(blocks / 100))}, version=2\n         =                       sectsz=512   sunit=0 blks, lazy-count=1\nrealtime =none                   extsz=4096   blocks=0, rtextents=0\n`);
    else if (type === 'vfat') ctx.out('mkfs.fat 4.2 (2021-01-31)\n');
    D.syncDevNodes(sh); D.syncProc(sh);
    return 0;
  }
  const MKFS_MAN = (t) => `mkfs.${t} - create a ${t} file system\n\nUsage: sudo mkfs.${t} [-L LABEL] DEVICE${t === 'xfs' ? '   (-f overwrites an existing file system)' : ''}\n\nFormatting DESTROYS the data on the device. Create the file system on a partition or logical volume, then mount it.`;
  for (const t of ['ext2', 'ext3', 'ext4', 'xfs', 'vfat', 'btrfs']) {
    if (t === 'xfs' || t === 'btrfs') { /* need the package */ }
    register(`mkfs.${t}`, (ctx, args) => mkfs(ctx, t, args), MKFS_MAN(t));
  }
  register('mke2fs', (ctx, args) => { const i = args.indexOf('-t'); return mkfs(ctx, i >= 0 ? args[i + 1] : 'ext2', args); }, 'mke2fs - create an ext2/ext3/ext4 file system');
  register('mkfs.fat', (ctx, args) => mkfs(ctx, 'vfat', args), 'mkfs.fat - create a FAT file system');
  register('mkfs', async (ctx, args) => {
    let t = null; const rest = [];
    for (let i = 0; i < args.length; i++) { if (args[i] === '-t') t = args[++i]; else if (args[i].startsWith('--type=')) t = args[i].slice(7); else rest.push(args[i]); }
    t = t || 'ext2';
    if (!['ext2', 'ext3', 'ext4', 'xfs', 'vfat', 'btrfs', 'fat'].includes(t)) { ctx.err(`mkfs: fs type ${t} not found\n`); return 1; }
    return mkfs(ctx, t === 'fat' ? 'vfat' : t, rest);
  }, 'mkfs - build a Linux file system\n\nUsage: sudo mkfs -t TYPE DEVICE      (same as mkfs.TYPE DEVICE)');
  register('wipefs', async (ctx, args) => {
    const sh = ctx.shell, d = D.st(sh);
    const dev = args.filter(a => !a.startsWith('-')).pop(); const b = D.blk(sh, dev);
    if (!b) { ctx.err(`wipefs: error: ${dev}: probing initialization failed: No such file or directory\n`); return 1; }
    if (!root(ctx)) { ctx.err(`wipefs: error: ${dev}: probing initialization failed: Permission denied\n`); return 1; }
    const f = d.fs[b.path];
    if (args.includes('-a') || args.includes('--all')) { if (D.inUse(sh, b)) { ctx.err(`wipefs: error: ${dev}: probing initialization failed: Device or resource busy\n`); return 1; } if (f) { ctx.out(`${dev}: 4 bytes were erased at offset 0x00000000 (${f.type}): 58 46 53 42\n`); delete d.fs[b.path]; } delete d.lvm.pvs[b.path]; D.syncDevNodes(sh); return 0; }
    if (f) ctx.out(`DEVICE OFFSET TYPE UUID LABEL\n${b.path.replace('/dev/', '')} 0x0 ${f.type} ${f.uuid} ${f.label || ''}\n`);
    return 0;
  }, 'wipefs - wipe a signature from a device\n\nUsage: sudo wipefs -a DEVICE   (removes the file system signature)');
  register('partprobe', async () => 0, 'partprobe - inform the OS of partition table changes');
  register('udevadm', async (ctx, args) => { if (args[0] === 'settle' || args[0] === 'trigger') return 0; ctx.out('udevadm: this lab supports settle and trigger only\n'); return 0; }, 'udevadm - udev management tool');

  /* ================= swap ================= */
  const swapTarget = (ctx, path) => {
    const sh = ctx.shell, d = D.st(sh);
    const abs = sh.fs.norm(path, ctx.cwd, sh.env.HOME);
    const b = D.blk(sh, path.startsWith('UUID=') || path.startsWith('/dev/') ? path : abs);
    if (b) return { dev: b.path, kind: 'partition', size: b.size, fsr: d.fs[b.path], blk: b };
    const n = sh.fs.lookup(abs);
    if (n && n.type === 'file') return { dev: abs, kind: 'file', size: sh.fs.sizeOf(n), node: n, fsr: n.swap ? { type: 'swap', uuid: n.swap.uuid } : null };
    return null;
  };
  register('mkswap', async (ctx, args) => {
    const sh = ctx.shell, d = D.st(sh);
    let label = ''; const rest = [];
    for (let i = 0; i < args.length; i++) { if (args[i] === '-L') label = args[++i]; else if (args[i] === '-f') continue; else if (!args[i].startsWith('-')) rest.push(args[i]); }
    if (!rest[0]) { ctx.err('Usage:\n mkswap [options] device [size]\n'); return 1; }
    const t = swapTarget(ctx, rest[0]);
    if (!t) { ctx.err(`mkswap: cannot open ${rest[0]}: No such file or directory\n`); return 1; }
    if (!root(ctx)) { ctx.err(`mkswap: cannot open ${rest[0]}: Permission denied\n`); return 1; }
    if (t.kind === 'file') { const mode = t.node.mode & 0o777; if (mode & 0o077) ctx.err(`mkswap: ${rest[0]}: insecure permissions 0${mode.toString(8)}, 0600 suggested.\n`); }
    if (t.kind === 'partition' && D.inUse(sh, t.blk)) { ctx.err(`mkswap: ${rest[0]}: warning: wiping old ${t.fsr ? t.fsr.type : ''} signature.\nmkswap: error: ${rest[0]} is mounted; will not make swapspace\n`); return 1; }
    if (t.size < 40960) { ctx.err('mkswap: error: swap area needs to be at least 40 KiB\n'); return 1; }
    const uuid = D.uuid(); const sz = t.size - 4096;
    if (t.kind === 'partition') d.fs[t.dev] = { type: 'swap', uuid, label, size: sz, root: null };
    else t.node.swap = { uuid, label };
    ctx.out(`Setting up swapspace version 1, size = ${D.lsSize(t.size - 4096).replace(/(\d)([KMGT])$/, '$1 $2iB')} (${sz} bytes)\n${label ? 'LABEL=' + label : 'no label'}, UUID=${uuid}\n`);
    D.syncDevNodes(sh);
    return 0;
  }, 'mkswap - set up a Linux swap area\n\nUsage: sudo mkswap DEVICE|FILE      (then: sudo swapon DEVICE|FILE)\n\nA swap file should have mode 0600: sudo chmod 600 /swapfile');
  register('swapon', async (ctx, args) => {
    const sh = ctx.shell, d = D.st(sh);
    if (args.includes('--show') || args.includes('-s') && false) {
      const bytes = args.includes('--bytes'); const noh = args.includes('--noheadings');
      if (!d.swaps.length) return 0;
      const rows = d.swaps.map(s => [s.dev, s.type, bytes ? String(s.size) : D.lsSize(s.size), bytes ? String(s.used) : D.lsSize(s.used).replace(/^0B$/, '0B'), String(s.prio)]);
      const head = ['NAME', 'TYPE', 'SIZE', 'USED', 'PRIO'];
      const w = head.map((h, i) => Math.max(h.length, ...rows.map(r => r[i].length)));
      if (!noh) ctx.out(head.map((h, i) => (i >= 2 ? lpad(h, w[i]) : pad(h, w[i]))).join(' ') + '\n');
      for (const r of rows) ctx.out(r.map((c, i) => (i >= 2 ? lpad(c, w[i]) : pad(c, w[i]))).join(' ') + '\n');
      return 0;
    }
    if (args.includes('-s')) { ctx.out('Filename\t\t\t\tType\t\tSize\t\tUsed\t\tPriority\n' + d.swaps.map(s => `${s.dev.padEnd(39)} ${s.type.padEnd(15)} ${String(Math.round(s.size / 1024)).padEnd(15)} ${String(Math.round(s.used / 1024)).padEnd(15)} ${s.prio}`).join('\n') + (d.swaps.length ? '\n' : '')); return 0; }
    const doOne = (t, spec) => {
      if (!root(ctx)) { ctx.err(`swapon: ${spec}: swapon failed: Operation not permitted\n`); return 1; }
      if (d.swaps.some(s => s.dev === t.dev)) { ctx.err(`swapon: ${spec}: swapon failed: Device or resource busy\n`); return 1; }
      if (!t.fsr || t.fsr.type !== 'swap') { ctx.err(`swapon: ${spec}: read swap header failed\n`); return 1; }
      if (t.kind === 'file') { const mode = t.node.mode & 0o777; if (mode & 0o077) ctx.err(`swapon: ${spec}: insecure permissions 0${mode.toString(8)}, 0600 suggested.\n`); }
      const prio = -2 - d.swaps.length;
      d.swaps.push({ dev: t.dev, type: t.kind, size: t.size - 4096, used: 0, prio });
      D.syncProc(sh);
      return 0;
    };
    if (args.includes('-a') || args.includes('--all')) {
      for (const r of D.fstab(sh).filter(x => x.type === 'swap')) { const t = swapTarget(ctx, r.spec); if (!t) { ctx.err(`swapon: cannot stat ${r.spec}: No such file or directory\n`); continue; } if (!d.swaps.some(s => s.dev === t.dev)) doOne(t, r.spec); }
      return 0;
    }
    const targets = args.filter(a => !a.startsWith('-') && !/^\d+$/.test(a));
    if (!targets.length) { ctx.err('Usage:\n swapon [options] [<spec>]\n'); return 1; }
    let code = 0;
    for (const spec of targets) { const t = swapTarget(ctx, spec); if (!t) { ctx.err(`swapon: cannot stat ${spec}: No such file or directory\n`); code = 1; continue; } code = doOne(t, spec) || code; }
    return code;
  }, 'swapon - enable devices and files for paging and swapping\n\nUsage: sudo swapon DEVICE|FILE     turn swap on\n       swapon --show               what swap is active\n       sudo swapon -a              everything marked swap in /etc/fstab');
  register('swapoff', async (ctx, args) => {
    const sh = ctx.shell, d = D.st(sh);
    if (!root(ctx)) { ctx.err('swapoff: ' + (args[0] || '') + ': swapoff failed: Operation not permitted\n'); return 1; }
    if (args.includes('-a') || args.includes('--all')) { d.swaps = []; D.syncProc(sh); return 0; }
    let code = 0;
    for (const spec of args.filter(a => !a.startsWith('-'))) { const t = swapTarget(ctx, spec); const i = t ? d.swaps.findIndex(s => s.dev === t.dev) : -1; if (i < 0) { ctx.err(`swapoff: ${spec}: swapoff failed: Invalid argument\n`); code = 1; continue; } d.swaps.splice(i, 1); }
    D.syncProc(sh);
    return code;
  }, 'swapoff - disable devices and files for paging and swapping\n\nUsage: sudo swapoff DEVICE|FILE    or    sudo swapoff -a');

  /* ================= mount / umount / findmnt / df ================= */
  function hintFstab(ctx) {
    const f = ctx.shell.fs.lookup('/etc/fstab');
    if (f && D.st(ctx.shell).fstabSig !== null && f.content !== D.st(ctx.shell).fstabSig) ctx.err("mount: (hint) your fstab has been modified, but systemd still uses\n       the old version; use 'systemctl daemon-reload' to reload.\n");
  }
  async function mountOne(ctx, spec, mp, typeArg, optStr, fromFstab) {
    const sh = ctx.shell, d = D.st(sh), fs = sh.fs;
    const mpAbs = fs.norm(mp, ctx.cwd, sh.env.HOME);
    const label = fromFstab ? mpAbs : mpAbs;
    if (!root(ctx)) { ctx.err(`mount: ${mpAbs}: must be superuser to use mount.\n`); return 1; }
    let type = typeArg;
    const isNet = /^[\w.-]+:\//.test(spec) || /^\/\/[\w.-]+\//.test(spec) || type === 'nfs' || type === 'nfs4' || type === 'cifs';
    if (type === 'tmpfs') {
      const node = fs.lookup(mpAbs);
      if (!node) { ctx.err(`mount: ${mpAbs}: mount point does not exist.\n`); return 32; }
      const rootNode = { type: 'dir', children: {}, content: null, target: null, mode: 0o1777, owner: 'root', group: 'root', mtime: Date.now(), nlink: 2, ino: 0 };
      const sizeOpt = /size=(\d+[kKmMgG]?)/.exec(optStr || ''); const sz = sizeOpt ? D.parseSize(sizeOpt[1], 'B').bytes : 2 * GiB;
      const m = D.doMount(sh, { dev: spec || 'tmpfs', mp: mpAbs, type: 'tmpfs', opts: `rw,relatime${sizeOpt ? ',size=' + Math.round(sz / 1024) + 'k' : ''},inode64`, root: rootNode });
      m.tmpSize = sz;
      return 0;
    }
    if (isNet) return D.mountNet ? D.mountNet(ctx, spec, mpAbs, type, optStr) : 32;
    const b = D.blk(sh, spec);
    if (!b) { ctx.err(`mount: ${mpAbs}: special device ${spec} does not exist.\n`); return 32; }
    const node = fs.lookup(mpAbs);
    if (!node) { ctx.err(`mount: ${mpAbs}: mount point does not exist.\n`); return 32; }
    if (node.type !== 'dir') { ctx.err(`mount: ${mpAbs}: mount point is not a directory.\n`); return 32; }
    const already = D.mountOfDev(sh, b);
    if (already) { ctx.err(`mount: ${mpAbs}: ${b.path} already mounted on ${already.mp}.\n`); return 32; }
    const fsr = d.fs[b.path];
    if (!fsr || fsr.type === 'swap' || (type && type !== 'auto' && type !== fsr.type && !(type === 'ext4' && fsr.type === 'ext3'))) { ctx.err(`mount: ${mpAbs}: wrong fs type, bad option, bad superblock on ${b.path}, missing codepage or helper program, or other error.\n`); return 32; }
    if (D.inUse(sh, b) === 'lvm') { ctx.err(`mount: ${mpAbs}: ${b.path} is already mounted or ${mpAbs} busy.\n`); return 32; }
    let opts = defaultOpts(fsr.type);
    const user = (optStr || '').split(',').filter(x => x && x !== 'defaults' && x !== 'remount');
    if (user.includes('ro')) opts = opts.replace(/^rw/, 'ro');
    const extra = user.filter(x => !['ro', 'rw', 'noauto', 'nofail', '_netdev', 'x-systemd.automount'].includes(x) && !/^x-/.test(x));
    if (extra.length) opts += ',' + extra.join(',');
    if (!fsr.root) { ctx.err(`mount: ${mpAbs}: wrong fs type, bad option, bad superblock on ${b.path}, missing codepage or helper program, or other error.\n`); return 32; }
    const rec = D.doMount(sh, { dev: b.path, mp: mpAbs, type: fsr.type, opts, root: fsr.root });
    fsr.lastMount = mpAbs; fsr.needsCheck = false;
    return 0;
  }
  register('mount', async (ctx, argv) => {
    const sh = ctx.shell, d = D.st(sh);
    const o = { all: false, t: null, opts: null, rest: [], bind: false, remount: false };
    for (let i = 0; i < argv.length; i++) { const a = argv[i]; if (a === '-a' || a === '--all') o.all = true; else if (a === '-t') o.t = argv[++i]; else if (a.startsWith('--types=')) o.t = a.slice(8); else if (a === '-o') o.opts = argv[++i]; else if (a === '--bind' || a === '-B') o.bind = true; else if (a === '-r') o.opts = (o.opts ? o.opts + ',' : '') + 'ro'; else if (a === '-w') continue; else if (a === '-v' || a === '-n' || a === '-f' || a === '-l') continue; else if (a === '--version' || a === '-V') { ctx.out('mount from util-linux 2.37.2 (libmount 2.37.2: selinux, smack, btrfs, verity, namespaces, assert, debug)\n'); return 0; } else if (a.startsWith('-') && a.length > 1) { for (const c of a.slice(1)) { if (c === 'a') o.all = true; } } else o.rest.push(a); }
    if (o.opts && /(^|,)remount(,|$)/.test(o.opts)) o.remount = true;
    // listing
    if (!o.all && !o.rest.length) {
      const lines = D.mountLines(sh).map(l => { const [dev, mp, t, op] = l.split(' '); return `${dev} on ${mp} type ${t} (${op})`; });
      for (const l of lines) { if (o.t && !new RegExp(` type (${o.t.split(',').join('|')}) `).test(l)) continue; ctx.out(l + '\n'); }
      return 0;
    }
    if (o.all) {
      if (!root(ctx)) { ctx.err('mount: only root can do that\n'); return 1; }
      hintFstab(ctx);
      let code = 0;
      for (const r of D.fstab(sh)) {
        if (r.bad) { ctx.err(`mount: /etc/fstab: parse error at line ${r.line} -- ignored\n`); continue; }
        if (r.mp === '/' || r.type === 'swap' || r.mp === 'none' || /(^|,)noauto(,|$)/.test(r.opts)) continue;
        if (o.t && !o.t.split(',').includes(r.type)) continue;
        if (d.mounts.some(m => m.mp === fsNorm(sh, r.mp))) continue;
        const rc = await mountOne(ctx, r.spec, r.mp, r.type, r.opts, true);
        if (rc && !/nofail/.test(r.opts)) code = 32; else if (rc) code = code || 0;
      }
      return code;
    }
    if (o.remount) {
      const target = o.rest[o.rest.length - 1]; const abs = sh.fs.norm(target, ctx.cwd, sh.env.HOME);
      const m = d.mounts.find(x => x.mp === abs || x.dev === target);
      if (!m) { ctx.err(`mount: ${abs}: mount point not mounted or bad option.\n`); return 32; }
      if (!root(ctx)) { ctx.err(`mount: ${abs}: must be superuser to use mount.\n`); return 1; }
      const want = o.opts.split(',').filter(x => x !== 'remount');
      if (want.includes('ro')) m.opts = m.opts.replace(/^rw/, 'ro'); if (want.includes('rw')) m.opts = m.opts.replace(/^ro/, 'rw');
      return 0;
    }
    if (o.bind) {
      if (!root(ctx)) { ctx.err(`mount: ${o.rest[1]}: must be superuser to use mount.\n`); return 1; }
      const [src, dst] = o.rest; const sa = sh.fs.norm(src, ctx.cwd, sh.env.HOME), da = sh.fs.norm(dst, ctx.cwd, sh.env.HOME);
      const sn = sh.fs.lookup(sa), dn = sh.fs.lookup(da);
      if (!sn) { ctx.err(`mount: ${sa}: special device ${sa} does not exist.\n`); return 32; }
      if (!dn) { ctx.err(`mount: ${da}: mount point does not exist.\n`); return 32; }
      D.doMount(sh, { dev: sa, mp: da, type: 'none', opts: 'rw,relatime', root: sn });
      return 0;
    }
    if (o.rest.length === 1) {
      // mount DIR  or  mount DEVICE  → look it up in fstab
      hintFstab(ctx);
      const arg = o.rest[0]; const abs = arg.startsWith('/') ? sh.fs.norm(arg, ctx.cwd, sh.env.HOME) : arg;
      const r = D.fstab(sh).find(x => !x.bad && (fsNorm(sh, x.mp) === abs || x.spec === arg || (D.blk(sh, x.spec) && D.blk(sh, arg) && D.blk(sh, x.spec).path === D.blk(sh, arg).path)));
      if (!r) { ctx.err(`mount: ${arg}: can't find in /etc/fstab.\n`); return 1; }
      if (d.mounts.some(m => m.mp === fsNorm(sh, r.mp))) { ctx.err(`mount: ${fsNorm(sh, r.mp)}: ${r.spec} already mounted on ${fsNorm(sh, r.mp)}.\n`); return 32; }
      return mountOne(ctx, r.spec, r.mp, r.type, r.opts, true);
    }
    const [spec, mp] = o.rest;
    if (!mp) { ctx.err('Usage:\n mount [-lhV]\n mount -a [options]\n mount [options] [--source] <source> | [--target] <directory>\n mount [options] <source> <directory>\n'); return 1; }
    return mountOne(ctx, spec, mp, o.t, o.opts, false);
  }, 'mount - mount a file system\n\nUsage: sudo mount DEVICE DIRECTORY      attach a file system to an (existing, empty) directory\n       sudo mount -t TYPE ...            e.g. -t nfs, -t tmpfs\n       sudo mount -a                     mount everything listed in /etc/fstab\n       mount                             show what is mounted\n       findmnt, df -h, lsblk -f          friendlier views\n\nDEVICE may be /dev/sdb1, UUID=…, or LABEL=… .');
  const fsNorm = (sh, p) => sh.fs.norm(p, '/', '/');

  register('umount', async (ctx, argv) => {
    const sh = ctx.shell, d = D.st(sh);
    const rest = argv.filter(a => !a.startsWith('-'));
    const all = argv.includes('-a');
    if (!rest.length && !all) { ctx.err('umount: no mountpoint specified\n'); return 1; }
    if (!root(ctx)) { ctx.err(`umount: ${rest[0] || ''}: must be superuser to unmount.\n`); return 1; }
    if (all) { for (const m of [...d.mounts].reverse()) if (!m.base) D.doUmount(sh, m); return 0; }
    let code = 0;
    for (const spec of rest) {
      const abs = sh.fs.norm(spec, ctx.cwd, sh.env.HOME);
      const blk = spec.startsWith('/dev/') || /^(UUID|LABEL)=/.test(spec) ? D.blk(sh, spec) : null;
      const m = [...d.mounts].reverse().find(x => x.mp === abs || (blk && x.dev === blk.path) || x.dev === spec);
      if (!m) { ctx.err(`umount: ${spec}: not mounted.\n`); code = 32; continue; }
      const stacked = d.mounts.filter(x => x.mp === m.mp);
      if (m.base || sh.cwd === m.mp || sh.cwd.startsWith(m.mp + '/') || (d.mounts.some(x => x !== m && x.mp.startsWith(m.mp + '/'))) || (d.swaps.some(s => s.dev.startsWith(m.mp + '/')))) { ctx.err(`umount: ${m.mp}: target is busy.\n`); code = 32; continue; }
      if (stacked[stacked.length - 1] !== m) { ctx.err(`umount: ${m.mp}: target is busy.\n`); code = 32; continue; }
      const fsr = d.fs[m.dev]; if (fsr && fsr.type.startsWith('ext')) fsr.needsCheck = true;
      D.doUmount(sh, m);
    }
    return code;
  }, 'umount - unmount file systems (note the spelling: umount, no "n")\n\nUsage: sudo umount DIRECTORY|DEVICE\n\n"target is busy" means something — often your own shell — is still inside the directory. cd out of it first.');

  register('findmnt', async (ctx, args) => {
    const sh = ctx.shell, d = D.st(sh);
    const noh = args.includes('-n'); const list = args.includes('-l') || args.includes('-r'); const tIdx = args.indexOf('-t'); const types = tIdx >= 0 ? args[tIdx + 1].split(',') : null;
    const targets = args.filter((a, i) => !a.startsWith('-') && args[i - 1] !== '-t' && args[i - 1] !== '-o');
    let lines = D.mountLines(sh).map(l => { const [source, target, fstype, options] = l.split(' '); return { source, target, fstype, options }; });
    if (types) lines = lines.filter(l => types.includes(l.fstype));
    if (targets.length) { const abs = sh.fs.norm(targets[0], ctx.cwd, sh.env.HOME); const m = lines.filter(l => l.target === abs || l.source === targets[0]); if (!m.length) return 1; lines = m; }
    const w = [Math.max(6, ...lines.map(l => l.target.length + (list ? 0 : 2))), Math.max(6, ...lines.map(l => l.source.length)), Math.max(6, ...lines.map(l => l.fstype.length))];
    if (!noh) ctx.out(`${pad('TARGET', w[0])} ${pad('SOURCE', w[1])} ${pad('FSTYPE', w[2])} OPTIONS\n`);
    for (const l of lines) ctx.out(`${pad((list || l.target === '/' ? '' : (l.target.split('/').length > 2 ? '  └─' : '├─')) + l.target, w[0])} ${pad(l.source, w[1])} ${pad(l.fstype, w[2])} ${l.options}\n`);
    return 0;
  }, 'findmnt - find a file system\n\nUsage: findmnt [-t TYPE] [DIRECTORY|DEVICE]\nShows mounted file systems as a tree: where each is mounted, its source device, type and options.');

  register('df', async (ctx, args) => {
    const sh = ctx.shell, d = D.st(sh);
    let human = false, si = false, showT = false, kb = false, mb = false; const paths = []; let tFilter = null, inodes = false;
    for (let i = 0; i < args.length; i++) { const a = args[i]; if (a === '-h' || a === '--human-readable') human = true; else if (a === '-H' || a === '--si') si = true; else if (a === '-T' || a === '--print-type') showT = true; else if (a === '-k') kb = true; else if (a === '-m') mb = true; else if (a === '-i') inodes = true; else if (a === '-t') tFilter = args[++i]; else if (a === '-P' || a === '-a') continue; else if (a.startsWith('-') && a.length > 1) { for (const c of a.slice(1)) { if (c === 'h') human = true; else if (c === 'T') showT = true; else if (c === 'H') si = true; else if (c === 'i') inodes = true; } } else paths.push(a); }
    const rows = [];
    const add = (dev, type, size, used, avail, mp) => rows.push({ dev, type, size, used, avail, mp });
    const ent = [];
    ent.push(['tmpfs', 'tmpfs', 392 * MiB, 1.1 * MiB, 391 * MiB, '/run']);
    for (const m of d.mounts) {
      if (m.base) { const [sz, us] = D.baseUsage(m.mp); ent.push([m.dev, m.type, sz, us, sz - us - (m.type === 'ext4' ? sz * 0.05 : 0), m.mp]); continue; }
      if (m.type === 'tmpfs') { const used = D.treeBytes(m.fsRoot); ent.push([m.dev, 'tmpfs', m.tmpSize || 2 * GiB, used, (m.tmpSize || 2 * GiB) - used, m.mp]); continue; }
      if (m.remote) { const u = D.remoteUsage ? D.remoteUsage(sh, m) : { size: 8 * GiB, used: GiB, avail: 7 * GiB }; ent.push([m.dev, m.type, u.size, u.used, u.avail, m.mp]); continue; }
      const fsr = d.fs[m.dev];
      if (fsr) { const u = D.usage(sh, fsr, m); ent.push([m.dev, fsr.type, u.size, u.used, u.avail, m.mp]); } else ent.push([m.dev, m.type, GiB, 0, GiB, m.mp]);
    }
    ent.push(['tmpfs', 'tmpfs', 1.9 * GiB, 0, 1.9 * GiB, '/dev/shm'], ['tmpfs', 'tmpfs', 5 * MiB, 0, 5 * MiB, '/run/lock'], ['/dev/loop0', 'squashfs', 63.4 * MiB, 63.4 * MiB, 0, '/snap/core20/2318'], ['/dev/loop1', 'squashfs', 46.3 * MiB, 46.3 * MiB, 0, '/snap/lxd/28463'], ['/dev/loop2', 'squashfs', 42.3 * MiB, 42.3 * MiB, 0, '/snap/snapd/21759'], ['tmpfs', 'tmpfs', 392 * MiB, 4096, 392 * MiB - 4096, '/run/user/1000']);
    let list = ent;
    if (paths.length) {
      list = [];
      for (const p of paths) {
        const abs = sh.fs.norm(p, ctx.cwd, sh.env.HOME);
        if (!sh.fs.lookup(abs)) { ctx.err(`df: ${p}: No such file or directory\n`); continue; }
        let m = D.mountFor(sh, abs); const mpath = m ? m.mp : '/';
        const hit = ent.find(e => e[5] === mpath) || ent.find(e => e[5] === '/');
        list.push(hit);
      }
      if (!list.length) return 1;
    }
    if (tFilter) list = list.filter(e => e[1] === tFilter);
    // order like the real df: root first, then the others in mount order
    if (inodes) {
      ctx.out('Filesystem      Inodes IUsed   IFree IUse% Mounted on\n');
      for (const e of list) { const tot = Math.floor(e[2] / 16384); ctx.out(`${pad(e[0], 15)} ${lpad(tot, 6)} ${lpad(Math.min(tot, 12 + Math.floor(e[3] / 40000)), 5)} ${lpad(tot - 12, 7)} ${lpad('1%', 4)} ${e[5]}\n`); }
      return 0;
    }
    const fmt = (b) => (human ? D.human(Math.round(b)) : si ? D.human(Math.round(b)) : mb ? String(Math.ceil(b / MiB)) : String(Math.ceil(b / 1024)));
    const head = ['Filesystem', ...(showT ? ['Type'] : []), human || si ? 'Size' : (mb ? '1M-blocks' : '1K-blocks'), 'Used', 'Avail', 'Use%', 'Mounted on'];
    const cells = list.map(e => [e[0], ...(showT ? [e[1]] : []), fmt(e[2]), fmt(e[3]), fmt(e[4]), (e[2] ? Math.ceil((e[3] / (e[3] + e[4] || 1)) * 100) : 0) + '%', e[5]]);
    const w = head.map((h, i) => Math.max(h.length, ...cells.map(c => c[i].length)));
    const line = (r) => r.map((c, i) => (i === 0 || (showT && i === 1) || i === r.length - 1 ? pad(c, w[i]) : lpad(c, w[i]))).join(' ').replace(/\s+$/, '');
    ctx.out(line(head) + '\n');
    for (const c of cells) ctx.out(line(c) + '\n');
    return 0;
  }, 'df - report file system space usage\n\nUsage: df [-h] [-T] [PATH...]\n  -h   human-readable sizes (K, M, G)      -T  show the file system type\n  df -h /mnt/data    only the file system that contains that path');

  /* ================= fsck / resize / xfs ================= */
  const fsckCmd = async (ctx, args) => {
    const sh = ctx.shell, d = D.st(sh);
    const dev = args.filter(a => !a.startsWith('-') && a !== 'ext4').pop();
    const b = dev ? D.blk(sh, dev) : null;
    if (!b) { ctx.err(`e2fsck: No such file or directory while trying to open ${dev || ''}\nPossibly non-existent device?\n`); return 8; }
    if (!root(ctx)) { ctx.err(`e2fsck: Permission denied while trying to open ${dev}\nYou must have r/w access to the filesystem or be root\n`); return 8; }
    const fsr = d.fs[b.path];
    if (!fsr || !fsr.type.startsWith('ext')) { ctx.err(`ext2fs_open2: Bad magic number in super-block\ne2fsck: Superblock invalid, trying backup blocks...\ne2fsck: Bad magic number in super-block while trying to open ${dev}\n`); return 8; }
    if (D.mountOfDev(sh, b)) { ctx.err(`e2fsck 1.46.5 (30-Dec-2021)\n${b.path} is mounted.\ne2fsck: Cannot continue, aborting.\n\n\n`); return 8; }
    const blocks = Math.floor(b.size / 4096);
    ctx.out(`e2fsck 1.46.5 (30-Dec-2021)\nPass 1: Checking inodes, blocks, and sizes\nPass 2: Checking directory structure\nPass 3: Checking directory connectivity\nPass 4: Checking reference counts\nPass 5: Checking group summary information\n${b.path}: ${11 + Object.keys(fsr.root.children).length}/${Math.floor(b.size / 16384)} files (0.0% non-contiguous), ${Math.round(blocks * 0.03)}/${blocks} blocks\n`);
    fsr.needsCheck = false;
    return 0;
  };
  register('e2fsck', fsckCmd, 'e2fsck - check a Linux ext2/ext3/ext4 file system\n\nUsage: sudo e2fsck -f DEVICE   (the file system must be unmounted)');
  register('fsck', async (ctx, args) => { ctx.out('fsck from util-linux 2.37.2\n'); return fsckCmd(ctx, args); }, 'fsck - check and repair a Linux file system\n\nUsage: sudo fsck DEVICE   (unmounted)');
  register('fsck.ext4', fsckCmd, 'fsck.ext4 - check an ext4 file system');
  register('resize2fs', async (ctx, args) => {
    const sh = ctx.shell, d = D.st(sh);
    const dev = args.filter(a => !a.startsWith('-'))[0];
    const b = dev ? D.blk(sh, dev) : null;
    if (!b) { ctx.err(`resize2fs: No such file or directory while opening ${dev || ''}\n`); return 1; }
    if (!root(ctx)) { ctx.err(`resize2fs: Permission denied while trying to open ${dev}\nCouldn't find valid filesystem superblock.\n`); return 1; }
    const fsr = d.fs[b.path];
    ctx.out('resize2fs 1.46.5 (30-Dec-2021)\n');
    if (!fsr || !fsr.type.startsWith('ext')) { ctx.err(`resize2fs: Bad magic number in super-block while trying to open ${dev}\nCouldn't find valid filesystem superblock.\n`); return 1; }
    const m = D.mountOfDev(sh, b);
    if (!m && fsr.needsCheck) { ctx.err(`Please run 'e2fsck -f ${b.path}' first.\n\n`); return 1; }
    const newSize = b.size - Math.min(4 * MiB, b.size / 100);
    const blocks = Math.floor(b.size / 4096);
    if (fsr.size >= newSize - 8 * MiB) { ctx.out(`The filesystem is already ${blocks} (4k) blocks long.  Nothing to do!\n\n`); return 0; }
    if (m) ctx.out(`Filesystem at ${b.path} is mounted on ${m.mp}; on-line resizing required\nold_desc_blocks = 1, new_desc_blocks = ${Math.ceil(blocks / 32768)}\n`);
    ctx.out(`The filesystem on ${b.path} is now ${blocks} (4k) blocks long.\n\n`);
    fsr.size = newSize;
    return 0;
  }, 'resize2fs - grow (or shrink) an ext2/3/4 file system\n\nUsage: sudo resize2fs DEVICE    grow the file system to fill its device\nExtending a logical volume does NOT enlarge the file system inside it — run this afterwards.');
  register('xfs_growfs', async (ctx, args) => {
    const sh = ctx.shell, d = D.st(sh);
    const target = args.filter(a => !a.startsWith('-'))[0];
    if (!target) { ctx.err('Usage: xfs_growfs [options] mountpoint\n'); return 1; }
    const abs = sh.fs.norm(target, ctx.cwd, sh.env.HOME);
    const tb = D.blk(sh, target);
    const m = d.mounts.find(x => x.mp === abs || (tb && x.dev === tb.path));
    if (!m) { ctx.err(`xfs_growfs: ${target} is not a mounted XFS filesystem\n`); return 1; }
    const fsr = d.fs[m.dev];
    if (!fsr || fsr.type !== 'xfs') { ctx.err(`xfs_growfs: ${target} is not a mounted XFS filesystem\n`); return 1; }
    if (!root(ctx)) { ctx.err('xfs_growfs: cannot open ' + target + ': Permission denied\n'); return 1; }
    const b = D.blk(sh, m.dev); const oldB = Math.floor(fsr.size / 4096), newB = Math.floor(b.size / 4096);
    ctx.out(`meta-data=${pad(m.dev, 22)} isize=512    agcount=4, agsize=${Math.floor(oldB / 4)} blks\n         =                       sectsz=512   attr=2, projid32bit=1\n         =                       crc=1        finobt=1, sparse=1, rmapbt=0\n         =                       reflink=1    bigtime=0 inobtcount=0\ndata     =                       bsize=4096   blocks=${oldB}, imaxpct=25\n         =                       sunit=0      swidth=0 blks\nnaming   =version 2              bsize=4096   ascii-ci=0, ftype=1\nlog      =internal log           bsize=4096   blocks=${Math.max(1368, Math.floor(oldB / 100))}, version=2\n         =                       sectsz=512   sunit=0 blks, lazy-count=1\nrealtime =none                   extsz=4096   blocks=0, rtextents=0\n`);
    if (newB <= oldB) { ctx.out(`data size unchanged, skipping\n`); return 0; }
    ctx.out(`data blocks changed from ${oldB} to ${newB}\n`);
    fsr.size = b.size;
    return 0;
  }, 'xfs_growfs - expand an XFS file system\n\nUsage: sudo xfs_growfs MOUNTPOINT      (the file system must be mounted; it grows to fill its device)');
  register('xfs_info', async (ctx, args) => Commands.xfs_growfs.fn({ ...ctx, out: () => {} }, args) && 0, 'xfs_info - show XFS file system geometry');
  register('tune2fs', async (ctx, args) => {
    const sh = ctx.shell, d = D.st(sh); const dev = args.filter(a => !a.startsWith('-')).pop(); const b = dev ? D.blk(sh, dev) : null; const fsr = b ? d.fs[b.path] : null;
    if (!fsr || !fsr.type.startsWith('ext')) { ctx.err(`tune2fs: Bad magic number in super-block while trying to open ${dev}\n`); return 1; }
    const li = args.indexOf('-L'); if (li >= 0) { if (!root(ctx)) { ctx.err('tune2fs: Permission denied while trying to open ' + dev + '\n'); return 1; } fsr.label = args[li + 1]; ctx.out('tune2fs 1.46.5 (30-Dec-2021)\n'); return 0; }
    if (args.includes('-l')) { ctx.out(`tune2fs 1.46.5 (30-Dec-2021)\nFilesystem volume name:   ${fsr.label || '<none>'}\nFilesystem UUID:          ${fsr.uuid}\nFilesystem features:      has_journal ext_attr resize_inode dir_index filetype extent 64bit flex_bg sparse_super large_file huge_file dir_nlink extra_isize metadata_csum\nBlock count:              ${Math.floor(b.size / 4096)}\nBlock size:               4096\n`); return 0; }
    return 0;
  }, 'tune2fs - adjust ext2/3/4 file system parameters\n\nUsage: sudo tune2fs -l DEVICE | -L LABEL DEVICE');
})();
