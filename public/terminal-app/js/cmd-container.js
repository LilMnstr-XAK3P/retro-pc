/* Containers: one engine behind both `docker` (system daemon, needs root or the docker group) and
   `podman` (rootless, per user). Images come from a small catalog; containers get their own filesystem
   (bind mounts share the host's nodes), their own process table and shell, publish ports into the
   host's listener table, and `build` runs Dockerfile / Containerfile steps for real. */
'use strict';

window.HTTP_SERVERS = window.HTTP_SERVERS || [];     // functions (shell, port, path) -> {status, body} | null

const CATALOG = {
  ubuntu: { tags: ['latest', '22.04', '24.04', '20.04'], size: 77.9, cmd: ['bash'], os: 'Ubuntu 22.04.4 LTS', osid: 'ubuntu', arch: 'amd64' },
  debian: { tags: ['latest', '12', 'bookworm', '11'], size: 117, cmd: ['bash'], os: 'Debian GNU/Linux 12 (bookworm)', osid: 'debian' },
  alpine: { tags: ['latest', '3.19', '3.18'], size: 7.8, cmd: ['/bin/sh'], os: 'Alpine Linux v3.19', osid: 'alpine' },
  busybox: { tags: ['latest', '1.36'], size: 4.4, cmd: ['sh'], os: 'Buildroot 2023.02', osid: 'buildroot' },
  'hello-world': { tags: ['latest'], size: 0.02, cmd: ['/hello'], hello: true, os: '' },
  httpd: { tags: ['latest', '2.4', '2.4.58'], size: 148, cmd: ['httpd-foreground'], ports: [80], main: 'httpd', workdir: '/usr/local/apache2', docroot: '/usr/local/apache2/htdocs', page: '<html><body><h1>It works!</h1></body></html>\n', os: 'Debian GNU/Linux 12 (bookworm)', osid: 'debian', server: 'Apache/2.4.58 (Unix)' },
  nginx: { tags: ['latest', '1.25', 'alpine', 'stable'], size: 187, cmd: ['nginx', '-g', 'daemon off;'], entry: ['/docker-entrypoint.sh'], ports: [80], main: 'nginx', docroot: '/usr/share/nginx/html', page: '<!DOCTYPE html>\n<html>\n<head>\n<title>Welcome to nginx!</title>\n</head>\n<body>\n<h1>Welcome to nginx!</h1>\n<p>If you see this page, the nginx web server is successfully installed and working. Further configuration is required.</p>\n</body>\n</html>\n', os: 'Debian GNU/Linux 12 (bookworm)', osid: 'debian', server: 'nginx/1.25.4' },
  redis: { tags: ['latest', '7', '7.2'], size: 138, cmd: ['redis-server'], ports: [6379], main: 'redis-server', os: 'Debian GNU/Linux 12 (bookworm)', osid: 'debian' },
};
const LAYERS = ['a2318d6c47ec', '8d1e4b0c7a52', '61e01337cf5b', 'e2bd9d4d0a3f', '9269ba3950bb', 'c0b5e3a1f7d4'];
const ADJ = ['quirky', 'brave', 'eager', 'happy', 'jolly', 'kind', 'lucid', 'nifty', 'pensive', 'serene', 'zealous', 'vibrant'];
const NOUN = ['turing', 'lovelace', 'hopper', 'ritchie', 'thompson', 'torvalds', 'knuth', 'curie', 'euler', 'noether', 'shannon', 'wozniak'];

const Ctr = {
  hex(seed, n) { let h = 2166136261; const out = []; let s = String(seed); for (let i = 0; i < n; i++) { for (const ch of s + i) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0; out.push((h & 15).toString(16)); s = out.join('').slice(-6) + s.slice(0, 8); } return out.join(''); },
  rand(n) { return Array.from({ length: n }, () => '0123456789abcdef'[Math.floor(Math.random() * 16)]).join(''); },
  store(shell, engine, user) {
    const key = engine === 'docker' ? 'docker' : 'podman:' + user;
    const all = shell.sys.ctr || (shell.sys.ctr = {});
    return all[key] || (all[key] = { engine, images: [], containers: [], key });
  },
  allStores(shell) { return Object.values(shell.sys.ctr || {}); },
  // every container / image across engines (labs check state without caring which tool was used)
  containers(shell) { return this.allStores(shell).flatMap(s => s.containers.map(c => ({ ...c, _c: c, engine: s.engine }))); },
  images(shell) { return this.allStores(shell).flatMap(s => s.images.map(i => ({ ...i, engine: s.engine }))); },

  /* ---- references ---- */
  parseRef(ref) {
    let r = String(ref), tag = 'latest', explicitTag = false;
    const at = r.indexOf('@'); if (at > 0) r = r.slice(0, at);
    const m = /^(.*?)(?::([\w.-]+))?$/.exec(r);
    if (/:[\w.-]+$/.test(r) && !/:\d+\//.test(r)) { r = m[1]; tag = m[2]; explicitTag = true; }
    let registry = null, repo = r;
    const parts = r.split('/');
    if (parts.length > 1 && (/[.:]/.test(parts[0]) || parts[0] === 'localhost')) { registry = parts[0]; repo = parts.slice(1).join('/'); }
    return { registry, repo, tag, explicitTag, short: !registry };
  },
  catalogName(repo) { return repo.replace(/^library\//, ''); },
  localMatch(store, ref) {
    const p = this.parseRef(ref);
    for (const img of store.images) for (const r of img.refs) {
      const rp = this.parseRef(r.repo + ':' + r.tag);
      const norm = (x) => x.replace(/^(docker\.io\/)?(library\/)?/, '').replace(/^localhost\//, '');
      if (norm((rp.registry ? rp.registry + '/' : '') + rp.repo) === norm((p.registry ? p.registry + '/' : '') + p.repo) && rp.tag === p.tag) return img;
    }
    const byId = store.images.find(i => i.id.startsWith(ref));
    return byId || null;
  },
  display(store, r) { return store.engine === 'docker' ? r.repo.replace(/^docker\.io\/(library\/)?/, '').replace(/^localhost\//, '') : r.repo; },

  /* ---- filesystems ---- */
  baseFs(def) {
    const keep = VFS.umask; VFS.umask = 0o022;
    const fs = new VFS();
    VFS.umask = keep;
    const put = (p, c, mode) => { let cur = ''; for (const part of p.split('/').slice(1, -1)) { cur += '/' + part; if (!fs.lookup(cur)) fs.mkdir(cur, { owner: 'root', group: 'root', mode: 0o755 }); } fs.writeFile(p, c, { owner: 'root', group: 'root', mode: mode || 0o644 }); };
    if (def.os) put('/etc/os-release', `PRETTY_NAME="${def.os}"\nNAME="${def.os.split(' ')[0]}"\nID=${def.osid}\n`);
    // a container has only root (and the usual system accounts) — nothing of the host's student account
    if (def.docroot) put(def.docroot + '/index.html', def.page);
    if (def.main === 'httpd') { put('/usr/local/apache2/conf/httpd.conf', 'ServerRoot "/usr/local/apache2"\nListen 80\nDocumentRoot "/usr/local/apache2/htdocs"\n'); put('/usr/local/apache2/bin/httpd', '\x7fELF httpd\n', 0o755); put('/usr/local/apache2/logs/httpd.pid', ''); }
    if (def.main === 'nginx') { put('/etc/nginx/nginx.conf', 'user nginx;\nworker_processes auto;\nevents { worker_connections 1024; }\nhttp { include /etc/nginx/conf.d/*.conf; }\n'); put('/etc/nginx/conf.d/default.conf', 'server {\n    listen 80;\n    location / { root /usr/share/nginx/html; index index.html; }\n}\n'); }
    if (def.hello) put('/hello', '\x7fELF hello\n', 0o755);
    return fs;
  },
  newImageRoot(def) { return this.baseFs(def).root; },
  fsFromImage(img) {
    const keep = VFS.umask; VFS.umask = 0o022;
    const fs = new VFS(); VFS.umask = keep;
    fs.root = fs.copyNode(img.root);
    fs.root.mode = 0o755;
    return fs;
  },

  /* ---- containers need a shell of their own ---- */
  makeShell(c, img) {
    const fs = c.fs;
    const term = { write() {}, writeln() {}, writeHTML() {}, clear() {}, renderInput() {}, scrollToBottom() {}, readLine: async () => null, readSecret: async () => null, readAllInput: async () => '', openEditor: async () => ({ saved: false }), inputQueue: [] };
    const keepSched = window.SCHED_AUTO; window.SCHED_AUTO = false;
    let cs;
    try { cs = new Shell(fs, term); } finally { window.SCHED_AUTO = keepSched; }
    cs.becomeUser('root'); cs.cwd = img.config.workdir || '/'; cs.env.PWD = cs.cwd; cs.env.HOSTNAME = c.id.slice(0, 12); cs.env.HOME = '/root';
    cs.env.PATH = '/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin' + (img.config.workdir ? ':' + img.config.workdir + '/bin' : '');
    for (const e of (c.env || [])) { const i = e.indexOf('='); cs.env[e.slice(0, i)] = e.slice(i + 1); }
    cs.sys.procs = new Map();
    cs.userdb = { root: { pw: 'root' } };
    cs.isContainer = true;
    // a container image carries only the basics: apt inside it really has things to install
    const keep = new Set(['base-files', 'bash', 'dash', 'coreutils', 'util-linux', 'procps', 'grep', 'sed', 'findutils', 'tar', 'gzip', 'diffutils', 'less', 'passwd', 'login', 'hostname', 'systemd', 'dbus', 'ca-certificates', 'tzdata', 'openssl', 'libssl3']);
    const ps = Pkg.st(cs);
    for (const n of Object.keys(ps.inst)) if (!keep.has(n)) delete ps.inst[n];
    Pkg.writeStatus(cs);
    return cs;
  },
  async execIn(c, line, o = {}) {
    const cs = c.cs;
    let buf = '';
    const sink = (s) => { buf += Shell.stripColor(s); };
    cs.outSinks.push(sink); cs.errSinks.push(sink);
    const snap = cs._snapshot();
    let code = 0;
    try { code = await cs._execSource(line, { ctrl: cs.newCtrl(), pid: cs.nextPid++ }); }
    catch (e) { code = (e && e.code) || 1; if (!(e instanceof ShellCF)) buf += String(e && e.message) + '\n'; }
    finally { cs.outSinks.pop(); cs.errSinks.pop(); if (!o.keepState) cs._restore(snap); }
    return { out: buf, code: typeof code === 'number' ? code : 0 };
  },
  quote(a) { return /^[\w@%+=:,./-]+$/.test(a) ? a : "'" + a.replace(/'/g, "'\\''") + "'"; },

  /* ---- running state: process table, listeners ---- */
  attach(shell, store, c) {
    const user = store.engine === 'docker' ? 'root' : c.owner;
    const img = c.image;
    const pids = [];
    const main = Procs.spawn(shell, { user, comm: (c.main || 'sh').slice(0, 15), args: c.cmdline, ppid: 1, tag: 'ctr:' + c.id, tty: '?', mem: 0.2, vsz: 25000, rss: 6000 });
    pids.push(main.pid);
    c.pid = main.pid;
    const lis = [];
    for (const p of c.ports) {
      const proxy = Procs.spawn(shell, { user, comm: store.engine === 'docker' ? 'docker-proxy' : 'rootlessport', args: store.engine === 'docker' ? `/usr/bin/docker-proxy -proto tcp -host-ip 0.0.0.0 -host-port ${p.host} -container-ip 172.17.0.2 -container-port ${p.cont}` : 'rootlessport', ppid: 1, tag: 'ctr:' + c.id, tty: '?', mem: 0.1 });
      pids.push(proxy.pid);
      const l = { proto: 'tcp', addr: '0.0.0.0', port: p.host, pid: proxy.pid, comm: proxy.comm, user, ctr: c.id };
      lis.push(l); (shell.sys.extraListeners = shell.sys.extraListeners || []).push(l);
    }
    c.procs = pids; c.listeners = lis;
    // the container's own process table: PID 1 is its main command
    const cs = c.cs;
    cs.sys.procs = new Map();
    Procs.spawn(cs, { pid: 1, ppid: 0, user: 'root', comm: (c.main || 'sh').slice(0, 15), args: c.cmdline, tty: '?', mem: 0.2 });
  },
  detach(shell, c) {
    for (const pid of (c.procs || [])) Procs.remove(shell, pid);
    if (shell.sys.extraListeners) shell.sys.extraListeners = shell.sys.extraListeners.filter(l => l.ctr !== c.id);
    c.procs = []; c.listeners = [];
    if (c.cs) c.cs.sys.procs = new Map();
  },
  portUsed(shell, port) { return Systemd.listeners(shell).find(l => l.port === port) || null; },

  http(shell, port, path) {
    for (const s of this.allStores(shell)) for (const c of s.containers) {
      if (c.status !== 'running') continue;
      const p = c.ports.find(x => x.host === port);
      if (!p) continue;
      const doc = c.image.config.docroot;
      if (!doc) return { status: 200, body: '' };
      const rel = path === '/' || path === '' ? '/index.html' : path;
      const nd = c.fs.lookup(doc + rel) || c.fs.lookup(doc + rel + '/index.html');
      if (nd && nd.type === 'file') return { status: 200, body: nd.content, server: c.image.config.server };
      return { status: 404, body: '<!DOCTYPE html><html><body><h1>404 Not Found</h1></body></html>\n', server: c.image.config.server };
    }
    return null;
  },
};
window.Ctr = Ctr;
window.HTTP_SERVERS.push((shell, port, path) => Ctr.http(shell, port, path));

/* system web servers answer HTTP too (nginx, apache2, lighttpd serve /var/www/html) */
window.HTTP_SERVERS.push((shell, port, path) => {
  const l = Systemd.listeners(shell).find(x => x.port === port && /^(apache2|nginx|lighttpd)\.service$/.test(x.unit || ''));
  if (!l) return null;
  const root = l.unit === 'lighttpd.service' ? '/var/www/html' : '/var/www/html';
  const rel = path === '/' || path === '' ? '/index.html' : path;
  const nd = shell.fs.lookup(root + rel);
  const server = l.unit === 'apache2.service' ? 'Apache/2.4.52 (Ubuntu)' : l.unit === 'nginx.service' ? 'nginx/1.18.0 (Ubuntu)' : 'lighttpd/1.4.63';
  if (nd && nd.type === 'file') return { status: 200, body: nd.content, server };
  return { status: 404, body: '<html><head><title>404 Not Found</title></head><body><h1>Not Found</h1></body></html>\n', server };
});

/* ============================ the commands ============================ */
(function () {
  const ago = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); if (s < 5) return 'Less than a second ago'; if (s < 60) return `${s} seconds ago`; if (s < 3600) return `${Math.floor(s / 60)} minute${Math.floor(s / 60) > 1 ? 's' : ''} ago`; if (s < 86400) return `${Math.floor(s / 3600)} hour${Math.floor(s / 3600) > 1 ? 's' : ''} ago`; return `${Math.floor(s / 86400)} day${Math.floor(s / 86400) > 1 ? 's' : ''} ago`; };
  const agoP = (ms) => { const a = ago(ms); return a.replace('Less than a second ago', 'Less than a second ago'); };
  const size = (mb) => mb >= 1000 ? (mb / 1000).toFixed(2) + 'GB' : mb >= 1 ? Math.round(mb) + 'MB' : Math.round(mb * 1000) + 'kB';
  const sizeP = (mb) => mb >= 1000 ? (mb / 1000).toFixed(1) + ' GB' : mb >= 1 ? mb.toFixed(1) + ' MB' : (mb * 1000).toFixed(0) + ' kB';
  const table = (rows, sep = '   ') => { const w = rows[0].map((_, i) => Math.max(...rows.map(r => String(r[i]).length))); return rows.map(r => r.map((c, i) => i === r.length - 1 ? String(c) : String(c).padEnd(w[i])).join(sep)).join('\n') + '\n'; };
  const fmtGo = (tpl, row) => tpl.replace(/\{\{\s*\.([\w.]+)\s*\}\}/g, (_, k) => (row[k] !== undefined ? row[k] : '')).replace(/\\t/g, '\t').replace(/\\n/g, '\n');

  function engine(name) {
    return async (ctx, argv) => {
      const sh = ctx.shell;
      const isDocker = name === 'docker';
      const user = ctx.user;
      // ----- access to the engine -----
      if (isDocker) {
        if (Systemd.rt(sh, 'docker.service').active !== 'active') { ctx.err('Cannot connect to the Docker daemon at unix:///var/run/docker.sock. Is the docker daemon running?\n'); return 1; }
        const inGroup = Acct.groupsOf(sh.fs, user).includes('docker');
        if (user !== 'root' && !inGroup) { ctx.err('permission denied while trying to connect to the Docker daemon socket at unix:///var/run/docker.sock: Get "http://%2Fvar%2Frun%2Fdocker.sock/v1.24/containers/json": dial unix /var/run/docker.sock: connect: permission denied\n'); return 1; }
      }
      const store = Ctr.store(sh, name, user);
      const sub0 = argv[0];
      const eff = (sub0 === 'container' || sub0 === 'image') ? (argv[1] === 'ls' || argv[1] === 'list' ? (sub0 === 'container' ? 'ps' : 'images') : argv[1]) : sub0;
      const RUNV = ['p', 'publish', 'v', 'volume', 'e', 'env', 'name', 'u', 'user', 'w', 'workdir', 'hostname', 'restart', 'entrypoint', 'network', 'net', 'm', 'memory', 'cpus', 'platform', 'label', 'l', 'env-file', 'mount', 'pull', 'cap-add', 'add-host', 'dns', 'cpu-shares', 'log-driver', 'pod', 'userns'];
      const VSETS = { run: RUNV, create: RUNV, exec: ['e', 'env', 'u', 'user', 'w', 'workdir'], build: ['t', 'tag', 'f', 'file', 'build-arg', 'label', 'platform', 'network', 'target', 'pull'], logs: ['tail', 'n', 'since', 'until'], ps: ['format', 'filter', 'n', 'last'], images: ['format', 'filter'], stop: ['t', 'time'], restart: ['t', 'time'], inspect: ['f', 'format', 'type'], rmi: [], rm: [] };
      const valueOpts = new Set(VSETS[eff] || ['format', 'filter']);
      const MULTI = { p: 'p', publish: 'p', v: 'v', volume: 'v', e: 'e', env: 'e', t: 't', tag: 't', f: 'f', file: 'f' };
      const stopAtFirst = ['run', 'exec', 'create'].includes(eff);
      const o = { flags: new Set(), vals: {}, multi: { p: [], v: [], e: [], t: [], f: [] }, pos: [] };
      const rest = argv.slice(1);
      for (let i = 0; i < rest.length; i++) {
        const a = rest[i];
        if (a === '--') { o.pos.push(...rest.slice(i + 1)); break; }
        if (a.startsWith('--')) {
          const eq = a.indexOf('='); const n = eq === -1 ? a.slice(2) : a.slice(2, eq);
          if (valueOpts.has(n)) { const v = eq === -1 ? rest[++i] : a.slice(eq + 1); o.vals[n] = v; if (MULTI[n]) o.multi[MULTI[n]].push(v); }
          else o.flags.add(n);
          continue;
        }
        if (a.startsWith('-') && a.length > 1) {
          for (let k = 1; k < a.length; k++) {
            const c = a[k];
            if (valueOpts.has(c)) { const v = a.length > k + 1 ? a.slice(k + 1) : rest[++i]; o.vals[c] = v; if (MULTI[c]) o.multi[MULTI[c]].push(v); break; }
            o.flags.add(c);
          }
          continue;
        }
        if (stopAtFirst) { o.pos.push(...rest.slice(i)); break; }
        o.pos.push(a);
      }
      const has = (...f) => f.some(x => o.flags.has(x));
      const out = (s) => ctx.out(s);
      const err = (s) => ctx.err(s);
      const ERR = (m) => err((isDocker ? 'Error response from daemon: ' : 'Error: ') + m + '\n');
      const sub = sub0 === 'container' || sub0 === 'image' ? (o.pos.shift(), argv[1]) : sub0;
      const grp = sub0 === 'container' ? 'c' : sub0 === 'image' ? 'i' : null;
      const subName = grp && ({ ls: grp === 'c' ? 'ps' : 'images', list: grp === 'c' ? 'ps' : 'images', rm: grp === 'c' ? 'rm' : 'rmi', remove: grp === 'c' ? 'rm' : 'rmi' }[sub]) || sub;

      /* ---- helpers on this store ---- */
      const findC = (ref) => store.containers.find(c => c.id.startsWith(ref) || c.name === ref) || null;
      const noC = (ref) => { if (isDocker) err(`Error response from daemon: No such container: ${ref}\n`); else err(`Error: no container with name or ID "${ref}" found: no such container\n`); return 1; };

      /* ---- pull ---- */
      async function pull(refIn, quiet) {
        const p = Ctr.parseRef(refIn);
        const repo = Ctr.catalogName(p.registry ? (p.registry === 'docker.io' ? p.repo : null) || '' : p.repo);
        if (p.registry && !['docker.io', 'index.docker.io'].includes(p.registry)) {
          if (isDocker) err(`Error response from daemon: Get "https://${p.registry}/v2/": dial tcp: lookup ${p.registry} on 127.0.0.53:53: no such host\n`);
          else err(`Trying to pull ${p.registry}/${p.repo}:${p.tag}...\nError: initializing source docker://${p.registry}/${p.repo}:${p.tag}: pinging container registry ${p.registry}: Get "https://${p.registry}/v2/": dial tcp: lookup ${p.registry}: no such host\n`);
          return null;
        }
        const def = CATALOG[repo];
        if (!def) {
          if (isDocker) err(`Error response from daemon: pull access denied for ${repo}, repository does not exist or may require 'docker login': denied: requested access to the resource is denied\n`);
          else err(`Resolving "${repo}" using unqualified-search registries (/etc/containers/registries.conf)\nTrying to pull docker.io/library/${repo}:${p.tag}...\nError: initializing source docker://${repo}:${p.tag}: reading manifest ${p.tag} in docker.io/library/${repo}: requested access to the resource is denied\n`);
          return null;
        }
        if (!def.tags.includes(p.tag)) {
          if (isDocker) err(`Error response from daemon: manifest for ${repo}:${p.tag} not found: manifest unknown: manifest unknown\n`);
          else err(`Trying to pull docker.io/library/${repo}:${p.tag}...\nError: initializing source docker://${repo}:${p.tag}: reading manifest ${p.tag} in docker.io/library/${repo}: manifest unknown\n`);
          return null;
        }
        const full = `docker.io/library/${repo}`;
        let img = Ctr.localMatch(store, `${full}:${p.tag}`);
        const n = def.size > 50 ? 5 : def.size > 5 ? 3 : 1;
        if (!quiet) {
          if (isDocker) { if (!p.explicitTag) out('Using default tag: latest\n'); out(`${p.tag}: Pulling from library/${repo}\n`); for (let k = 0; k < n; k++) out(`${LAYERS[k]}: Pull complete\n`); }
          else { if (p.short) out(`Resolved "${repo}" as an alias (/etc/containers/registries.conf.d/000-shortnames.conf)\n`); out(`Trying to pull ${full}:${p.tag}...\nGetting image source signatures\n`); for (let k = 0; k < n; k++) out(`Copying blob ${LAYERS[k]} done\n`); out('Copying config ' + Ctr.hex(repo + p.tag, 6) + ' done\nWriting manifest to image destination\n'); if (!isDocker) out('Storing signatures\n'); }
        }
        const digest = 'sha256:' + Ctr.hex(repo + p.tag + 'd', 64);
        if (img) { if (!quiet && isDocker) out(`Digest: ${digest}\nStatus: Image is up to date for ${repo}:${p.tag}\n${full}:${p.tag}\n`); else if (!quiet) out(Ctr.hex(repo + p.tag, 12) + '\n'); return img; }
        const id = Ctr.hex(repo + (def.tags[0] === p.tag ? 'latest' : p.tag), 64);
        const existing = store.images.find(x => x.id === id);
        if (existing) { existing.refs.push({ repo: full, tag: p.tag }); img = existing; }
        else {
          img = { id, refs: [{ repo: full, tag: p.tag }], created: Clock.now(sh) - 12 * 86400000, size: def.size, def, config: { cmd: def.cmd, entry: def.entry || null, ports: def.ports || [], workdir: def.workdir || '', docroot: def.docroot || '', page: def.page, main: def.main, hello: def.hello, server: def.server, env: [] }, root: Ctr.newImageRoot(def), layers: n };
          store.images.push(img);
        }
        if (!quiet) { if (isDocker) out(`Digest: ${digest}\nStatus: Downloaded newer image for ${repo}:${p.tag}\n${full}:${p.tag}\n`); else out(id.slice(0, 12) + '\n'); }
        return img;
      }

      /* ---- run / create ---- */
      async function runLike(create) {
        const img0 = o.pos[0];
        if (!img0) { err(isDocker ? `"docker ${sub}" requires at least 1 argument.\nSee 'docker ${sub} --help'.\n\nUsage:  docker ${sub} [OPTIONS] IMAGE [COMMAND] [ARG...]  Create and run a new container from an image\n` : `Error: must specify image\n`); return isDocker ? 125 : 125; }
        let img = Ctr.localMatch(store, img0);
        if (!img) {
          if (isDocker) { const p = Ctr.parseRef(img0); out(`Unable to find image '${Ctr.catalogName(p.repo)}:${p.tag}' locally\n`); }
          img = await pull(img0, false);
          if (!img) return 125;
        }
        const name = o.vals.name || `${ADJ[Math.floor(Math.random() * ADJ.length)]}_${NOUN[Math.floor(Math.random() * NOUN.length)]}`;
        if (store.containers.some(c => c.name === name)) {
          const ex = store.containers.find(c => c.name === name);
          if (isDocker) err(`docker: Error response from daemon: Conflict. The container name "/${name}" is already in use by container "${ex.id}". You have to remove (or rename) that container to be able to reuse that name.\nSee 'docker run --help'.\n`);
          else err(`Error: creating container storage: the container name "${name}" is already in use by ${ex.id}. You have to remove that container to be able to reuse that name: that name is already in use\n`);
          return 125;
        }
        // ports
        const ports = [];
        for (const spec of o.multi.p) {
          const m = /^(?:(\d+\.\d+\.\d+\.\d+):)?(\d+)?:?(\d+)(?:\/(tcp|udp))?$/.exec(spec.replace(/^(\d+):(\d+)$/, '$1:$2'));
          const parts = spec.split(':');
          let host, cont;
          if (parts.length === 1) { cont = parseInt(parts[0], 10); host = 32768 + Math.floor(Math.random() * 20000); }
          else if (parts.length === 2) { host = parseInt(parts[0], 10); cont = parseInt(parts[1], 10); }
          else { host = parseInt(parts[1], 10); cont = parseInt(parts[2], 10); }
          void m;
          if (isNaN(host) || isNaN(cont)) { err(isDocker ? `docker: Error response from daemon: invalid containerPort: ${spec.split(':').pop()}.\n` : `Error: invalid port format ${spec}\n`); return 125; }
          ports.push({ host, cont });
        }
        if (has('P') || has('publish-all')) for (const cp of img.config.ports) ports.push({ host: 32768 + Math.floor(Math.random() * 20000), cont: cp });
        // volumes
        const mounts = [];
        for (const spec of o.multi.v) {
          const parts = spec.split(':');
          if (parts.length < 2) { mounts.push({ src: null, dst: parts[0], named: null }); continue; }
          let src = parts[0]; const dst = parts[1]; const opts = parts[2] || '';
          if (src.startsWith('~')) src = sh.env.HOME + src.slice(1);
          if (!src.startsWith('/') && !src.startsWith('.')) { mounts.push({ named: src, dst }); continue; }
          src = sh.fs.norm(src, ctx.cwd, sh.env.HOME);
          if (!sh.fs.lookup(src)) {
            if (isDocker) { sh.fs.mkdir(src, { owner: 'root', group: 'root', mode: 0o755 }); }
            else { err(`Error: statfs ${src}: no such file or directory\n`); return 126; }
          }
          mounts.push({ src, dst, ro: /\bro\b/.test(opts), opts });
        }
        const env = [...(img.config.env || []), ...o.multi.e];
        // rootless podman cannot bind privileged ports
        if (!isDocker && user !== 'root') { const priv = ports.find(p => p.host < 1024); if (priv) { err(`Error: rootlessport cannot expose privileged port ${priv.host}, you can add 'net.ipv4.ip_unprivileged_port_start=${priv.host}' to /etc/sysctl.conf (currently 1024), or choose a larger port number (>= 1024): listen tcp 0.0.0.0:${priv.host}: bind: permission denied\n`); return 126; } }
        // user command
        const cmdArgs = o.pos.slice(1);
        const entry = o.vals.entrypoint ? [o.vals.entrypoint] : (img.config.entry && !cmdArgs.length ? [] : []);
        const cmd = cmdArgs.length ? cmdArgs : (img.config.cmd || []);
        const cmdline = (o.vals.entrypoint ? o.vals.entrypoint + ' ' : '') + cmd.join(' ');
        const fs = Ctr.fsFromImage(img);
        // bind mounts share the host's nodes
        for (const m of mounts) {
          const parent = m.dst.replace(/\/[^/]*$/, '') || '/'; const leaf = m.dst.split('/').pop();
          let cur = ''; for (const part of parent.split('/').filter(Boolean)) { cur += '/' + part; if (!fs.lookup(cur)) fs.mkdir(cur, { owner: 'root', group: 'root', mode: 0o755 }); }
          const pnode = fs.lookup(parent);
          if (m.src) { const hn = sh.fs.lookup(m.src); pnode.children[leaf] = hn; }
          else if (!pnode.children[leaf]) fs.mkdir(m.dst, { owner: 'root', group: 'root', mode: 0o755 });
        }
        const c = { id: Ctr.rand(64), name, image: img, imageRef: img0, created: Clock.now(sh), started: 0, finished: 0, status: 'created', exitCode: 0, ports, mounts, env, cmd, cmdline, main: img.config.main || cmd[0], fs, owner: user, restart: o.vals.restart || 'no', rm: has('rm'), logs: '', tty: has('t', 'tty'), interactive: has('i', 'interactive'), detach: has('d', 'detach') };
        c.cs = Ctr.makeShell(c, img);
        store.containers.push(c);
        const start = async () => {
          // port conflicts
          for (const p of c.ports) {
            const used = Ctr.portUsed(sh, p.host);
            if (used) {
              store.containers.splice(store.containers.indexOf(c), 1);
              if (isDocker) err(`docker: Error response from daemon: driver failed programming external connectivity on endpoint ${name} (${Ctr.rand(64)}): Bind for 0.0.0.0:${p.host} failed: port is already allocated.\n`);
              else err(`Error: rootlessport listen tcp 0.0.0.0:${p.host}: bind: address already in use\n`);
              return 125;
            }
          }
          c.status = 'running'; c.started = Clock.now(sh);
          Ctr.attach(sh, store, c);
          return 0;
        };
        if (create) { out(c.id + (isDocker ? '\n' : '\n')); return 0; }
        const r = await start(); if (r) return r;
        const longRunning = !!img.config.main || /^(sleep\s+(infinity|\d{3,})|tail\s+-f|.*while\s+true)/.test(cmd.join(' ')) || (cmd.join(' ') === 'sleep infinity');
        const interactiveShell = (has('i') || has('t')) && /^(bash|sh|\/bin\/sh|\/bin\/bash|ash)$/.test(cmd[0] || '');
        const logHello = () => {
          if (img.config.hello) return '\nHello from Docker!\nThis message shows that your installation appears to be working correctly.\n\nTo generate this message, Docker took the following steps:\n 1. The Docker client contacted the Docker daemon.\n 2. The Docker daemon pulled the "hello-world" image from the Docker Hub.\n    (amd64)\n 3. The Docker daemon created a new container from that image which runs the\n    executable that produces the output you are currently reading.\n 4. The Docker daemon streamed that output to the Docker client, which sent it\n    to your terminal.\n\nTo try something more ambitious, you can run an Ubuntu container with:\n $ docker run -it ubuntu bash\n\nShare images, automate workflows, and more with a free Docker ID:\n https://hub.docker.com/\n\nFor more examples and ideas, visit:\n https://docs.docker.com/get-started/\n\n';
          return '';
        };
        const startupLog = () => {
          if (/^(httpd|apache2ctl|apachectl|apache2)$/.test(img.config.main || '')) return `AH00558: httpd: Could not reliably determine the server's fully qualified domain name, using 10.0.2.100. Set the 'ServerName' directive globally to suppress this message\n[${Clock.format('%a %b %d %H:%M:%S.000000 %Y', Clock.now(sh), 'UTC')}] [mpm_event:notice] [pid 1:tid 1] AH00489: Apache/2.4.58 (Unix) configured -- resuming normal operations\n[${Clock.format('%a %b %d %H:%M:%S.000000 %Y', Clock.now(sh), 'UTC')}] [core:notice] [pid 1:tid 1] AH00094: Command line: 'httpd -D FOREGROUND'\n`;
          if (img.config.main === 'nginx') return '/docker-entrypoint.sh: /docker-entrypoint.d/ is not empty, will attempt to perform configuration\n/docker-entrypoint.sh: Looking for shell scripts in /docker-entrypoint.d/\n/docker-entrypoint.sh: Launching /docker-entrypoint.d/10-listen-on-ipv6-by-default.sh\n/docker-entrypoint.sh: Configuration complete; ready for start up\n';
          if (img.config.main === 'redis-server') return '1:C 19 Nov 2026 12:00:00.000 # oO0OoO0OoO0Oo Redis is starting oO0OoO0OoO0Oo\n1:M 19 Nov 2026 12:00:00.000 * Ready to accept connections tcp\n';
          return '';
        };
        if (img.config.main) c.logs += startupLog();
        if (c.detach) { out(isDocker ? c.id + '\n' : c.id + '\n'); if (!img.config.main && !longRunning) await finishShort(); return 0; }
        if (interactiveShell) { enter(c); return 0; }
        if (img.config.main) {
          out(c.logs);
          while (!(ctx.ctrl && ctx.ctrl.killed) && c.status === 'running') { await new Promise(r => setTimeout(r, 300)); if (ctx.ctrl && ctx.ctrl.paused) await ctx.ctrl.waitResume(); }
          if (c.status === 'running') { Ctr.detach(sh, c); c.status = 'exited'; c.exitCode = 130; c.finished = Clock.now(sh); }
          return 130;
        }
        // short-lived command: run it inside the container and show what it prints
        await finishShort(true);
        return c.exitCode;
        async function finishShort(show) {
          let text = '', code = 0;
          if (img.config.hello) text = logHello();
          else if (cmd.length) { const r = await Ctr.execIn(c, cmd.map(Ctr.quote).join(' ')); text = r.out; code = r.code; }
          c.logs += text;
          if (show && text) out(text);
          Ctr.detach(sh, c);
          c.status = 'exited'; c.exitCode = code; c.finished = Clock.now(sh);
          if (c.rm) store.containers.splice(store.containers.indexOf(c), 1);
        }
      }

      function enter(c) {
        const saved = { fs: sh.fs, sys: sh.sys, user: sh.user, cwd: sh.cwd, env: { HOSTNAME: sh.env.HOSTNAME, HOME: sh.env.HOME, USER: sh.env.USER, LOGNAME: sh.env.LOGNAME, PWD: sh.env.PWD } };
        sh.containerCtx = { id: c.id, name: c.name, saved };
        sh.fs = c.fs; sh.sys = c.cs.sys; c.fs.groupLookup = () => [];
        sh.user = 'root'; sh.cwd = c.cs.cwd; sh.env.HOSTNAME = c.id.slice(0, 12); sh.env.HOME = '/root'; sh.env.USER = 'root'; sh.env.LOGNAME = 'root'; sh.env.PWD = sh.cwd;
      }

      switch (subName) {
        case 'pull': { if (!o.pos[0]) { err(isDocker ? '"docker pull" requires exactly 1 argument.\n' : 'Error: image name or ID must be specified\n'); return 1; } const r = await pull(o.pos[0], false); return r ? 0 : 1; }
        case 'images': case 'image ls': {
          const rows = [];
          for (const img of store.images) for (const r of img.refs) rows.push({ repo: Ctr.display(store, r), tag: r.tag, id: img.id.slice(0, 12), created: img.created, size: img.size, full: img });
          if (has('q', 'quiet')) { out([...new Set(rows.map(r => r.id))].join('\n') + (rows.length ? '\n' : '')); return 0; }
          if (o.vals.format) { for (const r of rows) out(fmtGo(o.vals.format, { Repository: r.repo, Tag: r.tag, ID: r.id, Size: size(r.size), CreatedSince: ago(Clock.now(sh) - r.created) }) + '\n'); return 0; }
          const filt = rows.filter(r => !o.pos[0] || r.repo.endsWith(o.pos[0]) || (r.repo + ':' + r.tag) === o.pos[0]);
          if (isDocker) out(table([['REPOSITORY', 'TAG', 'IMAGE ID', 'CREATED', 'SIZE'], ...filt.map(r => [r.repo, r.tag, r.id, ago(Clock.now(sh) - r.created).replace('Less than a second ago', 'Less than a second ago'), size(r.size)])], '   '));
          else out(table([['REPOSITORY', 'TAG', 'IMAGE ID', 'CREATED', 'SIZE'], ...filt.map(r => [r.repo, r.tag, r.id, ago(Clock.now(sh) - r.created).replace(/^Less than a second ago/, 'Less than a second ago'), sizeP(r.size)])], '  '));
          return 0;
        }
        case 'ps': case 'container ls': {
          let rows = store.containers.filter(c => has('a', 'all') || c.status === 'running');
          if (o.vals.filter) { const m = /^(\w+)=(.*)$/.exec(o.vals.filter); if (m && m[1] === 'name') rows = rows.filter(c => c.name.includes(m[2])); if (m && m[1] === 'status') rows = rows.filter(c => c.status === m[2]); }
          if (has('q', 'quiet')) { out(rows.map(c => c.id.slice(0, 12)).join('\n') + (rows.length ? '\n' : '')); return 0; }
          const view = (c) => {
            const up = c.status === 'running';
            const stat = up ? `Up ${ago(Clock.now(sh) - c.started).replace(' ago', '').replace('Less than a second', 'Less than a second')}` : (c.status === 'created' ? 'Created' : `Exited (${c.exitCode}) ${ago(Clock.now(sh) - c.finished)}`);
            const portsS = up ? c.ports.map(p => `0.0.0.0:${p.host}->${p.cont}/tcp${isDocker ? ', [::]:' + p.host + '->' + p.cont + '/tcp' : ''}`).join(', ') : '';
            const cmdS = isDocker ? '"' + (c.image.config.entry && !o.pos.length ? c.image.config.entry[0].slice(0, 19) + '…' : c.cmd.join(' ').slice(0, 20) + (c.cmd.join(' ').length > 20 ? '…' : '')) + '"' : c.cmdline.slice(0, 20);
            return { ID: c.id.slice(0, 12), Image: isDocker ? Ctr.display(store, { repo: c.image.refs[0].repo }) + (c.imageRef.includes(':') ? ':' + c.imageRef.split(':').pop() : '').replace(/^:/, '') : `${c.image.refs[0].repo}:${c.image.refs[0].tag}`, Command: cmdS, Created: ago(Clock.now(sh) - c.created), Status: stat, Ports: portsS, Names: c.name };
          };
          if (o.vals.format) { for (const c of rows) out(fmtGo(o.vals.format, view(c)) + '\n'); return 0; }
          const v = rows.map(view);
          if (isDocker) out(table([['CONTAINER ID', 'IMAGE', 'COMMAND', 'CREATED', 'STATUS', 'PORTS', 'NAMES'], ...v.map(x => [x.ID, x.Image, x.Command, x.Created, x.Status, x.Ports, x.Names])], '   '));
          else out(table([['CONTAINER ID', 'IMAGE', 'COMMAND', 'CREATED', 'STATUS', 'PORTS', 'NAMES'], ...v.map(x => [x.ID, x.Image, x.Command, x.Created, x.Status, x.Ports, x.Names])], '  '));
          return 0;
        }
        case 'run': return runLike(false);
        case 'create': return runLike(true);
        case 'start': { let code = 0; for (const n of o.pos) { const c = findC(n); if (!c) { code = noC(n); continue; } if (c.status === 'running') { out(c.name + '\n'); continue; } for (const p of c.ports) if (Ctr.portUsed(sh, p.host)) { err(isDocker ? `Error response from daemon: driver failed programming external connectivity on endpoint ${c.name}: Bind for 0.0.0.0:${p.host} failed: port is already allocated\nError: failed to start containers: ${c.name}\n` : `Error: rootlessport listen tcp 0.0.0.0:${p.host}: bind: address already in use\n`); return 1; } c.status = 'running'; c.started = Clock.now(sh); Ctr.attach(sh, store, c); if (c.image.config.main) c.logs += '[restarted]\n'; out(c.name + '\n'); } return code; }
        case 'stop': case 'kill': { let code = 0; for (const n of o.pos) { const c = findC(n); if (!c) { code = noC(n); continue; } if (c.status === 'running') { Ctr.detach(sh, c); c.status = 'exited'; c.exitCode = subName === 'kill' ? 137 : (c.image.config.main ? 0 : 137); c.finished = Clock.now(sh); if (c.rm) store.containers.splice(store.containers.indexOf(c), 1); } out((isDocker ? c.name : c.name) + '\n'); } return code; }
        case 'restart': { let code = 0; for (const n of o.pos) { const c = findC(n); if (!c) { code = noC(n); continue; } if (c.status === 'running') Ctr.detach(sh, c); c.status = 'running'; c.started = Clock.now(sh); Ctr.attach(sh, store, c); out(c.name + '\n'); } return code; }
        case 'rm': {
          let code = 0;
          for (const n of o.pos.length ? o.pos : []) {
            const c = findC(n);
            if (!c) { code = noC(n); continue; }
            if (c.status === 'running' && !has('f', 'force')) { err(isDocker ? `Error response from daemon: You cannot remove a running container ${c.id}. Stop the container before attempting removal or force remove\n` : `Error: cannot remove container ${c.id} as it is running - running or paused containers cannot be removed without force: container state improper\n`); code = 1; continue; }
            Ctr.detach(sh, c); store.containers.splice(store.containers.indexOf(c), 1); out((isDocker ? c.name : c.id) + '\n');
          }
          if (has('a') && !o.pos.length) for (const c of [...store.containers]) if (c.status !== 'running') { store.containers.splice(store.containers.indexOf(c), 1); out(c.id + '\n'); }
          return code;
        }
        case 'rmi': {
          let code = 0;
          for (const n of o.pos) {
            const img = Ctr.localMatch(store, n);
            if (!img) { err(isDocker ? `Error response from daemon: No such image: ${n}\n` : `Error: ${n}: image not known\n`); code = 1; continue; }
            const used = store.containers.find(c => c.image === img);
            const byTag = /[:/]/.test(n) || !/^[0-9a-f]{6,}$/.test(n);
            if (used && !has('f', 'force') && (!byTag || img.refs.length === 1)) { err(isDocker ? `Error response from daemon: conflict: unable to remove repository reference "${n}" (must force) - container ${used.id.slice(0, 12)} is using its referenced image ${img.id.slice(0, 12)}\n` : `Error: image used by ${used.id}: image is in use by a container: consider listing external containers and force-removing image\n`); code = 1; continue; }
            if (byTag && img.refs.length > 1) { const p = Ctr.parseRef(n); const k = img.refs.findIndex(r => r.tag === p.tag && (Ctr.display(store, r) === Ctr.display(store, { repo: (p.registry ? p.registry + '/' : '') + p.repo }) || r.repo.endsWith(p.repo))); if (k >= 0) { out(`Untagged: ${Ctr.display(store, img.refs[k])}:${img.refs[k].tag}\n`); img.refs.splice(k, 1); continue; } }
            for (const c of [...store.containers.filter(c => c.image === img)]) { Ctr.detach(sh, c); store.containers.splice(store.containers.indexOf(c), 1); }
            for (const r of img.refs) out(`Untagged: ${Ctr.display(store, r)}:${r.tag}\n`);
            out(`Deleted: sha256:${img.id}\n`);
            store.images.splice(store.images.indexOf(img), 1);
          }
          return code;
        }
        case 'tag': {
          const [src, dst] = o.pos;
          if (!src || !dst) { err(isDocker ? '"docker tag" requires exactly 2 arguments.\n' : 'Error: must provide at least two arguments\n'); return 1; }
          const img = Ctr.localMatch(store, src);
          if (!img) { err(isDocker ? `Error response from daemon: No such image: ${src}\n` : `Error: ${src}: image not known\n`); return 1; }
          const p = Ctr.parseRef(dst);
          const repo = p.registry ? p.registry + '/' + p.repo : (isDocker ? p.repo : 'localhost/' + p.repo);
          img.refs.push({ repo, tag: p.tag });
          return 0;
        }
        case 'port': {
          const c = findC(o.pos[0]); if (!c) return noC(o.pos[0] || '');
          if (c.status !== 'running') { err(isDocker ? `Error response from daemon: Container ${c.name} is not running\n` : `Error: unable to inspect "${c.name}": container is not running\n`); return 1; }
          for (const p of c.ports) { if (o.pos[1] && !o.pos[1].startsWith(String(p.cont))) continue; out(`${p.cont}/tcp -> 0.0.0.0:${p.host}\n`); if (isDocker) out(`${p.cont}/tcp -> [::]:${p.host}\n`); }
          return 0;
        }
        case 'logs': {
          const c = findC(o.pos[0]); if (!c) return noC(o.pos[0] || '');
          let text = c.logs; if (o.vals.tail) text = text.split('\n').filter((l, i, a) => i >= a.length - 1 - parseInt(o.vals.tail, 10)).join('\n');
          out(text);
          return 0;
        }
        case 'exec': {
          const c = findC(o.pos[0]); if (!c) return noC(o.pos[0] || '');
          if (c.status !== 'running') { err(isDocker ? `Error response from daemon: Container ${c.id} is not running\n` : `Error: can only create exec sessions on running containers: container state improper\n`); return 1; }
          const cmd = o.pos.slice(1);
          if (!cmd.length) { err(isDocker ? '"docker exec" requires at least 2 arguments.\n' : 'Error: must provide a container name or ID\n'); return 1; }
          if ((has('i') || has('t')) && /^(bash|sh|\/bin\/bash|\/bin\/sh)$/.test(cmd[0]) && cmd.length === 1) { enter(c); return 0; }
          const r = await Ctr.execIn(c, cmd.map(Ctr.quote).join(' '));
          out(r.out); return r.code;
        }
        case 'inspect': {
          const rows = o.pos.map(n => findC(n)).filter(Boolean);
          const imgs = o.pos.map(n => Ctr.localMatch(store, n)).filter(Boolean);
          if (!rows.length && !imgs.length) { err(isDocker ? `Error: No such object: ${o.pos[0] || ''}\n` : `Error: no such object: "${o.pos[0] || ''}"\n`); return 1; }
          if (o.vals.format) { for (const c of rows) out(o.vals.format.replace(/\{\{\s*\.State\.Status\s*\}\}/, c.status).replace(/\{\{\s*\.State\.Running\s*\}\}/, String(c.status === 'running')).replace(/\{\{\s*\.Name\s*\}\}/, '/' + c.name).replace(/\{\{\s*\.Config\.Image\s*\}\}/, c.imageRef).replace(/\{\{\s*\.NetworkSettings\.IPAddress\s*\}\}/, '172.17.0.2') + '\n'); return 0; }
          const j = rows.map(c => ({ Id: c.id, Created: new Date(c.created).toISOString(), Path: c.cmd[0], Args: c.cmd.slice(1), State: { Status: c.status, Running: c.status === 'running', ExitCode: c.exitCode, StartedAt: new Date(c.started || c.created).toISOString() }, Image: 'sha256:' + c.image.id, Name: '/' + c.name, HostConfig: { PortBindings: Object.fromEntries(c.ports.map(p => [p.cont + '/tcp', [{ HostIp: '', HostPort: String(p.host) }]])), Binds: c.mounts.filter(m => m.src).map(m => `${m.src}:${m.dst}`) }, Config: { Image: c.imageRef, Env: c.env, Cmd: c.cmd }, NetworkSettings: { IPAddress: c.status === 'running' ? '172.17.0.2' : '' } }))
            .concat(imgs.map(i => ({ Id: 'sha256:' + i.id, RepoTags: i.refs.map(r => `${Ctr.display(store, r)}:${r.tag}`), Size: Math.round(i.size * 1e6), Config: { Cmd: i.config.cmd, ExposedPorts: Object.fromEntries((i.config.ports || []).map(p => [p + '/tcp', {}])) } })));
          out(JSON.stringify(j, null, 4) + '\n'); return 0;
        }
        case 'build': {
          const ctxDir = o.pos[o.pos.length - 1] || '.';
          const dir = sh.fs.norm(ctxDir, ctx.cwd, sh.env.HOME);
          const dnode = sh.fs.lookup(dir);
          if (!dnode || dnode.type !== 'dir') { err(isDocker ? `unable to prepare context: path "${ctxDir}" not found\n` : `Error: no context directory and no Containerfile specified\n`); return 1; }
          const tags = o.multi.t.length ? o.multi.t : (o.vals.tag ? [o.vals.tag] : []);
          let fileName = o.vals.f || o.vals.file;
          let fpath = fileName ? sh.fs.norm(fileName, ctx.cwd, sh.env.HOME) : null;
          if (!fpath) { for (const n of (isDocker ? ['Dockerfile'] : ['Containerfile', 'Dockerfile'])) if (dnode.children[n]) { fpath = dir.replace(/\/$/, '') + '/' + n; break; } }
          if (!fpath || !sh.fs.lookup(fpath)) { err(isDocker ? `unable to prepare context: unable to evaluate symlinks in Dockerfile path: lstat ${dir.replace(/\/$/, '')}/Dockerfile: no such file or directory\n` : `Error: no Containerfile or Dockerfile specified or found in context directory, ${dir}: no such file or directory\n`); return 125; }
          const text = sh.fs.lookup(fpath).content;
          const steps = [];
          let cur = '';
          for (const raw of text.split('\n')) { const l = raw.replace(/\s+$/, ''); if (!l.trim() || l.trim()[0] === '#') continue; if (l.endsWith('\\')) { cur += l.slice(0, -1) + ' '; continue; } cur += l; steps.push(cur.trim()); cur = ''; }
          if (!steps.length || !/^FROM\s/i.test(steps[0])) { err(isDocker ? 'dockerfile parse error line 1: file with no instructions\n' : 'Error: no FROM instruction found in Containerfile\n'); return 125; }
          if (isDocker) out(`Sending build context to Docker daemon  ${(sh.fs.sizeOf(dnode) / 1000).toFixed(3)}kB\n`);
          let img = null, root = null, fsB = null, cs = null, cfg = null, stepNo = 0, lastId = '';
          const total = steps.length;
          const bc = { id: Ctr.rand(64), env: [], image: { config: {} } };
          for (const st of steps) {
            stepNo++;
            const m = /^(\w+)\s*(.*)$/s.exec(st); const ins = m[1].toUpperCase(), arg = m[2];
            out(isDocker ? `Step ${stepNo}/${total} : ${st}\n` : `STEP ${stepNo}/${total}: ${st}\n`);
            if (ins === 'FROM') {
              const ref = arg.split(/\s+/)[0];
              img = Ctr.localMatch(store, ref);
              if (!img) { img = await pull(ref, false); if (!img) return 1; }
              fsB = Ctr.fsFromImage(img); cfg = JSON.parse(JSON.stringify({ cmd: img.config.cmd, entry: img.config.entry, ports: img.config.ports, workdir: img.config.workdir, docroot: img.config.docroot, main: img.config.main, env: img.config.env || [], server: img.config.server }));
              cfg.page = img.config.page;
              bc.fs = fsB; bc.env = []; cs = Ctr.makeShell(bc, { config: cfg }); bc.cs = cs;
              if (isDocker) out(` ---> ${img.id.slice(0, 12)}\n`);
              lastId = img.id.slice(0, 12);
              continue;
            }
            if (ins === 'RUN') {
              if (isDocker) out(` ---> Running in ${Ctr.rand(12)}\n`);
              const line = arg.startsWith('[') ? (() => { try { return JSON.parse(arg).join(' '); } catch (e) { return arg; } })() : arg;
              const r = await Ctr.execIn(bc, line, { keepState: true });
              out(r.out);
              if (r.code !== 0) { err(isDocker ? `The command '/bin/sh -c ${arg}' returned a non-zero code: ${r.code}\n` : `Error: building at STEP "${st}": while running runtime: exit status ${r.code}\n`); return r.code || 1; }
              if (isDocker) out(`Removing intermediate container ${Ctr.rand(12)}\n`);
            } else if (ins === 'COPY' || ins === 'ADD') {
              const parts = arg.replace(/--\S+\s+/g, '').split(/\s+/); const dst = parts.pop();
              for (const srcP of parts) {
                const sp = sh.fs.norm(srcP, dir, sh.env.HOME); const sn = sh.fs.lookup(sp);
                if (!sn) { err(isDocker ? `COPY failed: file not found in build context or excluded by .dockerignore: stat ${srcP}: file does not exist\n` : `Error: building at STEP "${st}": checking on sources under "${dir}": copier: stat: "/${srcP}": no such file or directory\n`); return 1; }
                let target = dst.startsWith('/') ? dst : (cfg.workdir || '') + '/' + dst;
                if (dst.endsWith('/') || (fsB.lookup(target) && fsB.lookup(target).type === 'dir')) target = target.replace(/\/$/, '') + '/' + srcP.split('/').pop();
                let cur2 = ''; for (const part of target.split('/').slice(1, -1)) { cur2 += '/' + part; if (!fsB.lookup(cur2)) fsB.mkdir(cur2, { owner: 'root', group: 'root', mode: 0o755 }); }
                const pn = fsB.lookup(target.replace(/\/[^/]*$/, '') || '/'); const copy = fsB.copyNode(sn); copy.owner = 'root'; copy.group = 'root'; pn.children[target.split('/').pop()] = copy;
              }
              if (isDocker) out(` ---> ${Ctr.rand(12)}\n`);
            } else if (ins === 'WORKDIR') { cfg.workdir = arg.startsWith('/') ? arg : (cfg.workdir || '') + '/' + arg; if (!fsB.lookup(cfg.workdir)) { let c2 = ''; for (const part of cfg.workdir.split('/').filter(Boolean)) { c2 += '/' + part; if (!fsB.lookup(c2)) fsB.mkdir(c2, { owner: 'root', group: 'root', mode: 0o755 }); } } cs.cwd = cfg.workdir; if (isDocker) out(` ---> Running in ${Ctr.rand(12)}\nRemoving intermediate container ${Ctr.rand(12)}\n`); }
            else if (ins === 'ENV') { for (const kv of arg.split(/\s+/)) { const e = kv.includes('=') ? kv : null; if (e) { cfg.env.push(e); const k = e.indexOf('='); cs.env[e.slice(0, k)] = e.slice(k + 1); } } if (isDocker) out(` ---> Running in ${Ctr.rand(12)}\nRemoving intermediate container ${Ctr.rand(12)}\n`); }
            else if (ins === 'EXPOSE') { for (const p of arg.split(/\s+/)) cfg.ports = [...(cfg.ports || []), parseInt(p, 10)]; if (isDocker) out(` ---> Running in ${Ctr.rand(12)}\nRemoving intermediate container ${Ctr.rand(12)}\n`); }
            else if (ins === 'CMD' || ins === 'ENTRYPOINT') { let v; try { v = arg.startsWith('[') ? JSON.parse(arg) : ['/bin/sh', '-c', arg]; } catch (e) { v = ['/bin/sh', '-c', arg]; } if (ins === 'CMD') cfg.cmd = v; else cfg.entry = v; if (isDocker) out(` ---> Running in ${Ctr.rand(12)}\nRemoving intermediate container ${Ctr.rand(12)}\n`); }
            else if (['LABEL', 'USER', 'ARG', 'VOLUME', 'MAINTAINER', 'SHELL', 'HEALTHCHECK', 'STOPSIGNAL', 'ONBUILD'].includes(ins)) { if (isDocker) out(` ---> Running in ${Ctr.rand(12)}\nRemoving intermediate container ${Ctr.rand(12)}\n`); }
            else { err(isDocker ? `dockerfile parse error on line ${stepNo}: unknown instruction: ${ins}\n` : `Error: parsing Containerfile: unknown instruction ${ins}\n`); return 1; }
            lastId = Ctr.rand(12);
            if (isDocker) out(` ---> ${lastId}\n`);
          }
          {
            const daemonRe = /(apachectl|apache2ctl|apache2|httpd-foreground|httpd|nginx|redis-server|sshd|sleep\s+infinity|tail\s+-f|http\.server)/;
            const full = [...(cfg.entry || []), ...(cfg.cmd || [])].join(' ');
            const dm = daemonRe.exec(full);
            cfg.main = dm ? dm[1].split(/\s/)[0] : null;
            if (cfg.main && /apache|httpd/.test(cfg.main) && fsB.lookup('/var/www/html/index.html')) { cfg.docroot = '/var/www/html'; cfg.server = 'Apache/2.4.52 (Ubuntu)'; }
            if (cfg.main && /apache/.test(cfg.main) && !(cfg.ports || []).length) cfg.ports = [80];
          }
          const id = Ctr.rand(64);
          if (isDocker) out(`Successfully built ${id.slice(0, 12)}\n`);
          else out(`COMMIT ${tags[0] || id.slice(0, 12)}\n--> ${id.slice(0, 11)}\n`);
          const refs = tags.length ? tags.map(t => { const p = Ctr.parseRef(t); return { repo: p.registry ? p.registry + '/' + p.repo : (isDocker ? p.repo : 'localhost/' + p.repo), tag: p.tag }; }) : [{ repo: isDocker ? '<none>' : '<none>', tag: '<none>' }];
          const newImg = { id, refs, created: Clock.now(sh), size: img.size + 40, def: img.def, config: { ...cfg, hello: false }, root: fsB.root, layers: steps.length };
          for (const r of refs) { for (const old of store.images) old.refs = old.refs.filter(x => !(x.repo === r.repo && x.tag === r.tag)); }
          store.images = store.images.filter(x => x.refs.length || store.containers.some(c => c.image === x));
          store.images.push(newImg);
          for (const r of refs) out(isDocker ? `Successfully tagged ${Ctr.display(store, r)}:${r.tag}\n` : `Successfully tagged ${r.repo}:${r.tag}\n`);
          if (!isDocker) out(id + '\n');
          return 0;
        }
        case 'commit': { const c = findC(o.pos[0]); if (!c) return noC(o.pos[0] || ''); const id = Ctr.rand(64); const tag = o.pos[1]; const p = tag ? Ctr.parseRef(tag) : null; store.images.push({ id, refs: p ? [{ repo: p.registry ? p.registry + '/' + p.repo : (isDocker ? p.repo : 'localhost/' + p.repo), tag: p.tag }] : [{ repo: '<none>', tag: '<none>' }], created: Clock.now(sh), size: c.image.size + 1, def: c.image.def, config: c.image.config, root: c.fs.copyNode(c.fs.root), layers: 1 }); out((isDocker ? 'sha256:' : '') + id + '\n'); return 0; }
        case 'top': { const c = findC(o.pos[0]); if (!c) return noC(o.pos[0] || ''); out(`UID    PID    PPID   C   STIME   TTY   TIME       CMD\nroot   ${c.pid}   ${c.pid - 10}   0   12:00   ?     00:00:00   ${c.cmdline}\n`); return 0; }
        case 'cp': { const [a, b] = o.pos; const fromC = a && a.includes(':') ? a.split(':') : null; const toC = b && b.includes(':') ? b.split(':') : null; const c = findC((fromC || toC || [])[0]); if (!c) return noC(((fromC || toC) || [''])[0]); const srcFs = fromC ? c.fs : sh.fs, dstFs = toC ? c.fs : sh.fs; const sp = srcFs.norm(fromC ? fromC[1] : a, '/', sh.env.HOME), nd = srcFs.lookup(sp); if (!nd) { err(`Error: ${a}: No such file or directory\n`); return 1; } let dp = dstFs.norm(toC ? toC[1] : b, ctx.cwd, sh.env.HOME); const dn = dstFs.lookup(dp); if (dn && dn.type === 'dir') dp = dp.replace(/\/$/, '') + '/' + sp.split('/').pop(); const par = dstFs.lookup(dp.replace(/\/[^/]*$/, '') || '/'); if (!par) { err('Error: no such directory\n'); return 1; } const cp = dstFs.copyNode(nd); cp.owner = toC ? 'root' : user; cp.group = toC ? 'root' : user; par.children[dp.split('/').pop()] = cp; return 0; }
        case 'version': out(isDocker ? 'Client:\n Version:           24.0.7\n API version:       1.43\n Go version:        go1.21.1\n OS/Arch:           linux/amd64\n\nServer:\n Engine:\n  Version:          24.0.7\n  API version:      1.43 (minimum version 1.12)\n' : 'Client:       Podman Engine\nVersion:      3.4.4\nAPI Version:  3.4.4\nGo Version:   go1.18.1\nBuilt:        Thu Jan  1 00:00:00 1970\nOS/Arch:      linux/amd64\n'); return 0;
        case 'info': out(isDocker ? 'Server:\n Containers: ' + store.containers.length + '\n  Running: ' + store.containers.filter(c => c.status === 'running').length + '\n Images: ' + store.images.length + '\n Storage Driver: overlay2\n Operating System: Ubuntu 22.04.4 LTS\n' : 'host:\n  arch: amd64\n  buildahVersion: 1.23.1\n  hostname: ' + sh.env.HOSTNAME + '\n  os: linux\n  rootless: ' + (user !== 'root') + '\nstore:\n  containers: ' + store.containers.length + '\n  images: ' + store.images.length + '\n'); return 0;
        case 'search': { const q = (o.pos[0] || '').toLowerCase(); const res = Object.entries(CATALOG).filter(([n]) => n.includes(q)); out(table([['NAME', 'DESCRIPTION', 'STARS', 'OFFICIAL'], ...res.map(([n]) => [isDocker ? n : 'docker.io/library/' + n, `Official ${n} image`, '1000', '[OK]'])])); return 0; }
        case 'login': case 'logout': out(isDocker ? 'Login Succeeded\n' : 'Login Succeeded!\n'); return 0;
        case 'system': case 'prune': case 'container prune': case 'image prune': {
          if (!root_ok(user, isDocker)) return 1;
          const gone = store.containers.filter(c => c.status !== 'running'); gone.forEach(c => store.containers.splice(store.containers.indexOf(c), 1));
          if (isDocker) out(`${gone.length ? 'Deleted Containers:\n' + gone.map(c => c.id).join('\n') + '\n\n' : ''}Total reclaimed space: 0B\n`); else out(gone.map(c => c.id).join('\n') + (gone.length ? '\n' : ''));
          return 0;
        }
        case 'volume': case 'network': case 'stats': case 'events': case 'wait': case 'pause': case 'unpause': case 'rename': case 'save': case 'load': case 'push': case 'history': {
          out(''); return 0;
        }
        case undefined: case 'help': case '--help': out(isDocker ? 'Usage:  docker [OPTIONS] COMMAND\n\nA self-sufficient runtime for containers\n\nCommon Commands:\n  run         Create and run a new container from an image\n  exec        Execute a command in a running container\n  ps          List containers\n  build       Build an image from a Dockerfile\n  pull        Download an image from a registry\n  images      List images\n  logs        Fetch the logs of a container\n  stop / start / restart / rm / rmi / tag / port / inspect\n' : 'Manage pods, containers and images\n\nUsage:\n  podman [options] [command]\n\nAvailable Commands:\n  build       Build an image using instructions from Containerfiles\n  exec        Run a process in a running container\n  images      List images in local storage\n  logs        Fetch the logs of one or more containers\n  port        List port mappings or a specific mapping for the container\n  ps          List containers\n  pull        Pull an image from a registry\n  rm          Remove one or more containers\n  rmi         Remove one or more images from local storage\n  run         Run a command in a new container\n  stop        Stop one or more containers\n  tag         Add an additional name to a local image\n'); return 0;
        default: err(isDocker ? `docker: '${sub}' is not a docker command.\nSee 'docker --help'\n` : `Error: unrecognized command \`podman ${sub}\`\nTry 'podman --help' for more information.\n`); return 1;
      }
    };
  }
  const root_ok = () => true;

  const HELP = (n) => `${n} - ${n === 'docker' ? 'container engine (runs through a system daemon: use sudo, or be in the docker group)' : 'daemonless, rootless container engine (no sudo needed)'}\n\nUsage: ${n} pull IMAGE            download an image (e.g. httpd, nginx, ubuntu, alpine)\n       ${n} images                list images\n       ${n} run [-d] [--name N] [-p HOST:CONTAINER] [-v HOSTDIR:CONTAINERDIR] IMAGE [COMMAND]\n       ${n} ps [-a]               list (all) containers\n       ${n} stop|start|restart|rm NAME      ${n} logs NAME\n       ${n} exec NAME COMMAND     run a command inside a running container (-it NAME bash for a shell)\n       ${n} port NAME             show published ports\n       ${n} build -t NAME:TAG DIR build an image from DIR/${n === 'docker' ? 'Dockerfile' : 'Containerfile'}\n       ${n} tag SRC DST           give an image another name        ${n} rmi IMAGE  remove an image`;
  register('docker', engine('docker'), HELP('docker'));
  register('podman', engine('podman'), HELP('podman'));
  register('buildah', async (ctx, args) => Commands.podman.fn(ctx, args[0] === 'bud' ? ['build', ...args.slice(1)] : args), 'buildah - tool to build OCI images (here: wraps podman build)');

  /* ---- curl: reaches web servers on this machine (containers, apache2, nginx) ---- */
  register('curl', async (ctx, args) => {
    const sh = ctx.shell;
    const flags = new Set(); let url = null, outFile = null, headOnly = false;
    for (let i = 0; i < args.length; i++) { const a = args[i]; if (a === '-o') outFile = args[++i]; else if (a === '-O') { flags.add('O'); } else if (a === '-I' || a === '--head') headOnly = true; else if (a === '-H' || a === '-X' || a === '-d' || a === '-u' || a === '-A' || a === '--connect-timeout' || a === '-m' || a === '--max-time') i++; else if (a.startsWith('-')) flags.add(a.replace(/^-+/, '')); else url = a; }
    if (!url) { ctx.err("curl: try 'curl --help' or 'curl --manual' for more information\n"); return 2; }
    const m = /^(?:(https?):\/\/)?([^\/:]+)(?::(\d+))?(\/.*)?$/.exec(url);
    if (!m) { ctx.err(`curl: (3) URL using bad/illegal format or missing URL\n`); return 3; }
    const scheme = m[1] || 'http', host = m[2], port = m[3] ? parseInt(m[3], 10) : (scheme === 'https' ? 443 : 80), path = m[4] || '/';
    const localNames = ['localhost', '127.0.0.1', '::1', sh.env.HOSTNAME, '10.0.2.100', '0.0.0.0'];
    if (window.Net && Net.resolve && !localNames.includes(host)) { const r = Net.resolve(sh, host); if (r && r.ip && r.remote) return Net.remoteHttp ? Net.remoteHttp(ctx, scheme, host, r, port, path, { headOnly, outFile, flags }) : 0; }
    if (!localNames.includes(host)) { ctx.err(`curl: (6) Could not resolve host: ${host}\n`); return 6; }
    let resp = null;
    for (const h of window.HTTP_SERVERS) { resp = h(sh, port, path); if (resp) break; }
    if (!resp) { ctx.err(`curl: (7) Failed to connect to ${host} port ${port} after 0 ms: Connection refused\n`); return 7; }
    const head = `HTTP/1.1 ${resp.status} ${resp.status === 200 ? 'OK' : 'Not Found'}\r\nServer: ${resp.server || 'Apache'}\r\nContent-Length: ${resp.body.length}\r\nContent-Type: text/html\r\n\r\n`;
    if (headOnly) { ctx.out(head.replace(/\r/g, '')); return 0; }
    if (outFile) { sh.fs.writeFile(sh.fs.norm(outFile, ctx.cwd, sh.env.HOME), resp.body, { owner: ctx.user, group: ctx.user, mode: 0o644 }); return 0; }
    ctx.out(resp.body);
    return 0;
  }, 'curl - transfer a URL\n\nUsage: curl [-I] [-s] [-o FILE] URL\n\nIn this lab curl reaches web servers on this machine, for example:  curl http://localhost:8080');
})();
