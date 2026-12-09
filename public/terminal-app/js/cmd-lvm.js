/* LVM: physical volumes (PV), volume groups (VG), logical volumes (LV). PVs are partitions or disks;
   a VG pools their 4 MiB extents; an LV takes extents from the pool and shows up as /dev/VG/LV. */
'use strict';

(function () {
  const D = Disks;
  const root = (ctx) => ctx.user === 'root';
  const pad = (s, n) => String(s).padEnd(n);
  const PE = 4 * MiB;
  const lvmErr = (ctx, m) => ctx.err(`  ${m}\n`);
  const needRoot = (ctx, tool) => { if (!root(ctx)) { ctx.err('  WARNING: Running as a non-root user. Functionality may be unavailable.\n  /run/lock/lvm/P_global:aux: open failed: Permission denied\n'); return true; } return false; };
  const pvExtents = (pv, size) => Math.floor((size - MiB) / PE);
  const vgOf = (d, name) => d.lvm.vgs[name];
  const vgFree = (v) => v.pvs.reduce((a, p) => a + p.ext, 0) - Object.values(v.lvs).reduce((a, l) => a + l.ext, 0);
  const vgTotal = (v) => v.pvs.reduce((a, p) => a + p.ext, 0);
  const resolveLv = (sh, spec) => {
    const d = D.st(sh);
    const m = /^(?:\/dev\/(?:mapper\/)?)?([\w.+-]+?)[/-]([\w.+-]+)$/.exec(spec);
    const m2 = /^\/dev\/([\w.+-]+)\/([\w.+-]+)$/.exec(spec) || /^([\w.+-]+)\/([\w.+-]+)$/.exec(spec);
    const mm = m2 || /^\/dev\/mapper\/([\w.+]+)-([\w.+]+)$/.exec(spec);
    if (!mm) return null;
    const v = d.lvm.vgs[mm[1]];
    if (!v || !v.lvs[mm[2]]) return null;
    void m;
    return { vg: mm[1], lv: mm[2], v, l: v.lvs[mm[2]], path: `/dev/mapper/${mm[1]}-${mm[2]}` };
  };
  const extentsFor = (txt, v, current) => {      // -L / -l argument → { ext, rel } or error string
    const rel = /^[+-]/.test(txt) ? txt[0] : '';
    const body = rel ? txt.slice(1) : txt;
    let m;
    if ((m = /^(\d+)%(FREE|VG|PVS)$/i.exec(body))) { const base = /FREE/i.test(m[2]) ? vgFree(v) : vgTotal(v); return { ext: Math.floor(base * parseInt(m[1], 10) / 100), rel, pct: true }; }
    return null;
  };
  const sizeToExt = (ctx, str, byLetter) => {
    const rel = /^[+-]/.test(str) ? str[0] : '';
    const body = rel ? str.slice(1) : str;
    if (!byLetter) { if (!/^\d+$/.test(body)) return null; return { ext: parseInt(body, 10), rel }; }
    const s = D.parseSize(body, 'M'); if (!s) return null;
    return { ext: Math.ceil(s.bytes / PE), rel, bytes: s.bytes };
  };

  /* ---------- pvcreate / vgcreate / vgextend ---------- */
  async function pvInit(ctx, path, force) {
    const sh = ctx.shell, d = D.st(sh);
    const b = D.blk(sh, path);
    if (!b) { lvmErr(ctx, `Device ${path} not found.`); return null; }
    if (d.lvm.pvs[b.path]) { ctx.out(`  Physical volume "${b.path}" is already initialized\n`.replace('is already initialized', 'is already initialized')); return d.lvm.pvs[b.path]; }
    if (D.mountOfDev(sh, b)) { lvmErr(ctx, `Can't open ${b.path} exclusively.  Mounted filesystem?`); return null; }
    if (D.inUse(sh, b) === 'swap') { lvmErr(ctx, `Can't open ${b.path} exclusively.  Mounted filesystem?`); return null; }
    const fsr = d.fs[b.path];
    if (fsr && !force) {
      ctx.out(`WARNING: ${fsr.type} signature detected on ${b.path} at offset 1080. Wipe it? [y/n]: `);
      const ans = await ctx.term.readLine('');
      if (!/^y/i.test((ans || '').trim())) { ctx.out('\n  Aborted wiping of ' + fsr.type + '.\n  1 existing signature left on the device.\n'); return null; }
      ctx.out(`  Wiping ${fsr.type} signature on ${b.path}.\n`);
    }
    delete d.fs[b.path];
    const pv = { uuid: D.uuid().replace(/-/g, '').replace(/(.{6})(.{4})(.{4})(.{4})(.{4})(.{4})(.*)/, '$1-$2-$3-$4-$5-$6-$7').slice(0, 38), vg: null, size: b.size };
    d.lvm.pvs[b.path] = pv;
    ctx.out(`  Physical volume "${b.path}" successfully created.\n`);
    return pv;
  }
  register('pvcreate', async (ctx, args) => {
    const devs = args.filter(a => !a.startsWith('-')); const force = args.includes('-f') || args.includes('-y') || args.includes('--yes');
    if (!devs.length) { ctx.err('  Please enter a physical volume path.\n  Run `pvcreate --help\' for more information.\n'); return 3; }
    if (needRoot(ctx)) return 5;
    let code = 0;
    for (const p of devs) { const r = await pvInit(ctx, p, force); if (!r) code = 5; }
    D.syncDevNodes(ctx.shell);
    return code;
  }, 'pvcreate - initialize a disk or partition for use by LVM (make it a physical volume)\n\nUsage: sudo pvcreate DEVICE...      e.g. sudo pvcreate /dev/sdd1');
  register('vgcreate', async (ctx, args) => {
    const sh = ctx.shell, d = D.st(sh);
    const rest = args.filter(a => !a.startsWith('-'));
    const [name, ...devs] = rest;
    if (!name) { ctx.err('  Please provide volume group name and physical volumes\n  Run `vgcreate --help\' for more information.\n'); return 3; }
    if (!devs.length) { ctx.err('  Please enter a physical volume path.\n  Run `vgcreate --help\' for more information.\n'); return 3; }
    if (needRoot(ctx)) return 5;
    if (!/^[\w.+-]+$/.test(name)) { ctx.err(`  Volume group name "${name}" has invalid characters.\n`); return 3; }
    if (d.lvm.vgs[name]) { ctx.err(`  A volume group called ${name} already exists.\n`); return 5; }
    const pvs = [];
    for (const p of devs) {
      const b = D.blk(sh, p);
      if (!b) { ctx.err(`  Device ${p} not found.\n`); return 5; }
      let pv = d.lvm.pvs[b.path];
      if (pv && pv.vg) { ctx.err(`  Physical volume '${b.path}' is already in volume group '${pv.vg}'\n  Unable to add physical volume '${b.path}' to volume group '${name}'\n`); return 5; }
      if (!pv) { pv = await pvInit(ctx, p, args.includes('-f')); if (!pv) return 5; }
      pvs.push({ dev: b.path, pv });
    }
    d.lvm.vgs[name] = { pe: PE, pvs: pvs.map(x => ({ dev: x.dev, ext: pvExtents(x.pv, x.pv.size) })), lvs: {}, uuid: D.uuid() };
    for (const x of pvs) x.pv.vg = name;
    ctx.out(`  Volume group "${name}" successfully created\n`);
    D.syncDevNodes(sh);
    return 0;
  }, 'vgcreate - create a volume group (a pool of storage made from physical volumes)\n\nUsage: sudo vgcreate VGNAME PV...      e.g. sudo vgcreate vg01 /dev/sdd1');
  register('vgextend', async (ctx, args) => {
    const sh = ctx.shell, d = D.st(sh);
    const [name, ...devs] = args.filter(a => !a.startsWith('-'));
    if (!name || !devs.length) { ctx.err('  Please enter volume group name and physical volume(s)\n  Run `vgextend --help\' for more information.\n'); return 3; }
    if (needRoot(ctx)) return 5;
    const v = d.lvm.vgs[name];
    if (!v) { ctx.err(`  Volume group "${name}" not found\n  Cannot process volume group ${name}\n`); return 5; }
    for (const p of devs) {
      const b = D.blk(sh, p);
      if (!b) { ctx.err(`  Device ${p} not found.\n`); return 5; }
      let pv = d.lvm.pvs[b.path];
      if (pv && pv.vg) { ctx.err(`  Physical volume '${b.path}' is already in volume group '${pv.vg}'\n  Unable to add physical volume '${b.path}' to volume group '${name}'\n`); return 5; }
      if (!pv) { pv = await pvInit(ctx, p, args.includes('-f')); if (!pv) return 5; }
      pv.vg = name; v.pvs.push({ dev: b.path, ext: pvExtents(pv, pv.size) });
      ctx.out(`  Volume group "${name}" successfully extended\n`);
    }
    return 0;
  }, 'vgextend - add physical volumes to a volume group\n\nUsage: sudo vgextend VGNAME PV...      e.g. sudo vgextend vg01 /dev/sdd2');

  /* ---------- lvcreate / lvextend / lvresize / lvremove ---------- */
  register('lvcreate', async (ctx, args) => {
    const sh = ctx.shell, d = D.st(sh);
    let name = null, L = null, l = null; const rest = [];
    for (let i = 0; i < args.length; i++) { const a = args[i]; if (a === '-n' || a === '--name') name = args[++i]; else if (a.startsWith('--name=')) name = a.slice(7); else if (a === '-L' || a === '--size') L = args[++i]; else if (a.startsWith('--size=')) L = a.slice(7); else if (a === '-l' || a === '--extents') l = args[++i]; else if (a.startsWith('--extents=')) l = a.slice(10); else if (a === '-y' || a === '--yes' || a === '-W' || a === '-Z') { if (a === '-W' || a === '-Z') i++; } else if (!a.startsWith('-')) rest.push(a); }
    const vgName = rest[0] && rest[0].replace(/^\/dev\//, '');
    if (!vgName) { ctx.err('  Please specify a logical volume to act on\n  Run `lvcreate --help\' for more information.\n'); return 3; }
    if (L === null && l === null) { ctx.err('  Please specify either size or extents (not both).\n  Run `lvcreate --help\' for more information.\n'); return 3; }
    if (needRoot(ctx)) return 5;
    const v = d.lvm.vgs[vgName];
    if (!v) { ctx.err(`  Volume group "${vgName}" not found.\n  Cannot process volume group ${vgName}\n`); return 5; }
    let ext;
    if (L !== null) { const r = sizeToExt(ctx, L, true); if (!r) { ctx.err(`  Invalid argument for --size: ${L}\n  Error during parsing of command line.\n`); return 3; } ext = r.ext; if (r.bytes % PE) ctx.out(`  Rounding up size to full physical extent ${(ext * 4).toFixed(2)} MiB\n`); }
    else { const pc = extentsFor(l, v, 0); if (pc) ext = pc.ext; else { const r = sizeToExt(ctx, l, false); if (!r) { ctx.err(`  Invalid argument for --extents: ${l}\n  Error during parsing of command line.\n`); return 3; } ext = r.ext; } }
    if (ext < 1) { ctx.err('  Volume size must be at least one extent.\n'); return 5; }
    if (!name) { let n = 0; while (v.lvs['lvol' + n]) n++; name = 'lvol' + n; }
    if (v.lvs[name]) { ctx.err(`  Logical Volume "${name}" already exists in volume group "${vgName}"\n`); return 5; }
    if (ext > vgFree(v)) { ctx.err(`  Volume group "${vgName}" has insufficient free space (${vgFree(v)} extents): ${ext} required.\n`); return 5; }
    v.lvs[name] = { ext, uuid: D.uuid(), minor: 0 };
    ctx.out(`  Logical volume "${name}" created.\n`);
    D.syncDevNodes(sh);
    return 0;
  }, 'lvcreate - create a logical volume in a volume group\n\nUsage: sudo lvcreate -n NAME -L SIZE VGNAME      e.g. sudo lvcreate -n lv01 -L 128M vg01\n       sudo lvcreate -n NAME -l 100%FREE VGNAME     use all remaining space\n\nThen make a file system on /dev/VGNAME/NAME and mount it.');
  const resizeLv = async (ctx, args, only) => {
    const sh = ctx.shell, d = D.st(sh);
    let L = null, l = null, rs = false; const rest = [];
    for (let i = 0; i < args.length; i++) { const a = args[i]; if (a === '-L' || a === '--size') L = args[++i]; else if (a.startsWith('--size=')) L = a.slice(7); else if (a === '-l' || a === '--extents') l = args[++i]; else if (a.startsWith('--extents=')) l = a.slice(10); else if (a === '-r' || a === '--resizefs') rs = true; else if (a === '-y') continue; else if (!a.startsWith('-')) rest.push(a); }
    if (!rest[0]) { ctx.err('  Please provide the logical volume name\n  Run `lvextend --help\' for more information.\n'); return 3; }
    if (L === null && l === null) { ctx.err('  Please specify either size or extents.\n  Run `lvextend --help\' for more information.\n'); return 3; }
    if (needRoot(ctx)) return 5;
    const t = resolveLv(sh, rest[0]);
    if (!t) { ctx.err(`  Failed to find logical volume "${rest[0].replace(/^\/dev\//, '')}"\n`); return 5; }
    const { v, l: lv } = t;
    let target;
    const arg = L !== null ? L : l;
    const rel = /^[+-]/.test(arg) ? arg[0] : '';
    let delta;
    if (L !== null) { const r = sizeToExt(ctx, L, true); if (!r) { ctx.err(`  Invalid argument for --size: ${L}\n  Error during parsing of command line.\n`); return 3; } delta = r.ext; }
    else { const pc = extentsFor(l, v, lv.ext); if (pc) delta = pc.ext; else { const r = sizeToExt(ctx, l, false); if (!r) { ctx.err(`  Invalid argument for --extents: ${l}\n  Error during parsing of command line.\n`); return 3; } delta = r.ext; } }
    if (L === null && /^\+?\d+%FREE$/i.test(l) && rel === '') delta = Math.floor(vgFree(v) * parseInt(l, 10) / 100) + lv.ext;
    target = rel === '+' ? lv.ext + delta : rel === '-' ? lv.ext - delta : delta;
    if (only === 'extend' && target < lv.ext) { ctx.err(`  New size (${target} extents) matches existing size (${lv.ext} extents).\n  Run \`lvextend --help' for more information.\n`.replace('matches existing size', 'is smaller than existing size').replace('New size', 'New size given')); ctx.err(`  Size of logical volume ${t.vg}/${t.lv} cannot be reduced here; use lvreduce.\n`); return 5; }
    if (target === lv.ext) { ctx.err(`  New size (${target} extents) matches existing size (${lv.ext} extents).\n  Run \`lvextend --help' for more information.\n`.replace(/lvextend/g, only === 'extend' ? 'lvextend' : 'lvresize')); return 5; }
    if (target - lv.ext > vgFree(v)) { ctx.err(`  Insufficient free space: ${target - lv.ext} extents needed, but only ${vgFree(v)} available\n`); return 5; }
    if (target < lv.ext) {
      const fsr = d.fs[t.path]; if (fsr && fsr.type === 'xfs') { ctx.err('  File system xfs found on ' + t.vg + '/' + t.lv + '.\n  File system reduce is not supported. See --resizefs.\n  Error: shrinking an XFS file system is not possible.\n'); return 5; }
    }
    ctx.out(`  Size of logical volume ${t.vg}/${t.lv} changed from ${(lv.ext * 4).toFixed(2)} MiB (${lv.ext} extents) to ${(target * 4).toFixed(2)} MiB (${target} extents).\n`);
    lv.ext = target;
    ctx.out(`  Logical volume ${t.vg}/${t.lv} successfully resized.\n`);
    if (rs) {
      const fsr = d.fs[t.path];
      if (fsr && fsr.type === 'xfs') { const m = D.mountOfDev(sh, D.blk(sh, t.path)); if (m) await Commands.xfs_growfs.fn(ctx, [m.mp]); }
      else if (fsr && fsr.type.startsWith('ext')) await Commands.resize2fs.fn(ctx, [t.path]);
    }
    return 0;
  };
  register('lvextend', (ctx, args) => resizeLv(ctx, args, 'extend'), 'lvextend - add space to a logical volume\n\nUsage: sudo lvextend -L +500M /dev/vg01/lv01        add 500 MiB   (without the + it means "make it exactly this big")\n       sudo lvextend -L +500M -r /dev/vg01/lv01     ...and grow the file system in the same step\n       sudo lvextend -l +100%FREE /dev/vg01/lv01    use all free space\n\nThe file system inside the volume is NOT enlarged automatically: use xfs_growfs (XFS) or resize2fs (ext4), or add -r.');
  register('lvresize', (ctx, args) => resizeLv(ctx, args, 'resize'), 'lvresize - resize a logical volume (grow or shrink)\n\nUsage: sudo lvresize -L SIZE|+SIZE [-r] /dev/VG/LV');
  register('lvremove', async (ctx, args) => {
    const sh = ctx.shell, d = D.st(sh);
    const targets = args.filter(a => !a.startsWith('-')); const yes = args.includes('-f') || args.includes('-y');
    if (!targets.length) { ctx.err('  Please enter a logical volume path.\n'); return 3; }
    if (needRoot(ctx)) return 5;
    for (const spec of targets) {
      const t = resolveLv(sh, spec);
      if (!t) { ctx.err(`  Failed to find logical volume "${spec.replace(/^\/dev\//, '')}"\n`); return 5; }
      if (D.mountOfDev(sh, D.blk(sh, t.path))) { ctx.err(`  Logical volume ${t.vg}/${t.lv} contains a filesystem in use.\n`); return 5; }
      if (!yes) { ctx.out(`Do you really want to remove active logical volume ${t.vg}/${t.lv}? [y/n]: `); const a = await ctx.term.readLine(''); if (!/^y/i.test((a || '').trim())) { ctx.out('  Logical volume ' + t.vg + '/' + t.lv + ' not removed.\n'); continue; } }
      delete t.v.lvs[t.lv]; delete d.fs[t.path];
      ctx.out(`  Logical volume "${t.lv}" successfully removed.\n`);
    }
    D.syncDevNodes(sh);
    return 0;
  }, 'lvremove - remove a logical volume (destroys its data)\n\nUsage: sudo lvremove /dev/VG/LV');
  register('vgremove', async (ctx, args) => {
    const sh = ctx.shell, d = D.st(sh);
    const name = args.filter(a => !a.startsWith('-'))[0]; if (needRoot(ctx)) return 5;
    const v = d.lvm.vgs[name]; if (!v) { ctx.err(`  Volume group "${name}" not found\n  Cannot process volume group ${name}\n`); return 5; }
    if (Object.keys(v.lvs).length) { ctx.err(`  Logical volume ${name}/${Object.keys(v.lvs)[0]} in use.\n  Cannot remove volume group ${name}: it still has logical volumes.\n`); return 5; }
    for (const p of v.pvs) if (d.lvm.pvs[p.dev]) d.lvm.pvs[p.dev].vg = null;
    delete d.lvm.vgs[name]; ctx.out(`  Volume group "${name}" successfully removed\n`); D.syncDevNodes(sh); return 0;
  }, 'vgremove - remove a volume group (it must have no logical volumes)');
  register('pvremove', async (ctx, args) => {
    const sh = ctx.shell, d = D.st(sh);
    if (needRoot(ctx)) return 5;
    for (const p of args.filter(a => !a.startsWith('-'))) { const b = D.blk(sh, p); const pv = b && d.lvm.pvs[b.path]; if (!pv) { ctx.err(`  Device ${p} not found.\n`); return 5; } if (pv.vg) { ctx.err(`  PV ${b.path} is used by VG ${pv.vg}.\n`); return 5; } delete d.lvm.pvs[b.path]; ctx.out(`  Labels on physical volume "${b.path}" successfully wiped.\n`); }
    return 0;
  }, 'pvremove - remove LVM labels from a physical volume');
  register('vgreduce', async (ctx, args) => { ctx.err('  vgreduce is not supported in this lab.\n'); return 5; }, 'vgreduce - remove a physical volume from a volume group');

  /* ---------- reports ---------- */
  const report = (ctx, head, rows, right) => {
    if (!rows.length) return;
    const w = head.map((h, i) => Math.max(h.length, ...rows.map(r => String(r[i]).length)));
    ctx.out('  ' + head.map((h, i) => (right.includes(i) ? String(h).padStart(w[i]) : pad(h, w[i]))).join(' ') + ' \n');
    for (const r of rows) ctx.out('  ' + r.map((c, i) => (right.includes(i) ? String(c).padStart(w[i]) : pad(c, w[i]))).join(' ') + ' \n');
  };
  register('pvs', async (ctx) => {
    const d = D.st(ctx.shell); if (needRoot(ctx)) return 5;
    const rows = Object.entries(d.lvm.pvs).sort().map(([dev, pv]) => { const v = pv.vg ? d.lvm.vgs[pv.vg] : null; const slot = v ? v.pvs.find(p => p.dev === dev) : null; const used = v ? Object.values(v.lvs).reduce((a, l) => a + l.ext, 0) : 0; const free = slot ? Math.max(0, slot.ext - (v.pvs.length === 1 ? used : Math.min(slot.ext, Math.max(0, used - v.pvs.slice(0, v.pvs.indexOf(slot)).reduce((a, p) => a + p.ext, 0))))) : Math.floor((pv.size - MiB) / PE); return [dev, pv.vg || '', 'lvm2', 'a--', D.lvmSize((pv.size - MiB) / MiB), D.lvmSize(free * 4)]; });
    report(ctx, ['PV', 'VG', 'Fmt', 'Attr', 'PSize', 'PFree'], rows, [4, 5]);
    return 0;
  }, 'pvs - report on physical volumes');
  register('vgs', async (ctx) => {
    const d = D.st(ctx.shell); if (needRoot(ctx)) return 5;
    const rows = Object.entries(d.lvm.vgs).sort().map(([n, v]) => [n, String(v.pvs.length), String(Object.keys(v.lvs).length), '0', 'wz--n-', D.lvmSize(vgTotal(v) * 4), D.lvmSize(vgFree(v) * 4)]);
    report(ctx, ['VG', '#PV', '#LV', '#SN', 'Attr', 'VSize', 'VFree'], rows, [1, 2, 3, 5, 6]);
    return 0;
  }, 'vgs - report on volume groups');
  register('lvs', async (ctx) => {
    const sh = ctx.shell, d = D.st(sh); if (needRoot(ctx)) return 5;
    const rows = []; for (const [vn, v] of Object.entries(d.lvm.vgs).sort()) for (const [ln, l] of Object.entries(v.lvs).sort()) { const open = D.mountOfDev(sh, { path: `/dev/mapper/${vn}-${ln}` }) ? 'o' : '-'; rows.push([ln, vn, `-wi-a${open}----`, D.lvmSize(l.ext * 4), '', '', '', '', '', '', '', '']); }
    report(ctx, ['LV', 'VG', 'Attr', 'LSize', 'Pool', 'Origin', 'Data%', 'Meta%', 'Move', 'Log', 'Cpy%Sync', 'Convert'], rows, [3]);
    return 0;
  }, 'lvs - report on logical volumes');
  register('pvdisplay', async (ctx, args) => { const d = D.st(ctx.shell); if (needRoot(ctx)) return 5; for (const [dev, pv] of Object.entries(d.lvm.pvs)) { const v = pv.vg ? d.lvm.vgs[pv.vg] : null; const ext = Math.floor((pv.size - MiB) / PE); ctx.out(`  --- Physical volume ---\n  PV Name               ${dev}\n  VG Name               ${pv.vg || ''}\n  PV Size               ${D.lvmSize((pv.size - MiB) / MiB).replace('g', ' GiB').replace('m', ' MiB')} / not usable 4.00 MiB\n  Allocatable           yes\n  PE Size               4.00 MiB\n  Total PE              ${ext}\n  PV UUID               ${pv.uuid}\n\n`); void v; } return 0; }, 'pvdisplay - display physical volume details');
  register('vgdisplay', async (ctx, args) => { const d = D.st(ctx.shell); if (needRoot(ctx)) return 5; for (const [n, v] of Object.entries(d.lvm.vgs)) { ctx.out(`  --- Volume group ---\n  VG Name               ${n}\n  Format                lvm2\n  VG Access             read/write\n  VG Status             resizable\n  Cur LV                ${Object.keys(v.lvs).length}\n  Cur PV                ${v.pvs.length}\n  VG Size               ${D.lvmSize(vgTotal(v) * 4).replace('g', ' GiB').replace('m', ' MiB')}\n  PE Size               4.00 MiB\n  Total PE              ${vgTotal(v)}\n  Alloc PE / Size       ${vgTotal(v) - vgFree(v)} / ${((vgTotal(v) - vgFree(v)) * 4).toFixed(2)} MiB\n  Free  PE / Size       ${vgFree(v)} / ${(vgFree(v) * 4).toFixed(2)} MiB\n  VG UUID               ${v.uuid}\n\n`); } return 0; }, 'vgdisplay - display volume group details');
  register('lvdisplay', async (ctx, args) => { const d = D.st(ctx.shell); if (needRoot(ctx)) return 5; for (const [vn, v] of Object.entries(d.lvm.vgs)) for (const [ln, l] of Object.entries(v.lvs)) ctx.out(`  --- Logical volume ---\n  LV Path                /dev/${vn}/${ln}\n  LV Name                ${ln}\n  VG Name                ${vn}\n  LV UUID                ${l.uuid}\n  LV Write Access        read/write\n  LV Status              available\n  LV Size                ${(l.ext * 4).toFixed(2)} MiB\n  Current LE             ${l.ext}\n  Block device           253:${l.minor}\n\n`); return 0; }, 'lvdisplay - display logical volume details');
})();
