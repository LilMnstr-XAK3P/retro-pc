/* Application stores and automation: snap, flatpak, and cloud-init (the Ubuntu counterpart to Kickstart),
   plus a small YAML reader used to validate cloud-config files. */
'use strict';

/* ============================ YAML (the subset cloud-config uses) ============================ */
const Yaml = {
  scalar(t) {
    t = t.trim();
    if (t === '' || t === '~' || t === 'null') return null;
    if (/^(true|True|TRUE)$/.test(t)) return true;
    if (/^(false|False|FALSE)$/.test(t)) return false;
    if (/^-?\d+$/.test(t)) return parseInt(t, 10);
    if (/^-?\d+\.\d+$/.test(t)) return parseFloat(t);
    let m;
    if ((m = /^"((?:[^"\\]|\\.)*)"$/.exec(t))) return m[1].replace(/\\n/g, '\n').replace(/\\"/g, '"');
    if ((m = /^'((?:[^']|'')*)'$/.exec(t))) return m[1].replace(/''/g, "'");
    if (t[0] === '[' && t.endsWith(']')) { const inner = t.slice(1, -1).trim(); return inner ? inner.split(/\s*,\s*/).map(x => Yaml.scalar(x)) : []; }
    if (t[0] === '{' && t.endsWith('}')) { const o = {}; const inner = t.slice(1, -1).trim(); if (inner) for (const kv of inner.split(/\s*,\s*/)) { const i = kv.indexOf(':'); if (i > 0) o[kv.slice(0, i).trim()] = Yaml.scalar(kv.slice(i + 1)); } return o; }
    return t;
  },
  stripComment(l) { let q = null; for (let i = 0; i < l.length; i++) { const c = l[i]; if (q) { if (c === q) q = null; } else if (c === '"' || c === "'") q = c; else if (c === '#' && (i === 0 || /\s/.test(l[i - 1]))) return l.slice(0, i); } return l; },

  // -> { data } or { error: 'message', line }
  parse(text) {
    const raw = text.split('\n');
    const lines = [];
    for (let i = 0; i < raw.length; i++) {
      if (/^\s*\t/.test(raw[i])) return { error: `while scanning for the next token\nfound character '\\t' that cannot start any token`, line: i + 1 };
      const s = Yaml.stripComment(raw[i]);
      if (!s.trim() || /^---\s*$/.test(s)) continue;
      lines.push({ n: i + 1, indent: s.match(/^ */)[0].length, text: s.trim(), raw: raw[i] });
    }
    let pos = 0;
    const err = (msg, line) => { throw { error: msg, line }; };
    const block = (indent) => {
      if (pos >= lines.length) return null;
      const first = lines[pos];
      if (first.text.startsWith('- ') || first.text === '-') return seq(first.indent);
      return map(first.indent);
    };
    const value = (rest, parentIndent, line) => {
      if (rest === '|' || rest === '>' || rest === '|-' || rest === '>-') {
        const startRaw = line.n; const out = []; let ind = null;
        while (pos < lines.length && lines[pos].indent > parentIndent) { if (ind === null) ind = lines[pos].indent; out.push(' '.repeat(Math.max(0, lines[pos].indent - ind)) + lines[pos].text); pos++; }
        void startRaw;
        return out.join(rest[0] === '|' ? '\n' : ' ') + (rest.endsWith('-') ? '' : '\n');
      }
      if (rest === '') {
        if (pos < lines.length && (lines[pos].indent > parentIndent || (lines[pos].indent === parentIndent && lines[pos].text.startsWith('- ') && line.isKey))) return block(lines[pos].indent);
        return null;
      }
      return Yaml.scalar(rest);
    };
    const map = (indent) => {
      const o = {};
      while (pos < lines.length && lines[pos].indent === indent && !lines[pos].text.startsWith('- ')) {
        const line = lines[pos];
        const m = /^("[^"]*"|'[^']*'|[^:]+?):(?:\s+(.*)|\s*)$/.exec(line.text);
        if (!m) err("could not find expected ':'", line.n);
        pos++;
        line.isKey = true;
        o[m[1].replace(/^["']|["']$/g, '')] = value((m[2] || '').trim(), indent, line);
      }
      if (pos < lines.length && lines[pos].indent > indent) err('mapping values are not allowed here', lines[pos].n);
      return o;
    };
    const seq = (indent) => {
      const a = [];
      while (pos < lines.length && lines[pos].indent === indent && (lines[pos].text.startsWith('- ') || lines[pos].text === '-')) {
        const line = lines[pos];
        const rest = line.text.replace(/^-\s*/, '');
        pos++;
        if (/^[^"'\s\[{][^:]*:(\s|$)/.test(rest)) {          // "- key: value" starts a mapping item
          const childIndent = indent + (line.text.length - rest.length);
          const item = {};
          const m = /^([^:]+?):(?:\s+(.*)|\s*)$/.exec(rest);
          line.isKey = true;
          item[m[1]] = value((m[2] || '').trim(), childIndent, line);
          while (pos < lines.length && lines[pos].indent === childIndent && !lines[pos].text.startsWith('- ')) {
            const l2 = lines[pos]; const m2 = /^([^:]+?):(?:\s+(.*)|\s*)$/.exec(l2.text);
            if (!m2) err("could not find expected ':'", l2.n);
            pos++; l2.isKey = true;
            item[m2[1]] = value((m2[2] || '').trim(), childIndent, l2);
          }
          a.push(item);
        } else a.push(value(rest, indent, line));
      }
      return a;
    };
    try {
      if (!lines.length) return { data: null };
      const d = block(lines[0].indent);
      if (pos < lines.length) err('expected a single document in the stream', lines[pos].n);
      return { data: d };
    } catch (e) { if (e && e.error) return e; throw e; }
  },
};
window.Yaml = Yaml;

/* cloud-config schema: top-level key -> type check; returns an error string or null */
const CLOUD_SCHEMA = {
  package_update: 'boolean', package_upgrade: 'boolean', package_reboot_if_required: 'boolean', packages: 'array', hostname: 'string', fqdn: 'string', prefer_fqdn_over_hostname: 'boolean', manage_etc_hosts: 'boolean|string',
  timezone: 'string', locale: 'string', users: 'array', groups: 'array|object', chpasswd: 'object', ssh_pwauth: 'boolean', disable_root: 'boolean', ssh_authorized_keys: 'array', ssh_import_id: 'array',
  runcmd: 'array', bootcmd: 'array', write_files: 'array', apt: 'object', ntp: 'object', final_message: 'string', power_state: 'object', swap: 'object', mounts: 'array', snap: 'object',
  growpart: 'object', resize_rootfs: 'boolean|string', ca_certs: 'object', apt_update: 'boolean', apt_upgrade: 'boolean', password: 'string', device_aliases: 'object', disk_setup: 'object', fs_setup: 'array', phone_home: 'object', random_seed: 'object', rsyslog: 'object', salt_minion: 'object', ssh: 'object', updates: 'object', user: 'string|object', wireguard: 'object', zypper: 'object',
};
const typeOf = (v) => v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v === 'object' ? 'object' : typeof v;
function cloudErrors(data) {
  const errs = [];
  if (data === null) return errs;
  if (typeof data !== 'object' || Array.isArray(data)) return ['Cloud-config is not a YAML dict.'];
  for (const [k, t] of Object.entries(CLOUD_SCHEMA)) {
    if (!(k in data)) continue;
    const v = data[k];
    if (!t.split('|').includes(typeOf(v))) errs.push(`${k}: ${typeof v === 'object' && v !== null ? 'value' : "'" + v + "'"} is not of type ${t.split('|').map(x => "'" + x + "'").join(', ')}`);
  }
  if (Array.isArray(data.packages)) data.packages.forEach((p, i) => { if (typeof p !== 'string' && !Array.isArray(p)) errs.push(`packages.${i}: ${JSON.stringify(p)} is not valid under any of the given schemas`); });
  if (Array.isArray(data.write_files)) data.write_files.forEach((w, i) => { if (!w || typeof w !== 'object' || !('path' in w)) errs.push(`write_files.${i}: 'path' is a required property`); });
  if (Array.isArray(data.users)) data.users.forEach((u, i) => { if (u && typeof u === 'object' && !Array.isArray(u) && !('name' in u) && !('default' in u)) errs.push(`users.${i}: 'name' is a required property`); });
  return errs;
}
window.cloudErrors = cloudErrors;

/* ============================ commands ============================ */
(function () {
  const root = (ctx) => ctx.user === 'root';

  register('cloud-init', async (ctx, args) => {
    const sh = ctx.shell;
    const sub = args[0];
    if (sub === '--version' || sub === '-v') { ctx.out('cloud-init 24.1.3-0ubuntu1~22.04.1\n'); return 0; }
    if (sub === 'status') { ctx.out(args.includes('--long') ? 'status: done\nextended_status: done\nboot_status_code: enabled-by-generator\ndetail: DataSourceNoCloud [seed=/dev/sr0]\nerrors: []\nrecoverable_errors: {}\n' : 'status: done\n'); return 0; }
    if (sub === 'schema') {
      let file = null, sys = false;
      for (let i = 1; i < args.length; i++) { if (args[i] === '--config-file' || args[i] === '-c') file = args[++i]; else if (args[i].startsWith('--config-file=')) file = args[i].split('=')[1]; else if (args[i] === '--system') sys = true; }
      if (!file && !sys) { ctx.err('usage: cloud-init schema [-h] [-c CONFIG_FILE | --system] [--annotate]\ncloud-init schema: error: one of the arguments -c/--config-file --system is required\n'); return 2; }
      const path = sys ? '/var/lib/cloud/instance/cloud-config.txt' : sh.fs.norm(file, ctx.cwd, ctx.env.HOME);
      const nd = sh.fs.lookup(path);
      if (!nd) { ctx.err(`Error: Config file ${file} does not exist\n`); return 1; }
      if (!sh.fs.can(nd, 'r', ctx.user)) { ctx.err(`Error: Unable to read config file ${file}: Permission denied\n`); return 1; }
      const first = (nd.content.split('\n')[0] || '').trimEnd();
      if (first !== '#cloud-config') { ctx.err(`Error: Cloud config schema errors: format-l1.c1: File ${file} needs to begin with "#cloud-config"\n\nError: Invalid schema: ${file}\n`); return 1; }
      const y = Yaml.parse(nd.content);
      if (y.error) { ctx.err(`Error: Cloud config schema errors: format-l${y.line}.c1: File ${file} is not valid YAML. ${y.error.split('\n')[0]}\n\nError: Invalid schema: ${file}\n`); return 1; }
      const errs = cloudErrors(y.data);
      if (errs.length) { ctx.err(`Error: Cloud config schema errors: ${errs.join(', ')}\n\nError: Invalid schema: ${file}\n`); return 1; }
      ctx.out(`Valid schema ${file}\n`);
      return 0;
    }
    if (sub === 'query' || sub === 'collect-logs' || sub === 'clean' || sub === 'init' || sub === 'analyze') { ctx.out(''); return 0; }
    ctx.err('usage: cloud-init [-h] [--version] [--file FILES] [--debug] [--force]\n                  {init,modules,single,query,features,analyze,devel,collect-logs,clean,status,schema} ...\n');
    return sub ? 2 : 1;
  }, 'cloud-init - initialize and customize a cloud instance on first boot\n\nUsage: cloud-init schema --config-file FILE    check a cloud-config file for mistakes\n       cloud-init status\n\nA cloud-config file starts with the line  #cloud-config  and is written in YAML. It tells a new machine\nwhat to set up on first boot: users, packages, files, commands. It is the Ubuntu counterpart of Kickstart.');

  /* ================= snap ================= */
  const SNAPS = {
    'hello-world': { ver: '6.4', rev: 29, pub: 'canonical✓', summary: 'The \'hello-world\' of snaps', ch: 'latest/stable' },
    'gnome-calculator': { ver: '42.0', rev: 884, pub: 'canonical✓', summary: 'GNOME Calculator', ch: 'latest/stable' },
    htop: { ver: '3.3.0', rev: 4000, pub: 'maxiberta', summary: 'Interactive process viewer', ch: 'latest/stable' },
    vlc: { ver: '3.0.20', rev: 3777, pub: 'videolan✓', summary: 'The ultimate media player', ch: 'latest/stable' },
    firefox: { ver: '124.0.1', rev: 3836, pub: 'mozilla✓', summary: 'Mozilla Firefox web browser', ch: 'latest/stable' },
    code: { ver: '1.87.2', rev: 155, pub: 'vscode✓', summary: 'Code editing. Redefined.', ch: 'latest/stable', classic: true },
    'node': { ver: '20.11.1', rev: 8000, pub: 'iojs✓', summary: 'Node.js runtime', ch: '20/stable', classic: true },
  };
  const snapState = (sh) => sh.sys.snaps || (sh.sys.snaps = { core20: { ver: '20240416', rev: 2318, pub: 'canonical✓', ch: 'latest/stable', notes: 'base' }, lxd: { ver: '5.21.1', rev: 28463, pub: 'canonical✓', ch: '5.21/stable', notes: '-' }, snapd: { ver: '2.62', rev: 21759, pub: 'canonical✓', ch: 'latest/stable', notes: 'snapd' } });
  register('snap', async (ctx, args) => {
    const sh = ctx.shell, st = snapState(sh);
    const sub = args[0]; const names = args.slice(1).filter(a => !a.startsWith('-'));
    const cols = (rows) => { const w = rows[0].map((_, i) => Math.max(...rows.map(r => String(r[i]).length))); return rows.map(r => r.map((c, i) => i === r.length - 1 ? String(c) : String(c).padEnd(w[i])).join('  ')).join('\n') + '\n'; };
    switch (sub) {
      case 'list': { if (!Object.keys(st).length) { ctx.err('No snaps are installed yet. Try \'snap install hello-world\'.\n'); return 0; } ctx.out(cols([['Name', 'Version', 'Rev', 'Tracking', 'Publisher', 'Notes'], ...Object.entries(st).map(([n, s]) => [n, s.ver, s.rev, s.ch, s.pub, s.notes || (SNAPS[n] && SNAPS[n].classic ? 'classic' : '-')])])); return 0; }
      case 'find': case 'search': { const q = (names[0] || '').toLowerCase(); const res = Object.entries(SNAPS).filter(([n, s]) => !q || n.includes(q) || s.summary.toLowerCase().includes(q)); if (!res.length) { ctx.err(`No matching snaps for "${names[0]}"\n`); return 0; } ctx.out(cols([['Name', 'Version', 'Publisher', 'Notes', 'Summary'], ...res.map(([n, s]) => [n, s.ver, s.pub, s.classic ? 'classic' : '-', s.summary])])); return 0; }
      case 'info': { const n = names[0]; const s = SNAPS[n] || st[n]; if (!s) { ctx.err(`error: no snap found for "${n}"\n`); return 1; } ctx.out(`name:      ${n}\nsummary:   ${s.summary || ''}\npublisher: ${s.pub}\nlicense:   unset\nchannels:\n  latest/stable: ${s.ver} (${s.rev})\n${st[n] ? `installed:  ${s.ver} (${s.rev})\n` : ''}`); return 0; }
      case 'install': {
        if (!names.length) { ctx.err('error: the required argument `<snap>` was not provided\n'); return 64; }
        if (!root(ctx)) { ctx.err('error: access denied (try with sudo)\n'); return 1; }
        for (const n of names) {
          const s = SNAPS[n];
          if (!s) { ctx.err(`error: snap "${n}" not found\n`); return 1; }
          if (s.classic && !args.includes('--classic')) { ctx.err(`error: This revision of snap "${n}" was published using classic confinement and thus may perform\n       arbitrary system changes outside of the security sandbox that snaps are\n       usually confined to, which may put your system at risk.\n\n       If you understand and want to proceed repeat the command including --classic.\n`); return 1; }
          if (st[n]) { ctx.err(`snap "${n}" is already installed\n`); continue; }
          st[n] = { ver: s.ver, rev: s.rev, pub: s.pub, ch: s.ch, summary: s.summary, notes: s.classic ? 'classic' : '-' };
          ctx.out(`${n} ${s.ver} from ${s.pub.replace('✓', '')}✓ installed\n`.replace('canonical✓', 'Canonical✓'));
          Journal.add(sh, { unit: 'snapd.service', ident: 'snapd', pid: sh.nextPid++, msg: `Installed snap ${n}`, facility: 'daemon' });
        }
        return 0;
      }
      case 'remove': case 'uninstall': {
        if (!root(ctx)) { ctx.err('error: access denied (try with sudo)\n'); return 1; }
        for (const n of names) { if (!st[n]) { ctx.err(`error: snap "${n}" is not installed\n`); return 1; } if (['core20', 'snapd', 'lxd'].includes(n) && false) return 1; delete st[n]; ctx.out(`${n} removed\n`); }
        return 0;
      }
      case 'refresh': { if (!root(ctx)) { ctx.err('error: access denied (try with sudo)\n'); return 1; } ctx.out('All snaps up to date.\n'); return 0; }
      case 'version': ctx.out('snap    2.62+22.04ubuntu0.1\nsnapd   2.62+22.04ubuntu0.1\nseries  16\nubuntu  22.04\nkernel  5.15.0-105-generic\n'); return 0;
      default: ctx.err('Usage: snap <command> [<options>...]\n\nCommands: list  find  info  install  remove  refresh  version\n'); return sub ? 1 : 0;
    }
  }, 'snap - tool to interact with snaps\n\nUsage: snap list                 installed snaps\n       snap find WORD           search the Snap Store\n       sudo snap install NAME   install (add --classic for classic snaps)\n       sudo snap remove NAME    remove\n       snap info NAME');

  /* ================= flatpak ================= */
  const FP_APPS = {
    'org.gnome.Calculator': { name: 'Calculator', ver: '45.0', summary: 'Perform arithmetic, scientific or financial calculations', runtime: 'org.gnome.Platform/x86_64/45' },
    'org.videolan.VLC': { name: 'VLC', ver: '3.0.20', summary: 'The ultimate media player', runtime: 'org.kde.Platform/x86_64/5.15-23.08' },
    'org.mozilla.firefox': { name: 'Firefox', ver: '124.0.1', summary: 'Fast, Private and Safe Web Browser', runtime: 'org.freedesktop.Platform/x86_64/23.08' },
    'org.gimp.GIMP': { name: 'GNU Image Manipulation Program', ver: '2.10.36', summary: 'Create images and edit photographs', runtime: 'org.gnome.Platform/x86_64/45' },
    'org.gnome.TextEditor': { name: 'Text Editor', ver: '45.1', summary: 'View and edit text files', runtime: 'org.gnome.Platform/x86_64/45' },
  };
  const FP_URLS = ['https://flathub.org/repo/flathub.flatpakrepo', 'https://dl.flathub.org/repo/flathub.flatpakrepo'];
  const fpState = (sh) => sh.sys.flatpak || (sh.sys.flatpak = { remotes: [], apps: [] });
  register('flatpak', async (ctx, args) => {
    const sh = ctx.shell, st = fpState(sh);
    const flags = new Set(args.filter(a => a.startsWith('-')));
    const pos = args.filter(a => !a.startsWith('-'));
    const sub = pos.shift();
    const user = flags.has('--user');
    const need = (op) => { if (!user && !root(ctx)) { ctx.err(`error: Flatpak system operation ${op} not allowed for user\n`); return true; } return false; };
    const inst = user ? 'user' : 'system';
    const cols = (rows) => { const w = rows[0].map((_, i) => Math.max(...rows.map(r => String(r[i]).length))); return rows.map(r => r.map((c, i) => i === r.length - 1 ? String(c) : String(c).padEnd(w[i])).join('  ')).join('\n') + '\n'; };
    switch (sub) {
      case 'remotes': { if (!st.remotes.length) return 0; ctx.out(cols([['Name', 'Options'], ...st.remotes.map(r => [r.name, r.scope])])); return 0; }
      case 'remote-add': {
        const [name, url] = pos;
        if (!name || !url) { ctx.err('error: NAME and LOCATION must be specified\n'); return 1; }
        if (need('ModifyRepo')) return 1;
        const ex = st.remotes.find(r => r.name === name && r.scope === inst);
        if (ex) { if (flags.has('--if-not-exists')) return 0; ctx.err(`error: Remote '${name}' already exists\n`); return 1; }
        if (!FP_URLS.includes(url) && !/\.flatpakrepo$/.test(url)) { ctx.err(`error: Can't load uri ${url}: Server returned status 404: Not Found\n`); return 1; }
        st.remotes.push({ name, scope: inst, url });
        return 0;
      }
      case 'remote-delete': { if (need('ModifyRepo')) return 1; const i = st.remotes.findIndex(r => r.name === pos[0]); if (i < 0) { ctx.err(`error: Remote "${pos[0]}" not found\n`); return 1; } st.remotes.splice(i, 1); return 0; }
      case 'install': {
        const [remote, id] = pos.length >= 2 ? pos : [null, pos[0]];
        if (!id) { ctx.err('error: At least one REF must be specified\n'); return 1; }
        if (remote && !st.remotes.some(r => r.name === remote)) { ctx.err(`error: No remote refs found for '${remote}'\n`); return 1; }
        if (!remote && !st.remotes.length) { ctx.err(`error: No remote refs found for '${id}'\n`); return 1; }
        const app = FP_APPS[id];
        if (!app) { ctx.err(`error: Nothing matches ${id} in remote ${remote || 'flathub'}\n`); return 1; }
        if (need('Deploy')) return 1;
        if (st.apps.some(a => a.id === id && a.scope === inst)) { ctx.err(`Skipping: ${id}/x86_64/stable is already installed\n`); return 0; }
        ctx.out(`Looking for matches…\n`);
        if (!flags.has('-y') && !flags.has('--assumeyes') && !flags.has('--noninteractive')) {
          ctx.out(`Required runtime for ${id}/x86_64/stable (runtime/${app.runtime}) found in remote ${remote || 'flathub'}\n`);
          const ans = await ctx.term.readLine('Do you want to install it? [Y/n]: ');
          if (ans === null || /^n/i.test((ans || '').trim())) { ctx.err('error: Aborted by user\n'); return 1; }
        }
        ctx.out(`\n        ID                                   Branch   Op   Remote   Download\n 1. [✓] ${app.runtime.split('/')[0].padEnd(36)} ${app.runtime.split('/')[2].padEnd(8)} i    ${(remote || 'flathub').padEnd(8)} < 290.2 MB\n 2. [✓] ${id.padEnd(36)} stable   i    ${(remote || 'flathub').padEnd(8)} < 3.1 MB\n\nInstallation complete.\n`);
        st.apps.push({ id, scope: inst, remote: remote || 'flathub' });
        return 0;
      }
      case 'uninstall': case 'remove': {
        const id = pos[0];
        const a = st.apps.find(x => x.id === id && (user ? x.scope === 'user' : true));
        if (!id) { ctx.err('error: At least one REF must be specified\n'); return 1; }
        if (!a) { ctx.err(`error: ${id}/*unspecified*/*unspecified* not installed\n`); return 1; }
        if (need('Uninstall') && a.scope === 'system') return 1;
        if (!flags.has('-y') && !flags.has('--assumeyes')) { ctx.out(`        ID                    Branch    Op\n 1. [-] ${id}  stable    r\n`); const ans = await ctx.term.readLine('Proceed with these changes to the system installation? [Y/n]: '); if (ans === null || /^n/i.test((ans || '').trim())) { ctx.err('error: Aborted by user\n'); return 1; } }
        st.apps.splice(st.apps.indexOf(a), 1);
        ctx.out('Uninstall complete.\n');
        return 0;
      }
      case 'list': {
        if (!st.apps.length) return 0;
        ctx.out(cols([['Name', 'Application ID', 'Version', 'Branch', 'Installation'], ...st.apps.map(a => [FP_APPS[a.id].name, a.id, FP_APPS[a.id].ver, 'stable', a.scope])]));
        return 0;
      }
      case 'search': { const q = (pos[0] || '').toLowerCase(); const res = Object.entries(FP_APPS).filter(([id, a]) => id.toLowerCase().includes(q) || a.name.toLowerCase().includes(q)); if (!res.length) { ctx.out('No matches found\n'); return 0; } ctx.out(cols([['Name', 'Description', 'Application ID', 'Version', 'Branch', 'Remotes'], ...res.map(([id, a]) => [a.name, a.summary, id, a.ver, 'stable', 'flathub'])])); return 0; }
      case 'info': { const a = FP_APPS[pos[0]]; if (!a) { ctx.err(`error: ${pos[0]}/*unspecified*/*unspecified* not installed\n`); return 1; } ctx.out(`${a.name} - ${a.summary}\n\n          ID: ${pos[0]}\n         Ref: app/${pos[0]}/x86_64/stable\n        Arch: x86_64\n      Branch: stable\n     Version: ${a.ver}\n`); return 0; }
      case 'run': { const a = st.apps.find(x => x.id === pos[0]); if (!a) { ctx.err(`error: app/${pos[0]}/x86_64/master not installed\n`); return 1; } ctx.out(`(${FP_APPS[a.id].name} would open a window on a desktop; this terminal-only lab cannot show it.)\n`); return 0; }
      case 'update': ctx.out('Looking for updates…\n\nNothing to do.\n'); return 0;
      case '--version': case undefined: ctx.out('Flatpak 1.12.7\n'); return 0;
      default: ctx.err(`error: Unknown command '${sub}'\n`); return 1;
    }
  }, 'flatpak - build, install and run applications and runtimes\n\nUsage: flatpak remotes\n       sudo flatpak remote-add [--if-not-exists] NAME URL   e.g. flathub https://flathub.org/repo/flathub.flatpakrepo\n       sudo flatpak install REMOTE APP-ID                   e.g. flathub org.gnome.Calculator   (-y skips questions)\n       flatpak list      sudo flatpak uninstall APP-ID      flatpak search WORD\n\nAdd --user to work in your own account instead of system-wide (no sudo needed).');
})();
