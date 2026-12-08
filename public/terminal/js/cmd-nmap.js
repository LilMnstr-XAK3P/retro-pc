/* nmap: a TCP-connect port scanner, scoped to what the lab network actually models (Net.portOpen).
   Supports what the scripting lab needs: -sT, -p PORT[,PORT...], a single IP, a CIDR (A.B.C.D/24), or
   nmap's own "last octet" range shorthand (A.B.C.D-E), -oG FILE (greppable output), --version. */
'use strict';

(function () {
  const DEFAULT_PORTS = [21, 22, 80, 443, 3306];   // the only services this lab ever answers on

  function expandTargets(spec) {
    let m = /^(\d{1,3}\.\d{1,3}\.\d{1,3}\.)(\d{1,3})-(\d{1,3})$/.exec(spec);     // 192.168.50.0-69
    if (m) { const base = m[1]; let a = +m[2], b = +m[3]; if (a > b) [a, b] = [b, a]; const out = []; for (let i = a; i <= b && i <= 255; i++) out.push(base + i); return out; }
    m = /^(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})\/(\d{1,2})$/.exec(spec);          // 192.168.50.0/24
    if (m && Net.validIp(m[1])) {
      const prefix = +m[2];
      if (prefix >= 24) { const base = m[1].split('.').slice(0, 3).join('.') + '.'; const out = []; for (let i = 0; i <= 255; i++) out.push(base + i); return out; }
      return null; // wider sweeps aren't worth modeling for this lab
    }
    if (Net.validIp(spec)) return [spec];
    return null; // a hostname: resolved by the caller
  }

  function fmtLatency(ms) { return ms.toFixed(5) + 's'; }

  register('nmap', async (ctx, args) => {
    const sh = ctx.shell;
    const missing = Pkg.missingCmd(sh, 'nmap');
    if (missing) { ctx.err(`Command 'nmap' not found, but can be installed with:\n\nsudo apt install nmap\n`); return 127; }
    let ports = null, target = null, oG = null;
    for (let i = 0; i < args.length; i++) {
      const a = args[i];
      if (a === '-p' || a === '--ports') ports = args[++i].split(',').map(x => parseInt(x, 10)).filter(Boolean);
      else if (/^-p\d/.test(a)) ports = a.slice(2).split(',').map(x => parseInt(x, 10)).filter(Boolean);
      else if (a === '-oG') oG = args[++i];
      else if (a === '--version' || a === '-V') { ctx.out('Nmap version 7.80 ( https://nmap.org )\nPlatform: x86_64-pc-linux-gnu\n'); return 0; }
      else if (/^-sT$|^-s[TUSAWMU]$|^-Pn$|^-n$|^-v+$|^-A$|^-O$|^--open$/.test(a)) continue;
      else if (a.startsWith('-')) continue;
      else target = a;
    }
    if (!target) { ctx.err('Usage: nmap [Scan Type(s)] [Options] {target specification}\nNmap done: 0 IP addresses (0 hosts up) scanned in 0.00 seconds\n'); return 1; }

    let ips = expandTargets(target);
    let targetFqdn = '';
    if (!ips) {
      const r = Net.resolve(sh, target);
      if (!r) { ctx.err(`Failed to resolve "${target}".\n`); return 1; }
      ips = [r.ip]; targetFqdn = r.fqdn || target;
    }
    const scanPorts = ports || DEFAULT_PORTS;
    const when = new Date(Date.now() + (sh.sys.clockOffset || 0) * 1000);
    const stamp = when.toISOString().slice(0, 16).replace('T', ' ');

    let out = `Starting Nmap 7.80 ( https://nmap.org ) at ${stamp}\n`;
    let gLines = [];
    let hostsUp = 0;

    for (const ip of ips) {
      const results = scanPorts.map(p => ({ port: p, ...Net.portOpen(sh, ip, p) }));
      const anyOpen = results.some(r => r.open);
      const up = anyOpen || Net.reach(sh, ip).ok;
      if (!up) continue;
      hostsUp++;
      const fqdn = targetFqdn && ips.length === 1 ? targetFqdn : (results.find(r => r.host)?.host?.fqdn || (Net.ownIps(sh).includes(ip) ? sh.env.HOSTNAME : ''));
      const latency = Net.reach(sh, ip).ms || 0.1;
      out += `Nmap scan report for ${fqdn ? fqdn + ' (' + ip + ')' : ip}\nHost is up (${fmtLatency(latency / 1000)} latency).\n\n`;
      let shown = results;
      if (!ports) { shown = results.filter(r => r.open); const closedCount = 1000 - shown.length; if (closedCount > 0) out += `Not shown: ${closedCount} closed tcp ports (conn-refused)\n`; }
      if (shown.length) {
        out += 'PORT     STATE  SERVICE\n';
        for (const r of shown) out += `${r.port}/tcp`.padEnd(9) + `${r.open ? 'open' : 'closed'}`.padEnd(7) + `${r.open ? r.name : CMD_PKG_SERVICE_NAME(r.port)}\n`;
      } else out += 'All scanned ports are closed\n';
      out += '\n';
      gLines.push(`Host: ${ip} (${fqdn || ''})\tStatus: Up\tPorts: ${results.map(r => `${r.port}/${r.open ? 'open' : 'closed'}/tcp//${r.open ? r.name : ''}///`).join(', ')}\tIgnored State: closed\n`);
    }
    const secs = (0.03 + ips.length * 0.0015).toFixed(2);
    out += `Nmap done: ${ips.length} IP address${ips.length === 1 ? '' : 'es'} (${hostsUp} host${hostsUp === 1 ? '' : 's'} up) scanned in ${secs} seconds\n`;
    ctx.out(out);
    if (oG) {
      const abs = sh.fs.norm(oG, ctx.cwd, sh.env.HOME);
      const header = `# Nmap 7.80 scan initiated ${stamp} as: nmap ${args.join(' ')}\n`;
      const footer = `# Nmap done at ${stamp} -- ${ips.length} IP address${ips.length === 1 ? '' : 'es'} (${hostsUp} host${hostsUp === 1 ? '' : 's'} up) scanned in ${secs} seconds\n`;
      sh.fs.writeFile(abs, header + gLines.join('') + footer, { owner: ctx.user, group: ctx.user, mode: 0o644 });
    }
    return 0;
  }, 'nmap - network exploration and port scanning\n\nUsage: nmap -sT TARGET [-p PORT[,PORT...]] [-oG FILE]\n\n  -sT         TCP connect scan (the reliable, unprivileged scan type)\n  -p PORT     only scan this port (or a comma list)\n  -oG FILE    also write the results in a grep-able one-line-per-host format\n\nTARGET can be one IP (192.168.50.12), a /24 network (192.168.50.0/24), or nmap\'s\nown range shorthand for the last octet (192.168.50.0-69). A port shows as "open"\nwhen some service on the target is actually listening there.');

  function CMD_PKG_SERVICE_NAME(port) { return { 21: 'ftp', 22: 'ssh', 80: 'http', 443: 'https', 3306: 'mysql' }[port] || 'unknown'; }
})();
