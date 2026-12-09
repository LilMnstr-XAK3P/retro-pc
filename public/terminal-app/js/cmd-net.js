/* Networking: one Ethernet interface (ens3) plus loopback, routes, ping, name resolution (/etc/hosts + a lab DNS),
   ip / ss / hostnamectl / netplan / nmcli / networkctl, and the old net-tools (ifconfig, netstat, route) once installed.
   The lab network is 192.168.50.0/24: this machine .10, serverb .11, servera .12, the gateway/DNS .254. */
'use strict';

window.REMOTE_HOSTS.servera.ip = '192.168.50.12';
window.REMOTE_HOSTS.gateway = { ip: '192.168.50.254', fqdn: 'gateway.lab.example.com', exports: {}, router: true };
window.NET_EXTERNAL = { '1.1.1.1': 11, '8.8.8.8': 14, '9.9.9.9': 16 };
window.NET_DNS_EXTRA = { 'archive.ubuntu.com': '91.189.91.83', 'example.com': '93.184.216.34', 'google.com': '142.250.80.46', 'ubuntu.com': '185.125.190.20', 'flathub.org': '151.101.1.91' };

const Net = {
  st(shell) {
    if (!shell.sys.net) shell.sys.net = {
      ifaces: {
        lo: { up: true, mac: '00:00:00:00:00:00', addrs: ['127.0.0.1/8'], mtu: 65536 },
        ens3: { up: true, mac: '52:54:00:12:34:56', addrs: ['192.168.50.10/24'], mtu: 1500, dhcp: false, gw: '192.168.50.254', altname: 'enp0s3' },
      },
      routes: [], dns: ['192.168.50.254'], search: ['lab.example.com'], hostname: 'linuxlab',
      nm: null, applied: 'netplan',
    };
    return shell.sys.net;
  },
  cidr(a) { const [ip, p] = a.split('/'); return { ip, prefix: parseInt(p, 10) }; },
  ip2n(ip) { return ip.split('.').reduce((a, o) => a * 256 + (parseInt(o, 10) & 255), 0); },
  n2ip(n) { return [n / 16777216 & 255, n / 65536 & 255, n / 256 & 255, n & 255].join('.'); },
  mask(p) { return p === 0 ? 0 : (0xffffffff << (32 - p)) >>> 0; },
  network(ip, p) { return (this.ip2n(ip) & this.mask(p)) >>> 0; },
  bcast(ip, p) { return ((this.network(ip, p)) | (~this.mask(p) >>> 0)) >>> 0; },
  validIp(s) { return /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.test(s) && s.split('.').every(x => +x <= 255); },
  validCidr(s) { const m = /^(.+)\/(\d{1,2})$/.exec(s); return !!m && this.validIp(m[1]) && +m[2] <= 32; },
  linkLocal(mac) { const b = mac.split(':').map(x => parseInt(x, 16)); b[0] ^= 2; const g = (hi, lo) => ((hi << 8) | lo).toString(16); return `fe80::${g(b[0], b[1])}:${g(0, 255)}:${g(254, b[3])}:${g(b[4], b[5])}/64`; },
  // routes derived from the live interface state
  routes(shell) {
    const n = this.st(shell); const out = [];
    for (const [name, i] of Object.entries(n.ifaces)) {
      if (name === 'lo' || !i.up) continue;
      for (const a of i.addrs) { const { ip, prefix } = this.cidr(a); out.push({ dst: `${this.n2ip(this.network(ip, prefix))}/${prefix}`, dev: name, proto: 'kernel', scope: 'link', src: ip }); }
      if (i.gw) out.push({ dst: 'default', via: i.gw, dev: name, proto: i.dhcp ? 'dhcp' : 'static', metric: i.dhcp ? 100 : null });
    }
    for (const r of n.routes) out.push(r);
    return out.sort((a, b) => (a.dst === 'default' ? -1 : 0) - (b.dst === 'default' ? -1 : 0));
  },
  ownIps(shell) { const n = this.st(shell); return Object.values(n.ifaces).filter(i => i.up).flatMap(i => i.addrs.map(a => a.split('/')[0])); },
  primary(shell) { const i = this.st(shell).ifaces.ens3; return i.up && i.addrs.length ? i.addrs[0].split('/')[0] : null; },
  // can we reach ip right now?  -> { ok, ms, why }
  reach(shell, ip) {
    const n = this.st(shell);
    if (/^127\./.test(ip) || this.ownIps(shell).includes(ip)) return { ok: true, ms: 0.04 };
    const nic = n.ifaces.ens3;
    if (!nic.up) return { ok: false, why: 'unreachable' };
    const inSubnet = nic.addrs.some(a => { const { ip: m, prefix } = this.cidr(a); return this.network(ip, prefix) === this.network(m, prefix); });
    const known = Object.values(window.REMOTE_HOSTS).find(h => h.ip === ip);
    if (inSubnet) { if (known && !known.down) return { ok: true, ms: 0.25 + (this.ip2n(ip) % 40) / 100, host: known }; return { ok: false, why: 'host' }; }
    if (!nic.gw) return { ok: false, why: 'unreachable' };
    if (window.NET_EXTERNAL[ip]) return { ok: true, ms: window.NET_EXTERNAL[ip] + 0.4 };
    if (Object.values(window.NET_DNS_EXTRA).includes(ip)) return { ok: true, ms: 28.3 };
    return { ok: false, why: 'timeout' };
  },
  /* name resolution: /etc/hosts first, then the lab DNS (via the nameserver from the interface config) */
  hostsLookup(shell, name) {
    const f = shell.fs.lookup('/etc/hosts');
    if (f && f.type === 'file') for (const l of f.content.split('\n')) { const w = l.replace(/#.*/, '').trim().split(/\s+/); if (w.length > 1 && w.slice(1).includes(name)) return w[0]; }
    return null;
  },
  dnsLookup(shell, name, noSearch) {
    const n = this.st(shell);
    if (!n.dns.length || shell.sys.dnsDown) return { err: 'timeout' };
    if (!this.reach(shell, n.dns[0]).ok) return { err: 'timeout' };
    const cands = noSearch || name.includes('.') ? [name] : [name, ...n.search.map(s => `${name}.${s}`)];
    for (const c of cands) {
      const short = c.replace(/\.lab\.example\.com\.?$/, '').replace(/\.$/, '');
      if (/\.lab\.example\.com\.?$/.test(c) || (!c.includes('.') && false)) { const h = window.REMOTE_HOSTS[short]; if (h) return { ip: h.ip, fqdn: h.fqdn, remote: h }; }
      if (window.NET_DNS_EXTRA[c.replace(/\.$/, '')]) return { ip: window.NET_DNS_EXTRA[c.replace(/\.$/, '')], fqdn: c.replace(/\.$/, '') + '.' };
      if (c === 'linuxlab.lab.example.com') return { ip: this.primary(shell), fqdn: c };
    }
    return { err: 'nxdomain' };
  },
  resolve(shell, name) {
    if (this.validIp(name)) { const h = Object.values(window.REMOTE_HOSTS).find(x => x.ip === name); return { ip: name, remote: !!h && !this.ownIps(shell).includes(name), host: h }; }
    if (name === 'localhost') return { ip: '127.0.0.1', remote: false };
    const hip = this.hostsLookup(shell, name);
    if (hip) { const h = Object.values(window.REMOTE_HOSTS).find(x => x.ip === hip); return { ip: hip, remote: !!h && !this.ownIps(shell).includes(hip), host: h, via: 'hosts' }; }
    if (name === shell.env.HOSTNAME) return { ip: this.primary(shell) || '127.0.1.1', remote: false };
    const r = this.dnsLookup(shell, name);
    if (r.ip) return { ip: r.ip, remote: !!r.remote, host: r.remote, via: 'dns', fqdn: r.fqdn };
    return null;
  },
  hostOf(shell, ip) { return Object.values(window.REMOTE_HOSTS).find(h => h.ip === ip) || null; },

  // is `port` open on `ip` right now? -> { open, name, banner, users, local, host, why }
  // Used by ping/ss already go through reach(); this is the extra bit nmap, python's socket module,
  // and curl need: which service (if any) is actually listening.
  portOpen(shell, ip, port) {
    if (/^127\./.test(ip) || this.ownIps(shell).includes(ip)) {
      const l = (window.Systemd ? Systemd.listeners(shell) : []).find(x => x.port === port);
      if (!l) return { open: false, local: true };
      const name = l.unit.replace(/\.service$/, '').replace(/^(apache2|nginx)$/, 'http');
      return { open: true, local: true, name, banner: `(local ${name} service)` };
    }
    const reach = this.reach(shell, ip);
    if (!reach.ok) return { open: false, why: reach.why };
    const rh = reach.host || this.hostOf(shell, ip);
    if (!rh) return { open: false, why: 'host' };
    const svc = rh.services && rh.services[port];
    if (!svc) return { open: false, host: rh };
    if (port === 22 && rh.sshDown) return { open: false, host: rh };
    return { open: true, name: svc.name, banner: svc.banner, users: svc.users, host: rh };
  },
};
window.Net = Net;
// the NFS code resolves through the same machinery
Disks.resolveHost = function (shell, name) { const r = Net.resolve(shell, name); return r ? r.ip : null; };

window.SYS_INIT.push(function seedNet(shell) {
  Net.st(shell);
  const n = Net.st(shell);
  for (const f of [['/etc/hostname', 'linuxlab\n']]) { const nd = shell.fs.lookup(f[0]); if (nd) nd.content = f[1]; }
  shell.env.HOSTNAME = 'linuxlab';
});
window.FS_SEEDS.push(function seedNetFiles(fs, mk, mkfile) {
  mk('/etc/netplan');
  mkfile('/etc/netplan/00-installer-config.yaml', '# This is the network config written by \'subiquity\'\nnetwork:\n  version: 2\n  ethernets:\n    ens3:\n      addresses:\n        - 192.168.50.10/24\n      routes:\n        - to: default\n          via: 192.168.50.254\n      nameservers:\n        addresses: [192.168.50.254]\n        search: [lab.example.com]\n', { mode: 0o600 });
  mkfile('/etc/hosts', '127.0.0.1 localhost\n127.0.1.1 linuxlab\n\n# The following lines are desirable for IPv6 capable hosts\n::1 ip6-localhost ip6-loopback\nfe00::0 ip6-localnet\nff00::0 ip6-mcastprefix\nff02::1 ip6-allnodes\nff02::2 ip6-allrouters\n', { mode: 0o644 });
  mkfile('/etc/hostname', 'linuxlab\n', { mode: 0o644 });
  mkfile('/etc/resolv.conf', '# This is /run/systemd/resolve/stub-resolv.conf managed by man:systemd-resolved(8).\n# Do not edit.\n\nnameserver 127.0.0.53\noptions edns0 trust-ad\nsearch lab.example.com\n', { mode: 0o644 });
  mkfile('/etc/nsswitch.conf', '# /etc/nsswitch.conf\npasswd:         files systemd\ngroup:          files systemd\nshadow:         files\ngshadow:        files\n\nhosts:          files dns\nnetworks:       files\n\nprotocols:      db files\nservices:       db files\nethers:         db files\nrpc:            db files\n', { mode: 0o644 });
});

(function () {
  const root = (ctx) => ctx.user === 'root';
  const pad = (s, n) => String(s).padEnd(n);
  const lpad = (s, n) => String(s).padStart(n);

  /* ----- apply configuration to the live interface (netplan apply / nmcli up) ----- */
  Net.netplanFiles = (shell) => { const d = shell.fs.lookup('/etc/netplan'); return d ? Object.entries(d.children).filter(([n, nd]) => /\.yaml$/.test(n) && nd.type === 'file').sort().map(([n, nd]) => ({ path: '/etc/netplan/' + n, text: nd.content })) : []; };
  Net.netplanMerged = (shell) => {
    const merged = {}; const errs = [];
    for (const f of Net.netplanFiles(shell)) {
      const y = Yaml.parse(f.text);
      if (y.error) { errs.push(`${f.path}:${y.line}:1: Invalid YAML: ${y.error.split('\n')[0]}`); continue; }
      const eth = y.data && y.data.network && y.data.network.ethernets;
      if (y.data && y.data.network && y.data.network.version !== 2) errs.push(`${f.path}: Invalid YAML: network version must be 2`);
      if (eth) for (const [k, v] of Object.entries(eth)) merged[k] = { ...(merged[k] || {}), ...v };
    }
    return { merged, errs };
  };
  Net.applyNetplan = (shell) => {
    const { merged, errs } = Net.netplanMerged(shell);
    if (errs.length) return { errs };
    const n = Net.st(shell);
    for (const [name, c] of Object.entries(merged)) {
      const i = n.ifaces[name]; if (!i) continue;
      const bad = (c.addresses || []).find(a => !Net.validCidr(String(a)));
      if (bad) return { errs: [`Error in network definition: invalid address '${bad}'`] };
      i.dhcp = !!c.dhcp4;
      i.addrs = i.dhcp && !(c.addresses || []).length ? ['192.168.50.10/24'] : (c.addresses || []).map(String);
      const def = (c.routes || []).find(r => r.to === 'default' || r.to === '0.0.0.0/0');
      i.gw = c.gateway4 || (def && def.via) || (i.dhcp ? '192.168.50.254' : null);
      if (c.nameservers && c.nameservers.addresses) { n.dns = c.nameservers.addresses.map(String); if (c.nameservers.search) n.search = [].concat(c.nameservers.search); }
    }
    n.applied = 'netplan';
    return { errs: [] };
  };
  Net.nmStore = (shell) => { const n = Net.st(shell); if (!n.nm) n.nm = { 'Wired connection 1': { device: 'ens3', method: 'manual', addresses: ['192.168.50.10/24'], gateway: '192.168.50.254', dns: ['192.168.50.254'], uuid: D_uuid(), active: true } }; return n.nm; };
  const D_uuid = () => Disks.uuid();

  /* ================= ip ================= */
  function ipAddrShow(ctx, o, dev) {
    const n = Net.st(ctx.shell); let idx = 0;
    const entries = Object.entries(n.ifaces);
    const lines = [];
    for (const [name, i] of entries) {
      idx++;
      if (dev && dev !== name) continue;
      const flags = name === 'lo' ? `<LOOPBACK${i.up ? ',UP,LOWER_UP' : ''}>` : `<BROADCAST,MULTICAST${i.up ? ',UP,LOWER_UP' : ''}>`;
      const state = name === 'lo' ? 'UNKNOWN' : i.up ? 'UP' : 'DOWN';
      if (o.br) {
        const a = [...i.addrs.filter(x => !o.v6only), ...(i.up && name !== 'lo' ? [Net.linkLocal(i.mac)] : (name === 'lo' ? ['::1/128'] : []))];
        lines.push(`${pad(name, 16)} ${pad(state, 14)} ${(o.v4only ? i.addrs : a).join(' ')}`);
        continue;
      }
      lines.push(`${idx}: ${name}: ${flags} mtu ${i.mtu} qdisc ${name === 'lo' ? 'noqueue' : 'fq_codel'} state ${state} group default qlen 1000`);
      lines.push(`    link/${name === 'lo' ? 'loopback' : 'ether'} ${i.mac} brd ${name === 'lo' ? '00:00:00:00:00:00' : 'ff:ff:ff:ff:ff:ff'}`);
      if (i.altname) lines.push(`    altname ${i.altname}`);
      for (const a of i.addrs) { const { ip, prefix } = Net.cidr(a); lines.push(`    inet ${a}${name === 'lo' ? '' : ` brd ${Net.n2ip(Net.bcast(ip, prefix))}`} scope ${name === 'lo' ? 'host' : 'global'}${i.dhcp ? ' dynamic' : ''} ${name}`); lines.push(`       valid_lft ${i.dhcp ? '3600sec' : 'forever'} preferred_lft ${i.dhcp ? '3600sec' : 'forever'}`); }
      if (!o.v4only && i.up) { lines.push(`    inet6 ${name === 'lo' ? '::1/128' : Net.linkLocal(i.mac)} scope ${name === 'lo' ? 'host' : 'link'} `); lines.push('       valid_lft forever preferred_lft forever'); }
    }
    if (dev && !lines.length) { ctx.err(`Device "${dev}" does not exist.\n`); return 1; }
    ctx.out(lines.join('\n') + '\n');
    return 0;
  }
  register('ip', async (ctx, argv) => {
    const sh = ctx.shell; const n = Net.st(sh);
    const o = { br: false, v4only: false, v6only: false }; const rest = [];
    for (const a of argv) { if (a === '-br' || a === '-brief') o.br = true; else if (a === '-4') o.v4only = true; else if (a === '-6') o.v6only = true; else if (a === '-c' || a === '-color' || a === '-s' || a === '-stats' || a === '-o' || a === '-d' || a === '-a') continue; else rest.push(a); }
    const obj = rest[0] || 'addr'; const sub = rest[1];
    const need = () => { if (!root(ctx)) { ctx.err('RTNETLINK answers: Operation not permitted\n'); return true; } return false; };
    const iface = (name) => n.ifaces[name];
    const kw = (arr, key) => { const i = arr.indexOf(key); return i >= 0 ? arr[i + 1] : null; };
    if (/^a(ddr(ess)?)?$/.test(obj)) {
      const verb = sub || 'show';
      if (['show', 'list', 'lst', 'l', 's'].includes(verb) || !['add', 'del', 'delete', 'flush', 'change'].includes(verb)) { const dev = kw(rest, 'dev') || (verb !== 'show' && !['show', 'list', 'lst', 'l', 's'].includes(verb) ? verb : null) || (rest[2] && !rest[2].startsWith('dev') ? rest[2] : null); return ipAddrShow(ctx, o, kw(rest, 'dev') || dev); }
      if (need()) return 2;
      if (verb === 'add') {
        const addr = rest[2], dev = kw(rest, 'dev');
        if (!addr || !dev) { ctx.err('Usage: ip address add IFADDR dev IFNAME\n'); return 1; }
        if (!Net.validCidr(addr.includes('/') ? addr : addr + '/32')) { ctx.err(`Error: any valid prefix is expected rather than "${addr}".\n`); return 1; }
        const i = iface(dev); if (!i) { ctx.err(`Cannot find device "${dev}"\n`); return 1; }
        const full = addr.includes('/') ? addr : addr + '/32';
        if (i.addrs.includes(full)) { ctx.err('RTNETLINK answers: File exists\n'); return 2; }
        i.addrs.push(full); n.applied = 'runtime'; return 0;
      }
      if (verb === 'del' || verb === 'delete') {
        const addr = rest[2], dev = kw(rest, 'dev'); const i = iface(dev);
        if (!i) { ctx.err(`Cannot find device "${dev}"\n`); return 1; }
        const k = i.addrs.indexOf(addr.includes('/') ? addr : addr + '/32');
        if (k < 0) { ctx.err('RTNETLINK answers: Cannot assign requested address\n'); return 2; }
        i.addrs.splice(k, 1); return 0;
      }
      if (verb === 'flush') { const i = iface(kw(rest, 'dev')); if (i) i.addrs = []; return 0; }
      return 0;
    }
    if (/^l(ink)?$/.test(obj)) {
      if (sub === 'set') {
        if (need()) return 2;
        const dev = kw(rest, 'dev') || rest[2]; const i = iface(dev); if (!i) { ctx.err(`Cannot find device "${dev}"\n`); return 1; }
        if (rest.includes('up')) i.up = true; else if (rest.includes('down')) { if (dev === 'lo') { i.up = false; } else i.up = false; }
        const mtu = kw(rest, 'mtu'); if (mtu) i.mtu = parseInt(mtu, 10);
        return 0;
      }
      const lines = []; let idx = 0;
      for (const [name, i] of Object.entries(n.ifaces)) {
        idx++;
        if (sub === 'show' && rest[2] === 'dev' && rest[3] !== name) continue;
        const flags = name === 'lo' ? `<LOOPBACK${i.up ? ',UP,LOWER_UP' : ''}>` : `<BROADCAST,MULTICAST${i.up ? ',UP,LOWER_UP' : ''}>`;
        if (o.br) { lines.push(`${pad(name, 16)} ${pad(name === 'lo' ? 'UNKNOWN' : i.up ? 'UP' : 'DOWN', 14)} ${i.mac} ${flags}`); continue; }
        lines.push(`${idx}: ${name}: ${flags} mtu ${i.mtu} qdisc ${name === 'lo' ? 'noqueue' : 'fq_codel'} state ${name === 'lo' ? 'UNKNOWN' : i.up ? 'UP' : 'DOWN'} mode DEFAULT group default qlen 1000`);
        lines.push(`    link/${name === 'lo' ? 'loopback' : 'ether'} ${i.mac} brd ${name === 'lo' ? '00:00:00:00:00:00' : 'ff:ff:ff:ff:ff:ff'}${i.altname ? `\n    altname ${i.altname}` : ''}`);
      }
      ctx.out(lines.join('\n') + '\n');
      return 0;
    }
    if (/^r(oute)?$/.test(obj)) {
      const verb = sub || 'show';
      if (['show', 'list', 'ls'].includes(verb)) { for (const r of Net.routes(sh)) ctx.out(r.dst === 'default' ? `default via ${r.via} dev ${r.dev} proto ${r.proto}${r.metric ? ` metric ${r.metric}` : ' '}\n` : `${r.dst} dev ${r.dev} proto ${r.proto} scope ${r.scope} src ${r.src}${r.proto === 'kernel' ? '' : ''}\n`); return 0; }
      if (verb === 'get') { const r = Net.reach(sh, rest[2]); const rt = Net.routes(sh).find(x => x.dst === 'default') || {}; ctx.out(`${rest[2]} via ${rt.via || '?'} dev ${rt.dev || 'ens3'} src ${Net.primary(sh)} uid 1000\n    cache\n`); return 0; }
      if (need()) return 2;
      if (verb === 'add') {
        const dst = rest[2] === 'default' ? 'default' : rest[2]; const via = kw(rest, 'via'); const dev = kw(rest, 'dev') || 'ens3';
        if (dst === 'default') { const i = iface(dev); if (i.gw) { ctx.err('RTNETLINK answers: File exists\n'); return 2; } if (!via || !Net.validIp(via)) { ctx.err('Error: inet address is expected rather than "' + via + '".\n'); return 1; } if (!Net.reach(sh, via).ok) { ctx.err('Error: Nexthop has invalid gateway.\n'); return 2; } i.gw = via; return 0; }
        n.routes.push({ dst, via, dev, proto: 'boot', scope: 'global' }); return 0;
      }
      if (verb === 'del' || verb === 'delete') { if (rest[2] === 'default') { const i = iface(kw(rest, 'dev') || 'ens3'); if (!i.gw) { ctx.err('RTNETLINK answers: No such process\n'); return 2; } i.gw = null; return 0; } n.routes = n.routes.filter(r => r.dst !== rest[2]); return 0; }
      return 0;
    }
    if (/^n(eigh|eighbor)?$/.test(obj)) {
      const gw = n.ifaces.ens3.gw; const lines = [];
      if (gw) lines.push(`${gw} dev ens3 lladdr 52:54:00:00:00:fe REACHABLE`);
      for (const h of Object.values(window.REMOTE_HOSTS)) if (h.ip !== gw && h.seen) lines.push(`${h.ip} dev ens3 lladdr 52:54:00:00:00:${(Net.ip2n(h.ip) & 255).toString(16).padStart(2, '0')} STALE`);
      ctx.out(lines.join('\n') + (lines.length ? '\n' : '')); return 0;
    }
    if (obj === '-V' || obj === '--version') { ctx.out('ip utility, iproute2-5.15.0, libbpf 0.5.0\n'); return 0; }
    ctx.err(`Object "${obj}" is unknown, try "ip help".\n`); return 1;
  }, 'ip - show / manipulate routing, network devices, interfaces\n\nUsage: ip addr          addresses of every interface        ip -br a   brief table\n       ip link          interface state (UP/DOWN)\n       ip route         routing table: "default via" is the gateway\n       sudo ip addr add 192.168.50.30/24 dev ens3     temporary address (lost after netplan apply or reboot)\n       sudo ip link set ens3 up|down');

  /* ================= ping ================= */
  register('ping', async (ctx, argv) => {
    const sh = ctx.shell; const n = Net.st(sh);
    let count = Infinity, host = null, wait = 1;
    for (let i = 0; i < argv.length; i++) { const a = argv[i]; if (a === '-c') count = parseInt(argv[++i], 10); else if (/^-c\d+$/.test(a)) count = parseInt(a.slice(2), 10); else if (a === '-i') wait = parseFloat(argv[++i]); else if (a === '-W' || a === '-w' || a === '-s' || a === '-t' || a === '-I') i++; else if (a === '-4' || a === '-q' || a === '-n' || a === '-b') continue; else if (a.startsWith('-')) continue; else host = a; }
    if (!host) { ctx.err('ping: usage error: Destination address required\n'); return 2; }
    if (isNaN(count) || count < 1) { ctx.err(`ping: invalid argument: '${argv[argv.indexOf('-c') + 1]}'\n`); return 2; }
    const r = Net.resolve(sh, host);
    if (!r) { ctx.err(`ping: ${host}: ${n.dns.length && Net.reach(sh, n.dns[0]).ok ? 'Name or service not known' : 'Temporary failure in name resolution'}\n`); return 2; }
    const ip = r.ip; const target = Net.validIp(host) ? host : `${r.fqdn || host}`;
    const reach = Net.reach(sh, ip);
    if (!reach.ok && reach.why === 'unreachable') { ctx.err('ping: connect: Network is unreachable\n'); return 2; }
    ctx.term && 0;
    ctx.out(`PING ${Net.validIp(host) ? host : (r.fqdn || host).replace(/\.$/, '')} (${ip}) 56(84) bytes of data.\n`);
    const rtts = []; let sent = 0, got = 0;
    const flush = () => {};
    const send = async (seq) => {
      sent++;
      if (reach.ok) { const t = +(reach.ms * (0.9 + Math.random() * 0.2)).toFixed(3); rtts.push(t); got++; ctx.out(`64 bytes from ${Net.validIp(host) ? ip : `${(r.fqdn || host).replace(/\.$/, '')} (${ip})`}: icmp_seq=${seq} ttl=${reach.ms < 1 ? 64 : 57} time=${t} ms\n`); }
      else if (reach.why === 'host') ctx.out(`From ${Net.primary(sh)} icmp_seq=${seq} Destination Host Unreachable\n`);
    };
    let seq = 1;
    if (count === Infinity) {
      while (!(ctx.ctrl && ctx.ctrl.killed)) { await send(seq); ctx.term.write(''); seq++; await new Promise(res => setTimeout(res, wait * 1000)); if (ctx.ctrl && ctx.ctrl.paused) await ctx.ctrl.waitResume(); }
    } else for (; seq <= count; seq++) { await send(seq); if (seq < count) await new Promise(res => setTimeout(res, 40)); }
    const loss = Math.round((sent - got) / sent * 100);
    const dur = Math.round((sent - 1) * wait * 1000 + (rtts.length ? rtts[rtts.length - 1] : 0));
    ctx.out(`\n--- ${Net.validIp(host) ? host : (r.fqdn || host).replace(/\.$/, '')} ping statistics ---\n${sent} packets transmitted, ${got} received${!reach.ok && reach.why === 'host' ? `, +${sent} errors` : ''}, ${loss}% packet loss, time ${dur}ms\n`);
    if (rtts.length) { const min = Math.min(...rtts), max = Math.max(...rtts), avg = rtts.reduce((a, b) => a + b, 0) / rtts.length; const mdev = Math.sqrt(rtts.reduce((a, b) => a + (b - avg) ** 2, 0) / rtts.length); ctx.out(`rtt min/avg/max/mdev = ${min.toFixed(3)}/${avg.toFixed(3)}/${max.toFixed(3)}/${mdev.toFixed(3)} ms\n`); }
    return got ? 0 : 1;
  }, 'ping - send ICMP ECHO_REQUEST to network hosts\n\nUsage: ping [-c COUNT] HOST\n  Without -c, ping runs until you press Ctrl+C.   ping -c 3 192.168.50.254   sends exactly three.\n  A reply means the host is reachable; "Destination Host Unreachable" or 100% loss means it is not.');

  /* ================= ss / netstat ================= */
  function listenRows(sh, proto) {
    const L = Systemd.listeners(sh);
    const rows = [];
    for (const l of L) {
      const udp = l.proto === 'udp'; if ((proto === 'tcp') === udp) continue;
      const v6 = l.proto === 'tcp6';
      rows.push({ addr: v6 ? (l.addr === '::' && !l.v6only ? '*' : '[::]') : l.addr, port: l.port, pid: l.pid, comm: l.comm, user: l.user, v6, local: `${v6 ? (l.addr === '::' && !l.v6only ? '*' : '[::]') : l.addr}:${l.port}` });
    }
    return rows;
  }
  function allRows(sh, kind) {
    const base = [];
    const tcp = listenRows(sh, 'tcp');
    // the always-on resolver stub
    const resolved = Systemd.rt(sh, 'systemd-resolved.service').active === 'active';
    const out = [];
    for (const r of tcp) out.push({ ...r, proto: 'tcp', state: 'LISTEN', q: r.port === 22 ? [0, 128] : (r.port === 80 || r.port === 8080 ? [0, 511] : [0, 4096]), peer: r.addr === '*' ? '*:*' : (r.v6 ? '[::]:*' : '0.0.0.0:*'), local: r.addr === '127.0.0.53' ? `127.0.0.53%lo:${r.port}` : r.local });
    if (kind.udp && resolved) out.push({ proto: 'udp', state: 'UNCONN', q: [0, 0], local: '127.0.0.53%lo:53', peer: '0.0.0.0:*', comm: 'systemd-resolve', pid: Procs.list(sh).find(p => p.unit === 'systemd-resolved.service') ? Procs.list(sh).find(p => p.unit === 'systemd-resolved.service').pid : 456, user: 'systemd-resolve' });
    if (kind.udp && Net.st(sh).ifaces.ens3.up) out.push({ proto: 'udp', state: 'UNCONN', q: [0, 0], local: `${Net.primary(sh)}%ens3:68`, peer: '0.0.0.0:*', comm: 'systemd-network', pid: 435, user: 'systemd-network' });
    return out;
  }
  register('ss', async (ctx, args) => {
    const sh = ctx.shell;
    const f = new Set(args.filter(a => /^-[a-zA-Z]+$/.test(a)).flatMap(a => a.slice(1).split('')));
    for (const a of args) if (a.startsWith('--')) f.add(a.slice(2) === 'listening' ? 'l' : a.slice(2) === 'numeric' ? 'n' : a.slice(2) === 'processes' ? 'p' : a.slice(2) === 'tcp' ? 't' : a.slice(2) === 'udp' ? 'u' : '');
    const kind = { tcp: f.has('t') || (!f.has('u') && !f.has('x')), udp: f.has('u') };
    let rows = allRows(sh, kind).filter(r => (r.proto === 'tcp' ? kind.tcp : kind.udp));
    if (!f.has('l') && !f.has('a')) rows = rows.filter(r => r.state !== 'LISTEN' && r.state !== 'UNCONN');
    if (f.has('l') && !f.has('a')) rows = rows.filter(r => r.state === 'LISTEN' || r.state === 'UNCONN');
    // established session: the ssh connection of this terminal
    if (f.has('a') || !f.has('l')) { if (kind.tcp) rows.push({ proto: 'tcp', state: 'ESTAB', q: [0, 0], local: `${Net.primary(sh)}:22`, peer: '10.0.2.2:51522', comm: 'sshd', pid: 1210, user: 'root' }); }
    const showProc = f.has('p');
    rows.sort((x, y) => (x.local.startsWith('127.') ? 0 : 1) - (y.local.startsWith('127.') ? 0 : 1) || x.port - y.port);
    const both = kind.tcp && kind.udp;
    const peerOf = (r) => r.peer || (r.local.startsWith('*') ? '*:*' : r.v6 ? '[::]:*' : '0.0.0.0:*');
    const hd = [...(both ? ['Netid'] : []), 'State', 'Recv-Q', 'Send-Q', 'Local Address:Port', 'Peer Address:Port', ...(showProc ? ['Process'] : [])];
    const cells = rows.map(r => [...(both ? [r.proto] : []), r.state, String(r.q[0]), String(r.q[1]), r.local, peerOf(r), ...(showProc ? [(root(ctx) || r.user === ctx.user) ? `users:(("${r.comm}",pid=${r.pid},fd=${r.state === 'ESTAB' ? 4 : 3}))` : ''] : [])]);
    const w = hd.map((h, i) => Math.max(h.length, ...cells.map(c => String(c[i]).length)));
    const li = hd.indexOf('Local Address:Port'), pi = hd.indexOf('Peer Address:Port');
    const fmtRow = (arr) => arr.map((v, i) => (i === li || i === pi ? lpad(v, w[i]) : pad(v, w[i]))).join(' ').replace(/\s+$/, '');
    if (!f.has('H')) ctx.out(fmtRow(hd) + '\n');
    for (const c of cells) ctx.out(fmtRow(c) + '\n');
    return 0;
  }, 'ss - show sockets (the modern netstat)\n\nUsage: ss -ltn      listening TCP sockets, numeric ports\n       ss -ltnp     ...and which process owns each (needs sudo to see other users\' processes)\n       ss -tuln     TCP and UDP\n  -l listening  -t TCP  -u UDP  -n numbers, not names  -p processes  -a all');
  const gated = (pkgCmd, fn) => fn;
  register('netstat', async (ctx, args) => { const a = args.join(' '); const rows = allRows(ctx.shell, { udp: /u/.test(a) }); const t = /t/.test(a.replace(/--\w+/g, '')); ctx.out(`Active Internet connections (only servers)\nProto Recv-Q Send-Q Local Address           Foreign Address         State       ${/p/.test(a) ? 'PID/Program name' : ''}\n`); for (const r of rows) ctx.out(`${pad(r.proto + (r.v6 ? '6' : ''), 5)} ${lpad(0, 6)} ${lpad(0, 6)} ${pad(r.local.replace('*:', ':::').replace('[::]:', ':::'), 23)} ${pad(r.proto === 'udp' ? '0.0.0.0:*' : (r.v6 ? ':::*' : '0.0.0.0:*'), 23)} ${pad(r.proto === 'udp' ? '' : 'LISTEN', 11)} ${/p/.test(a) && root(ctx) ? `${r.pid}/${r.comm}` : (/p/.test(a) ? '-' : '')}\n`); void t; return 0; }, 'netstat - network statistics (from the net-tools package)\n\nUsage: netstat -tlnp   listening TCP ports with their programs (the modern replacement is ss)');
  register('ifconfig', async (ctx, args) => {
    const n = Net.st(ctx.shell);
    for (const [name, i] of Object.entries(n.ifaces)) {
      if (args[0] && !args[0].startsWith('-') && args[0] !== name) continue;
      ctx.out(`${name}: flags=${name === 'lo' ? '73<UP,LOOPBACK,RUNNING>' : i.up ? '4163<UP,BROADCAST,RUNNING,MULTICAST>' : '4098<BROADCAST,MULTICAST>'}  mtu ${i.mtu}\n`);
      for (const a of i.addrs) { const { ip, prefix } = Net.cidr(a); ctx.out(`        inet ${ip}  netmask ${Net.n2ip(Net.mask(prefix))}${name === 'lo' ? '' : `  broadcast ${Net.n2ip(Net.bcast(ip, prefix))}`}\n`); }
      ctx.out(name === 'lo' ? '        inet6 ::1  prefixlen 128  scopeid 0x10<host>\n        loop  txqueuelen 1000  (Local Loopback)\n\n' : `        inet6 ${Net.linkLocal(i.mac).replace('/64', '')}  prefixlen 64  scopeid 0x20<link>\n        ether ${i.mac}  txqueuelen 1000  (Ethernet)\n\n`);
    }
    return 0;
  }, 'ifconfig - configure a network interface (net-tools; the modern tool is ip)');
  register('route', async (ctx) => { ctx.out('Kernel IP routing table\nDestination     Gateway         Genmask         Flags Metric Ref    Use Iface\n'); for (const r of Net.routes(ctx.shell)) { if (r.dst === 'default') ctx.out(`default         ${pad(r.via, 15)} 0.0.0.0         UG    100    0        0 ${r.dev}\n`); else { const [net, p] = r.dst.split('/'); ctx.out(`${pad(net, 15)} 0.0.0.0         ${pad(Net.n2ip(Net.mask(+p)), 15)} U     0      0        0 ${r.dev}\n`); } } return 0; }, 'route - show the routing table (net-tools; the modern tool is ip route)');

  /* ================= hostname ================= */
  register('hostname', async (ctx, args) => {
    const sh = ctx.shell;
    const a = args.filter(x => !x.startsWith('-'));
    if (args.includes('-I')) { ctx.out(Net.ownIps(sh).filter(x => !/^127/.test(x)).join(' ') + ' \n'); return 0; }
    if (args.includes('-i')) { ctx.out(Net.primary(sh) + '\n'); return 0; }
    if (args.includes('-f') || args.includes('--fqdn')) { ctx.out(sh.env.HOSTNAME + '\n'); return 0; }
    if (args.includes('-s') || args.includes('--short')) { ctx.out(sh.env.HOSTNAME.split('.')[0] + '\n'); return 0; }
    if (args.includes('-d')) { ctx.out(sh.env.HOSTNAME.includes('.') ? sh.env.HOSTNAME.split('.').slice(1).join('.') + '\n' : '\n'); return 0; }
    if (a.length) { if (!root(ctx)) { ctx.err('hostname: you must be root to change the host name\n'); return 1; } sh.env.HOSTNAME = a[0]; return 0; }
    ctx.out(sh.env.HOSTNAME + '\n'); return 0;
  }, 'hostname - show or set the system\'s host name\n\nUsage: hostname        show the name        hostname -I   IP addresses\n       sudo hostname NAME      change it until the next reboot (use hostnamectl to make it permanent)');
  register('hostnamectl', async (ctx, args) => {
    const sh = ctx.shell;
    const sub = args[0] || 'status';
    const stat = () => { const st = sh.fs.lookup('/etc/hostname'); return (st ? st.content.trim() : sh.env.HOSTNAME); };
    if (sub === 'set-hostname' || sub === 'hostname') {
      if (!args[1]) { ctx.out(sh.env.HOSTNAME + '\n'); return 0; }
      if (!root(ctx)) { ctx.err('Could not set property: Interactive authentication required.\n'); return 1; }
      if (!/^[A-Za-z0-9]([A-Za-z0-9.-]{0,251}[A-Za-z0-9])?$/.test(args[1]) && args[1] !== '') { ctx.err(`Could not set property: Invalid hostname '${args[1]}'\n`); return 1; }
      sh.fs.writeFile('/etc/hostname', args[1] + '\n', { owner: 'root', group: 'root', mode: 0o644 });
      if (!args.includes('--transient')) { /* static */ }
      sh.env.HOSTNAME = args[1];
      Systemd.log(sh, 'systemd-hostnamed.service', `Changed static host name to '${args[1]}'`, { ident: 'systemd-hostnamed' });
      return 0;
    }
    if (sub === 'status' || sub === 'show' || sub === undefined) {
      const sname = stat();
      const tn = sh.env.HOSTNAME;
      ctx.out(` Static hostname: ${sname}\n${tn !== sname ? `Transient hostname: ${tn}\n` : ''}       Icon name: computer-vm\n         Chassis: vm\n      Machine ID: 3f6a8c1d2b4e4a7f9c0d5e6b7a8c9d01\n         Boot ID: c8d2f0a1b7e44a3d9e5c1f6a0b2d7e83\n  Virtualization: kvm\nOperating System: Ubuntu 22.04.4 LTS\n          Kernel: Linux 5.15.0-105-generic\n    Architecture: x86-64\n Hardware Vendor: QEMU\n  Hardware Model: Standard PC _Q35 + ICH9, 2009_\n`);
      return 0;
    }
    ctx.err(`Unknown command verb ${sub}.\n`); return 1;
  }, 'hostnamectl - query and change the system hostname\n\nUsage: hostnamectl                       show hostname, OS, kernel\n       sudo hostnamectl set-hostname NAME   change it permanently (writes /etc/hostname)');

  /* ================= DNS tools ================= */
  const needDns = (name) => (ctx) => null;
  register('host', async (ctx, args) => {
    const sh = ctx.shell; const names = args.filter(a => !a.startsWith('-'));
    if (!names.length) { ctx.err('Usage: host [-aCdilrTvVw] [-c class] [-N ndots] [-t type] [-W time]\n            [-R number] [-m flag] [-p port] hostname [server]\n'); return 1; }
    const n = Net.st(sh);
    const name = names[0];
    if (Net.validIp(name)) { const h = Net.hostOf(sh, name); if (h) { ctx.out(`${name.split('.').reverse().join('.')}.in-addr.arpa domain name pointer ${h.fqdn}.\n`); return 0; } ctx.out(`Host ${name.split('.').reverse().join('.')}.in-addr.arpa. not found: 3(NXDOMAIN)\n`); return 1; }
    const r = Net.dnsLookup(sh, name);
    if (r.err === 'timeout') { ctx.err(';; connection timed out; no servers could be reached\n'); return 1; }
    if (r.err) { ctx.out(`Host ${name} not found: 3(NXDOMAIN)\n`); return 1; }
    ctx.out(`${(r.fqdn || name).replace(/\.$/, '')} has address ${r.ip}\n`);
    void n;
    return 0;
  }, 'host - DNS lookup utility\n\nUsage: host NAME      ask the DNS server for the address of NAME (it does NOT read /etc/hosts — use getent hosts NAME for that)');
  const digCmd = async (ctx, args) => {
    const sh = ctx.shell; const n = Net.st(sh);
    const name = args.filter(a => !a.startsWith('-') && !a.startsWith('+') && !a.startsWith('@'))[0];
    const useSearch = args.includes('+search');
    const typeIdx = args.find(a => /^(A|AAAA|MX|NS|TXT|PTR|CNAME|SOA)$/i.test(a));
    if (!name) { ctx.out('; <<>> DiG 9.18.18-0ubuntu0.22.04.2-Ubuntu <<>>\n;; global options: +cmd\n;; Got answer:\n'); return 0; }
    const r = Net.dnsLookup(sh, name, !useSearch);
    if (r.err === 'timeout') { ctx.out(`;; communications error to 127.0.0.53#53: timed out\n\n; <<>> DiG 9.18.18-0ubuntu0.22.04.2-Ubuntu <<>> ${name}\n;; global options: +cmd\n;; no servers could be reached\n`); return 9; }
    const id = 20000 + Math.floor(Math.random() * 40000);
    const qn = name.endsWith('.') ? name : name + '.';
    ctx.out(`\n; <<>> DiG 9.18.18-0ubuntu0.22.04.2-Ubuntu <<>> ${args.filter(a => !a.startsWith('@')).join(' ')}\n;; global options: +cmd\n;; Got answer:\n;; ->>HEADER<<- opcode: QUERY, status: ${r.err ? 'NXDOMAIN' : 'NOERROR'}, id: ${id}\n;; flags: qr rd ra; QUERY: 1, ANSWER: ${r.err ? 0 : 1}, AUTHORITY: ${r.err ? 1 : 0}, ADDITIONAL: 1\n\n;; OPT PSEUDOSECTION:\n; EDNS: version: 0, flags:; udp: 65494\n;; QUESTION SECTION:\n;${qn.padEnd(31)} IN ${(typeIdx || 'A').toUpperCase()}\n\n`);
    if (!r.err) ctx.out(`;; ANSWER SECTION:\n${pad((r.fqdn.endsWith('.') ? r.fqdn : r.fqdn + '.'), 31)} 60 IN A ${r.ip}\n\n`);
    else ctx.out(`;; AUTHORITY SECTION:\n.                       ${1800 + Math.floor(Math.random() * 100)}    IN      SOA     a.root-servers.net. nstld.verisign-grs.com. 2024111901 1800 900 604800 86400\n\n`);
    ctx.out(`;; Query time: ${Math.floor(Math.random() * 3)} msec\n;; SERVER: 127.0.0.53#53(127.0.0.53) (UDP)\n;; WHEN: ${Clock.format('%a %b %d %H:%M:%S %Z %Y', Clock.now(sh), Clock.tz(sh))}\n;; MSG SIZE  rcvd: ${r.err ? 118 : 71}\n\n`);
    return 0;
  };
  register('dig', digCmd, 'dig - DNS lookup utility\n\nUsage: dig NAME [TYPE]\nNote: dig does not use the search domain: ask for the full name (dig serverb.lab.example.com) or add +search.');
  register('nslookup', async (ctx, args) => {
    const sh = ctx.shell; const name = args.filter(a => !a.startsWith('-'))[0]; if (!name) return 0;
    const r = Net.dnsLookup(sh, name);
    ctx.out('Server:\t\t127.0.0.53\nAddress:\t127.0.0.53#53\n\n');
    if (r.err) { ctx.out(`** server can't find ${name}: NXDOMAIN\n\n`); return 1; }
    ctx.out(`Non-authoritative answer:\nName:\t${r.fqdn.replace(/\.$/, '')}\nAddress: ${r.ip}\n\n`); return 0;
  }, 'nslookup - query Internet name servers');
  register('getent', async (ctx, args) => {
    const sh = ctx.shell; const db = args[0]; const keys = args.slice(1);
    if (db === 'hosts' || db === 'ahosts' || db === 'ahostsv4') {
      let code = 0;
      for (const k of keys) { const r = Net.resolve(sh, k); if (!r) { code = 2; continue; } const names = [k]; ctx.out(`${pad(r.ip, 15)} ${r.fqdn ? r.fqdn.replace(/\.$/, '') : names.join(' ')}\n`.replace(/ +\n/, '\n')); }
      return code;
    }
    if (db === 'passwd' || db === 'group') { const f = sh.fs.lookup('/etc/' + db); let code = 2; for (const k of keys) { const l = f.content.split('\n').find(x => x.split(':')[0] === k || x.split(':')[2] === k); if (l) { ctx.out(l + '\n'); code = 0; } } return code; }
    ctx.err(`Unknown database: ${db || ''}\nUsage: getent [OPTION...] database [key ...]\n`); return 1;
  }, 'getent - get entries from administrative databases\n\nUsage: getent hosts NAME     name -> address, using /etc/hosts and then DNS (the same way programs do)\n       getent passwd NAME');
  register('resolvectl', async (ctx, args) => {
    const n = Net.st(ctx.shell);
    if (args[0] === 'query') { const r = Net.resolve(ctx.shell, args[1]); if (!r) { ctx.err(`${args[1]}: resolve call failed: '${args[1]}' not found\n`); return 1; } ctx.out(`${args[1]}: ${r.ip}${' '.repeat(10)}-- link: ens3\n\n-- Information acquired via protocol DNS in 1.2ms.\n`); return 0; }
    ctx.out(`Global\n       Protocols: -LLMNR -mDNS -DNSOverTLS DNSSEC=no/unsupported\nresolv.conf mode: stub\n\nLink 2 (ens3)\n    Current Scopes: DNS\n         Protocols: +DefaultRoute +LLMNR -mDNS -DNSOverTLS DNSSEC=no/unsupported\nCurrent DNS Server: ${n.dns[0] || ''}\n       DNS Servers: ${n.dns.join(' ')}\n        DNS Domain: ${n.search.join(' ')}\n`); return 0;
  }, 'resolvectl - resolve domain names, show DNS settings\n\nUsage: resolvectl status | query NAME');
  register('systemd-resolve', (ctx, args) => Commands.resolvectl.fn(ctx, args), 'systemd-resolve - old name of resolvectl');

  /* ================= netplan ================= */
  register('netplan', async (ctx, args) => {
    const sh = ctx.shell; const sub = args[0];
    if (sub === 'get') { const { merged } = Net.netplanMerged(sh); const lines = ['network:', '  ethernets:']; for (const [k, v] of Object.entries(merged)) { lines.push(`    ${k}:`); for (const [a, b] of Object.entries(v)) { if (Array.isArray(b)) { lines.push(`      ${a}:`); for (const x of b) lines.push(typeof x === 'object' ? `      - ${Object.entries(x).map(([p, q]) => `${p}: ${q}`).join('\n        ')}` : `      - ${x}`); } else if (typeof b === 'object') { lines.push(`      ${a}:`); for (const [p, q] of Object.entries(b)) lines.push(`        ${p}: ${JSON.stringify(q).replace(/"/g, '')}`); } else lines.push(`      ${a}: ${b}`); } } lines.push('  version: 2'); ctx.out(lines.join('\n') + '\n'); return 0; }
    if (sub === 'generate' || sub === 'apply' || sub === 'try') {
      if (!root(ctx)) { ctx.err(`${sub === 'apply' ? 'WARNING:root:Cannot call Open vSwitch: ovsdb-server.service is not running.\n' : ''}Permission denied\n`.replace(/^WARNING.*\n/, '')); ctx.err('Please run netplan as root.\n'.replace(/.*/, '')); return 1; }
      const { errs } = Net.netplanMerged(sh);
      if (errs.length) { ctx.err(errs.join('\n') + '\n'); return 1; }
      if (sub === 'generate') return 0;
      const r = Net.applyNetplan(sh);
      if (r.errs.length) { ctx.err(r.errs.join('\n') + '\n'); return 1; }
      if (sub === 'try') ctx.out('Do you want to keep these settings?\n\nPress ENTER before the timeout to accept the new configuration\n\nChanges will revert in 120 seconds\nConfiguration accepted.\n');
      Systemd.log(sh, 'systemd-networkd.service', 'ens3: Configured', { ident: 'systemd-networkd', pid: 435 });
      return 0;
    }
    ctx.err('usage: netplan  [-h] [--debug] ...\n\nTry "netplan --help" for available commands.\n'); return sub ? 1 : 0;
  }, 'netplan - network configuration (Ubuntu): YAML files in /etc/netplan\n\nUsage: sudo netplan apply      make the saved configuration live\n       sudo netplan generate   check it for mistakes\n       netplan get             show the merged configuration');
  register('networkctl', async (ctx, args) => {
    const n = Net.st(ctx.shell);
    if (args[0] === 'status') { const i = n.ifaces.ens3; ctx.out(`●        State: routable\n  Online state: online\n       Address: ${i.addrs.join(', ')}\n       Gateway: ${i.gw || ''}\n           DNS: ${n.dns.join(' ')}\n Search Domains: ${n.search.join(' ')}\n`); return 0; }
    ctx.out(`IDX LINK TYPE     OPERATIONAL SETUP     \n  1 lo   loopback carrier     unmanaged\n  2 ens3 ether    ${n.ifaces.ens3.up ? 'routable' : 'off     '}    ${n.ifaces.ens3.up ? 'configured' : 'unmanaged'}\n\n2 links listed.\n`); return 0;
  }, 'networkctl - query the network configuration (systemd-networkd)\n\nUsage: networkctl         list links and their state\n       networkctl status  addresses, gateway and DNS');

  /* ================= nmcli (NetworkManager package) ================= */
  register('nmcli', async (ctx, args) => {
    const sh = ctx.shell; const n = Net.st(sh); const store = Net.nmStore(sh);
    const words = args.filter(a => !a.startsWith('-')); const [obj, sub] = words;
    const needRoot = () => { if (!root(ctx)) { ctx.err('Error: Insufficient privileges.\n'.replace('Insufficient privileges', 'Failed to add/activate new connection: Not authorized to control networking.')); return true; } return false; };
    const name = (i) => words.slice(i).join(' ');
    if (/^con(nection)?$/.test(obj || '') || obj === 'c') {
      if (!sub || sub === 'show' && words.length === 2) {
        ctx.out(`${pad('NAME', 20)} ${pad('UUID', 36)}  ${pad('TYPE', 8)}  DEVICE\n`);
        for (const [k, v] of Object.entries(store)) ctx.out(`${pad(k, 20)} ${pad(v.uuid, 36)}  ${pad('ethernet', 8)}  ${v.active ? v.device : '--'}\n`);
        ctx.out(`${pad('lo', 20)} ${pad('2b4d6f81-3a5c-4e7d-9f10-a1b2c3d4e5f6', 36)}  ${pad('loopback', 8)}  lo\n`.replace('lo   ', 'lo   '));
        return 0;
      }
      if (sub === 'show') {
        const p = store[name(2)]; if (!p) { ctx.err(`Error: ${name(2)} - no such connection profile.\n`); return 10; }
        ctx.out(`connection.id:                          ${name(2)}\nconnection.uuid:                        ${p.uuid}\nconnection.type:                        802-3-ethernet\nconnection.interface-name:              ${p.device}\nipv4.method:                            ${p.method}\nipv4.dns:                               ${p.dns.join(',') || '--'}\nipv4.addresses:                         ${p.addresses.join(', ') || '--'}\nipv4.gateway:                           ${p.gateway || '--'}\nGENERAL.STATE:                          ${p.active ? 'activated' : ''}\nIP4.ADDRESS[1]:                         ${p.active ? n.ifaces[p.device].addrs[0] || '' : ''}\nIP4.GATEWAY:                            ${p.active ? n.ifaces[p.device].gw || '' : ''}\n`); return 0;
      }
      if (sub === 'modify' || sub === 'mod') {
        if (needRoot()) return 1;
        const rest = words.slice(2); const props = [];
        // find the property name by the first "ipv4.xxx"
        const pi = rest.findIndex(x => /^(\+|-)?ipv4\.|^connection\./.test(x));
        const cname = rest.slice(0, pi).join(' '); const p = store[cname];
        if (!p) { ctx.err(`Error: unknown connection '${cname}'.\n`); return 10; }
        for (let i = pi; i < rest.length; i += 2) {
          const k = rest[i].replace(/^[+-]/, ''); const add = rest[i].startsWith('+'); const v = rest[i + 1];
          if (v === undefined) { ctx.err(`Error: value for '${rest[i]}' is missing.\n`); return 2; }
          if (k === 'ipv4.addresses') { if (!v.split(',').every(a => Net.validCidr(a.trim()))) { ctx.err(`Error: failed to modify ipv4.addresses: invalid IP address: ${v}.\n`); return 2; } p.addresses = add ? [...p.addresses, ...v.split(',')] : v.split(','); if (p.method === 'auto') p.method = 'manual'; }
          else if (k === 'ipv4.gateway') { if (!Net.validIp(v)) { ctx.err(`Error: failed to modify ipv4.gateway: invalid gateway address: ${v}.\n`); return 2; } p.gateway = v; }
          else if (k === 'ipv4.dns') p.dns = v.split(/[ ,]+/);
          else if (k === 'ipv4.method') p.method = v;
          else if (k === 'connection.id') { store[v] = p; delete store[cname]; }
          else if (k === 'ipv4.dns-search') p.search = v;
          else { ctx.err(`Error: invalid or not allowed setting '${k.split('.')[0]}': setting not found.\n`); return 2; }
        }
        p.dirty = true; return 0;
      }
      if (sub === 'up' || sub === 'down') {
        if (needRoot()) return 1;
        const p = store[name(2)]; if (!p) { ctx.err(`Error: unknown connection '${name(2)}'.\n`); return 10; }
        if (sub === 'down') { p.active = false; n.ifaces[p.device].up = false; ctx.out(`Connection '${name(2)}' successfully deactivated (D-Bus active path: /org/freedesktop/NetworkManager/ActiveConnection/2)\n`); return 0; }
        const i = n.ifaces[p.device]; i.up = true; i.dhcp = p.method === 'auto'; i.addrs = p.method === 'manual' ? p.addresses.slice() : ['192.168.50.10/24']; i.gw = p.method === 'manual' ? (p.gateway || null) : '192.168.50.254'; if (p.dns.length) n.dns = p.dns;
        p.active = true; p.dirty = false; n.applied = 'nm';
        ctx.out('Connection successfully activated (D-Bus active path: /org/freedesktop/NetworkManager/ActiveConnection/3)\n'); return 0;
      }
      ctx.err(`Error: argument '${sub}' not understood. Try passing --help instead.\n`); return 2;
    }
    if (/^dev(ice)?$/.test(obj || '') || obj === 'd') {
      ctx.out(`${pad('DEVICE', 8)} ${pad('TYPE', 9)} ${pad('STATE', 13)} CONNECTION\n${pad('ens3', 8)} ${pad('ethernet', 9)} ${pad(n.ifaces.ens3.up ? 'connected' : 'disconnected', 13)} ${Object.entries(store).find(([, v]) => v.active) ? Object.entries(store).find(([, v]) => v.active)[0] : '--'}\n${pad('lo', 8)} ${pad('loopback', 9)} ${pad('unmanaged', 13)} --\n`); return 0;
    }
    if (obj === 'general' || obj === 'g') { ctx.out('STATE      CONNECTIVITY  WIFI-HW  WIFI     WWAN-HW  WWAN\nconnected  full          missing  enabled  missing  enabled\n'); return 0; }
    ctx.err('Usage: nmcli [OPTIONS] OBJECT { COMMAND | help }\n'); return obj ? 2 : 0;
  }, 'nmcli - NetworkManager command-line client (installed with the network-manager package)\n\nUsage: nmcli con show [NAME]\n       sudo nmcli con mod "NAME" ipv4.method manual ipv4.addresses 192.168.50.20/24 ipv4.gateway 192.168.50.254\n       sudo nmcli con up "NAME"      make the saved profile live\n       nmcli dev status');
  // nmcli, net-tools and dnsutils arrive with packages
  const addPkg = (name, ver, desc, bins) => { if (!window.PKGS.find(p => p.name === name)) window.PKGS.push({ name, ver, desc, section: 'net', prio: 'optional', size: 3000, dl: 900, repo: 'main', depends: [], base: false, auto: false, bins, files: [], conf: [], units: [], newVer: null, suggests: [], long: desc, maint: 'Ubuntu Developers <ubuntu-devel-discuss@lists.ubuntu.com>', home: '', essential: false, arch: 'amd64', held: false }); for (const b of bins) window.CMD_PKG[b] = name; };
  addPkg('network-manager', '1.36.6-0ubuntu2', 'network management framework (daemon and userspace tools)', ['nmcli', 'nmtui']);
  const dns = window.PKGS.find(p => p.name === 'dnsutils'); if (dns) dns.bins = ['dig', 'nslookup'];
  addPkg('bind9-host', '1:9.18.18-0ubuntu0.22.04.2', 'DNS Lookup Utility', ['host']); window.PKGS.find(p => p.name === 'bind9-host').base = true; delete window.CMD_PKG.host;
})();
