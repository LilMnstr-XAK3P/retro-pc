/* systemctl, service, systemd-analyze — the front end of the systemd model in cmd-systemd.js. */
'use strict';

(function () {
  const Sd = Systemd;
  const dot = { active: '\x01ok\x02●\x03', failed: '\x01bad\x02×\x03', inactive: '○' };
  const bullet = (rt) => rt.active === 'active' ? dot.active : rt.active === 'failed' ? dot.failed : dot.inactive;
  const AUTH = (verb, unit) => `Failed to ${verb}${unit ? ' ' + unit : ''}: Interactive authentication required.\n` + (unit ? `See system logs and 'systemctl status ${unit}' for details.\n` : '');
  const col = (rows, widths) => rows.map(r => r.map((c, i) => (i === r.length - 1 ? String(c) : String(c).padEnd(widths[i]))).join(' ')).join('\n');

  function parseArgs(argv) {
    const o = { flags: new Set(), type: null, state: null, props: null, n: null, sig: null, pos: [] };
    for (let i = 0; i < argv.length; i++) {
      const a = argv[i];
      if (a === '--') { o.pos.push(...argv.slice(i + 1)); break; }
      if (a.startsWith('--')) {
        const eq = a.indexOf('='); const name = eq === -1 ? a.slice(2) : a.slice(2, eq);
        const val = () => (eq === -1 ? argv[++i] : a.slice(eq + 1));
        if (name === 'type') o.type = val(); else if (name === 'state') o.state = val(); else if (name === 'property') o.props = val(); else if (name === 'lines') o.n = parseInt(val(), 10);
        else if (name === 'signal') o.sig = val(); else if (name === 'kill-whom' || name === 'output' || name === 'root') val();
        else o.flags.add(name);
      } else if (a.startsWith('-') && a.length > 1) {
        for (let k = 1; k < a.length; k++) {
          const c = a[k];
          if (c === 't') { o.type = a.length > k + 1 ? a.slice(k + 1) : argv[++i]; break; }
          if (c === 'p') { o.props = a.length > k + 1 ? a.slice(k + 1) : argv[++i]; break; }
          if (c === 'n') { o.n = parseInt(a.length > k + 1 ? a.slice(k + 1) : argv[++i], 10); break; }
          if (c === 's') { o.sig = a.length > k + 1 ? a.slice(k + 1) : argv[++i]; break; }
          if (c === 'a') o.flags.add('all'); else if (c === 'l') o.flags.add('full'); else if (c === 'q') o.flags.add('quiet'); else if (c === 'f') o.flags.add('force'); else if (c === 'H' || c === 'M') { i++; }
          else o.flags.add(c);
        }
      } else o.pos.push(a);
    }
    return o;
  }

  const stateText = (rt) => rt.active === 'failed' ? 'failed' : rt.active === 'active' ? 'active' : 'inactive';
  const preset = (inf) => (inf.def && inf.def.preset) || 'enabled';

  function journalLines(shell, name, n) {
    const lines = Journal.entries(shell).filter(e => e.boot === 0 && e.unit === name).slice(-n);
    return lines.map(e => Journal.syslogLine(shell, e).replace(/\n$/, ''));
  }

  function renderStatus(ctx, nameIn, o) {
    const sh = ctx.shell;
    const inf = Sd.info(sh, nameIn);
    const name = inf.name;
    if (!inf.exists) { ctx.err(`Unit ${name} could not be found.\n`); return 4; }
    const rt = Sd.rt(sh, name);
    const sd = Sd.sd(sh);
    if (!sd.loaded[name]) sd.loaded[name] = inf.sig;
    const lines = [];
    if (inf.masked) {
      lines.push(`${dot.inactive} ${name}`, `     Loaded: masked (Reason: Unit ${name} is masked.)`, '     Active: inactive (dead)');
      ctx.out(lines.join('\n') + '\n');
      return 3;
    }
    const fstate = Sd.fileState(sh, name);
    const where = inf.path;
    lines.push(`${bullet(rt)} ${name} - ${inf.desc}`);
    lines.push(`     Loaded: loaded (${where}; ${fstate}; vendor preset: ${preset(inf)})`);
    if (inf.dropins.length) { lines.push(`    Drop-In: ${inf.dropins[0].replace(/\/[^/]*$/, '')}`, `             └─${inf.dropins.map(d => d.split('/').pop()).join(', ')}`); }
    const since = rt.since ? `; ${Sd.ago(Clock.now(sh) - rt.since)} ago` : '';
    const when = rt.since ? ` since ${Sd.stamp(sh, rt.since)}` : '';
    if (rt.active === 'active') lines.push(`     Active: active (${rt.sub})${when}${since}`);
    else if (rt.active === 'failed') lines.push(`     Active: ${'\x01bad\x02failed\x03'} (Result: ${rt.result})${when}${since}`);
    else lines.push(`     Active: inactive (dead)${rt.since && rt.lastRun ? when + since : ''}`);
    if (rt.condFail && rt.active === 'inactive') lines.push(`  Condition: start condition failed at ${Sd.stamp(sh, rt.condFail.at)}; ${Sd.ago(Clock.now(sh) - rt.condFail.at)} ago`, `             └─ ${rt.condFail.text}`);
    const docs = (inf.parsed.Unit.Documentation || []).join(' ').split(/\s+/).filter(Boolean);
    docs.forEach((d, i) => lines.push((i === 0 ? '       Docs: ' : '             ') + d));
    if (inf.kind === 'timer') {
      const nx = Sd.timerNext(sh, name);
      if (rt.active === 'active' && nx) lines.push(`    Trigger: ${Sd.stamp(sh, nx)}; ${Sd.left(nx - Clock.now(sh))} left`);
      lines.push(`   Triggers: ${bullet(Sd.rt(sh, Sd.timerTarget(sh, name)))} ${Sd.timerTarget(sh, name)}`);
    } else if (inf.kind === 'service') {
      const S = inf.parsed.Service || {};
      const pre = (S.ExecStartPre || []);
      const basePid = (rt.mainPid || rt.startedPid || 700) - 6;
      if (rt.exec && rt.exec.length) rt.exec.forEach((e, i) => lines.push(`${i === 0 ? '    Process: ' : '             '}${e.pid} ${e.kind}=${e.cmd} (code=exited, status=${e.code}${e.code === 0 ? '/SUCCESS' : '/FAILURE'})`));
      else if (rt.active !== 'inactive' || rt.result === 'exit-code') {
        pre.forEach((p, i) => lines.push(`${i === 0 ? '    Process: ' : '             '}${basePid + i} ExecStartPre=${p.replace(/^[-@+!:]+/, '')} (code=exited, status=${rt.active === 'failed' && inf.def && inf.def.daemon && inf.def.daemon.check ? '1/FAILURE' : '0/SUCCESS'})`));
      }
      if (rt.mainPid && Procs.get(sh, rt.mainPid)) {
        const mp = Procs.get(sh, rt.mainPid);
        lines.push(`   Main PID: ${rt.mainPid} (${mp.comm})`);
        const pids = rt.pids.map(p => Procs.get(sh, p)).filter(Boolean);
        lines.push(`      Tasks: ${pids.length} (limit: 4545)`);
        lines.push(`     Memory: ${(pids.reduce((a, p) => a + p.rss, 0) / 1024).toFixed(1)}M`);
        lines.push(`        CPU: ${Math.max(12, Math.round((Clock.now(sh) - rt.since) / 4000))}ms`);
        lines.push(`     CGroup: /system.slice/${name}`);
        pids.forEach((p, i) => lines.push(`             ${i === pids.length - 1 ? '└─' : '├─'}${p.pid} ${p.args.includes(' ') && !p.args.startsWith('sshd:') ? p.args : (p.args.startsWith('sshd:') ? `"${p.args}"` : p.args)}`));
      } else if (rt.active === 'failed' && rt.exitStatus) {
        lines.push(`   Main PID: ${basePid + 5} (code=${/^\d/.test(rt.exitStatus) ? 'exited' : 'killed'}, status=${rt.exitStatus})`);
        lines.push(`        CPU: 12ms`);
      } else if (rt.active === 'active' && rt.sub === 'exited') {
        lines.push(`   Main PID: ${basePid + 1} (code=exited, status=0/SUCCESS)`, `        CPU: 6ms`);
      }
    }
    const j = journalLines(sh, name, o.n || 10);
    lines.push('');
    for (const l of j) lines.push(l);
    if (Sd.changedOnDisk(sh, name)) lines.push('', `Warning: The unit file, source configuration file or drop-ins of ${name} changed on disk. Run 'systemctl daemon-reload' to reload units.`);
    ctx.out(lines.join('\n') + '\n');
    return rt.active === 'active' ? 0 : rt.active === 'failed' ? 3 : 3;
  }

  function listUnits(ctx, o) {
    const sh = ctx.shell;
    let names = Sd.allUnitNames(sh).filter(n => { const f = Sd.fileFor(sh, n); return f && !(f.node.type === 'link' && f.node.target === '/dev/null'); });
    const type = o.type || null;
    if (type) names = names.filter(n => type.split(',').includes(Sd.kindOf(n)));
    else names = names.filter(n => /\.(service|timer|target|socket)$/.test(n));
    const showAll = o.flags.has('all') || o.flags.has('failed') && false;
    const rows = [];
    for (const n of names) {
      const rt = Sd.rt(sh, n);
      if (o.flags.has('failed') && rt.active !== 'failed') continue;
      if (o.state) { const st = o.state.split(','); if (!st.includes(rt.active) && !st.includes(rt.sub)) continue; }
      else if (!showAll && rt.active === 'inactive') continue;
      const inf = Sd.info(sh, n);
      rows.push({ n, rt, desc: inf.desc });
    }
    if (o.flags.has('no-legend')) { ctx.out(rows.map(r => `${r.n} loaded ${r.rt.active} ${r.rt.sub} ${r.desc}`).join('\n') + (rows.length ? '\n' : '')); return 0; }
    const w = [Math.max(4, ...rows.map(r => r.n.length)), 6, 6, 9];
    const mark = (r) => r.rt.active === 'failed' ? '\x01bad\x02●\x03' : ' ';
    const head = `  ${'UNIT'.padEnd(w[0])} ${'LOAD'.padEnd(w[1] - 1)} ${'ACTIVE'.padEnd(w[2])} ${'SUB'.padEnd(w[3])} DESCRIPTION`;
    const body = rows.map(r => `${mark(r)} ${r.n.padEnd(w[0])} ${'loaded'.padEnd(w[1] - 1)} ${r.rt.active.padEnd(w[2])} ${r.rt.sub.padEnd(w[3])} ${r.desc}`);
    ctx.out([head, ...body, '', 'LOAD   = Reflects whether the unit definition was properly loaded.', 'ACTIVE = The high-level unit activation state, i.e. generalization of SUB.', 'SUB    = The low-level unit activation state, values depend on unit type.', `${rows.length} loaded units listed.${o.flags.has('all') ? '' : ' Pass --all to see loaded but inactive units, too.'}`, "To show all installed unit files use 'systemctl list-unit-files'."].join('\n') + '\n');
    return 0;
  }

  function listUnitFiles(ctx, o) {
    const sh = ctx.shell;
    let names = Sd.allUnitNames(sh);
    if (o.type) names = names.filter(n => o.type.split(',').includes(Sd.kindOf(n)));
    const pats = o.pos.slice(1);
    if (pats.length) names = names.filter(n => pats.some(p => new RegExp('^' + p.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$').test(n)));
    const rows = [];
    for (const n of names) {
      const st = Sd.fileState(sh, n);
      if (o.state && !o.state.split(',').includes(st)) continue;
      const inf = Sd.info(sh, n);
      rows.push([n, st, inf.masked ? 'enabled' : preset(inf)]);
    }
    const w0 = Math.max(9, ...rows.map(r => r[0].length)), w1 = Math.max(5, ...rows.map(r => r[1].length));
    const out = [`${'UNIT FILE'.padEnd(w0)} ${'STATE'.padEnd(w1)} VENDOR PRESET`, ...rows.map(r => `${r[0].padEnd(w0)} ${r[1].padEnd(w1)} ${r[2]}`), '', `${rows.length} unit files listed.`];
    if (o.flags.has('no-legend')) out.splice(0, 1), out.splice(-2);
    ctx.out(out.join('\n') + '\n');
    return 0;
  }

  function listTimers(ctx, o) {
    const sh = ctx.shell;
    const rows = [];
    for (const n of Sd.allUnitNames(sh).filter(x => x.endsWith('.timer'))) {
      const rt = Sd.rt(sh, n);
      if (rt.active !== 'active' && !o.flags.has('all')) continue;
      const nx = rt.active === 'active' ? Sd.timerNext(sh, n) : null;
      const now = Clock.now(sh);
      rows.push({ n, next: nx, last: rt.lastTrigger || null, target: Sd.timerTarget(sh, n) });
    }
    rows.sort((a, b) => (a.next === null) - (b.next === null) || a.next - b.next);
    const cells = rows.map(r => [r.next ? Sd.stamp(sh, r.next) : 'n/a', r.next ? Sd.left(r.next - Clock.now(sh)) + ' left' : 'n/a', r.last ? Sd.stamp(sh, r.last) : 'n/a', r.last ? Sd.ago(Clock.now(sh) - r.last) + ' ago' : 'n/a', r.n, r.target]);
    const head = ['NEXT', 'LEFT', 'LAST', 'PASSED', 'UNIT', 'ACTIVATES'];
    const w = head.map((h, i) => Math.max(h.length, ...cells.map(c => c[i].length)));
    ctx.out([col([head, ...cells], w), '', `${rows.length} timers listed.`, ...(o.flags.has('all') ? [] : ['Pass --all to see loaded but inactive timers, too.'])].join('\n') + '\n');
    return 0;
  }

  function showUnit(ctx, nameIn, o) {
    const sh = ctx.shell;
    const inf = Sd.info(sh, nameIn);
    const rt = Sd.rt(sh, inf.name);
    const S = inf.parsed.Service || {};
    const p = { Id: inf.name, Names: inf.name, Description: inf.desc, LoadState: inf.exists ? (inf.masked ? 'masked' : 'loaded') : 'not-found', ActiveState: stateText(rt), SubState: rt.sub, UnitFileState: Sd.fileState(sh, inf.name) || '', FragmentPath: inf.path || '', MainPID: rt.mainPid || 0, ExecMainPID: rt.mainPid || 0, Type: (S.Type || ['simple'])[0], Restart: (S.Restart || ['no'])[0], User: (S.User || [''])[0], Result: rt.result, NRestarts: rt.restarts || 0, ActiveEnterTimestamp: rt.since ? Sd.stamp(sh, rt.since) : '', ExecStart: (S.ExecStart || []).join(' ; '), WantedBy: ((inf.parsed.Install || {}).WantedBy || []).join(' '), ConditionResult: rt.condFail ? 'no' : 'yes' };
    const want = o.props ? o.props.split(',') : Object.keys(p);
    for (const k of want) if (k in p) ctx.out(o.flags.has('value') ? `${p[k]}\n` : `${k}=${p[k]}\n`);
    return 0;
  }

  function dependencies(ctx, nameIn) {
    const sh = ctx.shell;
    const inf = Sd.info(sh, nameIn);
    if (!inf.exists) { ctx.err(`Failed to get properties: Unit ${inf.name} not found.\n`); return 1; }
    const seen = new Set();
    const kids = (name) => {
      const i = Sd.info(sh, name);
      const deps = [...(i.parsed.Unit.Requires || []), ...(i.parsed.Unit.Wants || [])].join(' ').split(/\s+/).filter(Boolean);
      for (const d of [`/etc/systemd/system/${name}.wants`, `/lib/systemd/system/${name}.wants`]) { const dir = sh.fs.lookup(d); if (dir) deps.push(...Object.keys(dir.children)); }
      return [...new Set(deps)].filter(d => Sd.fileFor(sh, d));
    };
    const lines = [`${bullet(Sd.rt(sh, inf.name))} ${inf.name}`.replace(/^● /, '● ')];
    const walk = (name, prefix, depth) => {
      const ks = kids(name);
      ks.forEach((k, i) => {
        const last = i === ks.length - 1;
        lines.push(`${bullet(Sd.rt(sh, k))} ${prefix}${last ? '└─' : '├─'}${k}`);
        if (!seen.has(k) && depth < 2) { seen.add(k); walk(k, prefix + (last ? '  ' : '│ '), depth + 1); }
      });
    };
    seen.add(inf.name); walk(inf.name, '', 0);
    ctx.out(lines.join('\n') + '\n');
    return 0;
  }

  register('systemctl', async (ctx, argv) => {
    const sh = ctx.shell;
    const o = parseArgs(argv);
    let cmd = o.pos[0];
    if (o.flags.has('failed') && !cmd) cmd = 'list-units';
    if (!cmd) cmd = 'list-units';
    if (o.flags.has('user')) {
      if (['list-units', 'list-unit-files', 'list-timers'].includes(cmd)) { ctx.out('0 loaded units listed.\n'); return 0; }
      ctx.err('Failed to connect to bus: No medium found\n'); return 1;
    }
    const units = o.pos.slice(1);
    const root = ctx.user === 'root';
    const needUnit = () => { if (!units.length) { ctx.err('Too few arguments.\n'); return false; } return true; };
    const warnChanged = (inf) => { if (Sd.changedOnDisk(sh, inf.name)) ctx.err(`Warning: The unit file, source configuration file or drop-ins of ${inf.name} changed on disk. Run 'systemctl daemon-reload' to reload units.\n`); };
    const act = async (verb, past, fn) => {
      if (!needUnit()) return 1;
      let code = 0;
      for (const u of units) {
        const inf = Sd.info(sh, u);
        if (!root) { ctx.err(AUTH(verb, inf.name)); return 1; }
        warnChanged(inf);
        const r = await fn(inf.name, inf);
        if (r && r.err) { ctx.err((/^Job for|^The unit files/.test(r.err) ? '' : `Failed to ${verb} ${inf.name}: `) + r.err + '\n'); code = r.code || 1; }
      }
      return code;
    };

    switch (cmd) {
      case 'list-units': return listUnits(ctx, o);
      case 'list-unit-files': return listUnitFiles(ctx, o);
      case 'list-timers': return listTimers(ctx, o);
      case 'list-sockets': ctx.out('LISTEN                       UNIT                         ACTIVATES\n/run/dbus/system_bus_socket  dbus.socket                  dbus.service\n/run/systemd/journal/socket  systemd-journald.socket      systemd-journald.service\n\n2 sockets listed.\n'); return 0;
      case 'status': {
        if (!units.length) { ctx.out(`● ${sh.env.HOSTNAME}\n    State: running\n     Jobs: 0 queued\n   Failed: ${Object.values(Sd.sd(sh).units).filter(r => r.active === 'failed').length} units\n    Since: ${Sd.stamp(sh, sh.sys.bootTime)}; ${Sd.ago(Clock.now(sh) - sh.sys.bootTime)} ago\n`); return 0; }
        let worst = 0;
        for (let i = 0; i < units.length; i++) { if (i) ctx.out('\n'); worst = Math.max(worst, renderStatus(ctx, units[i], o)); }
        return worst;
      }
      case 'start': return act('start', 'started', (n) => Sd.startUnit(sh, n));
      case 'stop': return act('stop', 'stopped', async (n) => Sd.stopUnit(sh, n));
      case 'restart': return act('restart', 'restarted', async (n) => { const inf = Sd.info(sh, n); if (!inf.exists) return { err: `Unit ${n} not found.`, code: 5 }; Sd.stopUnit(sh, n); const rt = Sd.rt(sh, n); if (rt.active === 'failed') { rt.active = 'inactive'; rt.sub = 'dead'; } return Sd.startUnit(sh, n); });
      case 'try-restart': case 'condrestart': return act('restart', 'restarted', async (n) => { if (Sd.rt(sh, n).active !== 'active') return null; Sd.stopUnit(sh, n); return Sd.startUnit(sh, n); });
      case 'reload': return act('reload', 'reloaded', async (n, inf) => {
        if (!inf.exists) return { err: `Unit ${n} not found.`, code: 5 };
        if (!(inf.parsed.Service || {}).ExecReload) return { err: `Job type reload is not applicable for unit ${n}.`, code: 1 };
        const rt = Sd.rt(sh, n);
        if (rt.active !== 'active') return { err: `Job type reload is not applicable for unit ${n}.`, code: 1 };
        Sd.log(sh, n, `Reloading ${inf.desc}...`);
        const p = Procs.get(sh, rt.mainPid); if (p) Procs.signal(sh, p, 1, 'root');
        Sd.log(sh, n, `Reloaded ${inf.desc}.`);
        return null;
      });
      case 'reload-or-restart': return act('reload-or-restart', 'reloaded', async (n, inf) => { const rt = Sd.rt(sh, n); if (rt.active === 'active' && (inf.parsed.Service || {}).ExecReload) { const p = Procs.get(sh, rt.mainPid); if (p) Procs.signal(sh, p, 1, 'root'); return null; } Sd.stopUnit(sh, n); return Sd.startUnit(sh, n); });
      case 'enable': case 'disable': case 'mask': case 'unmask': case 'reenable': {
        if (!needUnit()) return 1;
        if (!root) { ctx.err(`Failed to ${cmd} unit: Interactive authentication required.\n`); return 1; }
        let code = 0;
        for (const u of units) {
          if (cmd === 'reenable') { Sd.disable(sh, u); }
          const r = cmd === 'disable' ? Sd.disable(sh, u) : cmd === 'mask' ? Sd.mask(sh, u) : cmd === 'unmask' ? Sd.unmask(sh, u) : Sd.enable(sh, u);
          if (r.err) { ctx.err(r.err + '\n'); if (!r.warn) code = r.code || 1; continue; }
          if (!o.flags.has('quiet')) ctx.out(r.out || '');
          if (o.flags.has('now')) {
            const inf = Sd.info(sh, u);
            if (cmd === 'enable' || cmd === 'reenable') { const s = await Sd.startUnit(sh, inf.name); if (s.err) { ctx.err(s.err + '\n'); code = s.code || 1; } }
            if (cmd === 'disable' || cmd === 'mask') Sd.stopUnit(sh, inf.name);
          }
        }
        return code;
      }
      case 'is-active': case 'is-failed': case 'is-enabled': {
        if (!needUnit()) return 1;
        let code = 0;
        for (const u of units) {
          const inf = Sd.info(sh, u);
          let res;
          if (cmd === 'is-enabled') {
            const st = Sd.fileState(sh, u);
            if (st === null) { ctx.err(`Failed to get unit file state for ${inf.name}: No such file or directory\n`); code = 1; continue; }
            res = st; if (!o.flags.has('quiet')) ctx.out(res + '\n');
            if (['disabled', 'masked'].includes(st)) code = 1;
          } else {
            const rt = Sd.rt(sh, inf.name);
            res = inf.exists ? stateText(rt) : 'inactive';
            if (!inf.exists) res = 'inactive';
            if (cmd === 'is-active') { if (!o.flags.has('quiet')) ctx.out(res + '\n'); if (res !== 'active') code = 3; }
            else { if (!o.flags.has('quiet')) ctx.out(res + '\n'); if (res !== 'failed') code = 1; }
          }
        }
        return code;
      }
      case 'daemon-reload': case 'daemon-reexec': if (!root) { ctx.err(AUTH('reload daemon', '').replace(/\n$/, '') + '\n'); return 1; } await Sd.daemonReload(sh); return 0;
      case 'reset-failed': {
        if (!root) { ctx.err('Failed to reset failed state of all units: Interactive authentication required.\n'); return 1; }
        for (const n of units.length ? units.map(u => Sd.resolve(sh, u)) : Object.keys(Sd.sd(sh).units)) { const rt = Sd.rt(sh, n); if (rt.active === 'failed') { rt.active = 'inactive'; rt.sub = 'dead'; rt.result = 'success'; } }
        return 0;
      }
      case 'cat': {
        if (!needUnit()) return 1;
        let code = 0, first = true;
        for (const u of units) {
          const inf = Sd.info(sh, u);
          if (!inf.exists) { ctx.err(`No files found for ${inf.name}.\n`); code = 1; continue; }
          if (!first) ctx.out('\n'); first = false;
          ctx.out(`# ${inf.path}\n${inf.text}`);
          for (const d of inf.dropins) ctx.out(`\n# ${d}\n${sh.fs.lookup(d).content}`);
        }
        return code;
      }
      case 'show': { if (!units.length) return 0; for (const u of units) showUnit(ctx, u, o); return 0; }
      case 'get-default': { const l = sh.fs.lookup('/etc/systemd/system/default.target', false); ctx.out(((l && l.target) || '/lib/systemd/system/multi-user.target').split('/').pop() + '\n'); return 0; }
      case 'set-default': {
        if (!units.length) { ctx.err('Too few arguments.\n'); return 1; }
        if (!root) { ctx.err('Failed to set default target: Interactive authentication required.\n'); return 1; }
        const tname = /\.\w+$/.test(units[0]) ? units[0] : units[0] + '.target';
        const inf = Sd.info(sh, tname);
        if (!inf.exists || inf.kind !== 'target') { ctx.err(`Failed to set default target: Unit file ${tname} does not exist.\n`); return 1; }
        if (sh.fs.lookup('/etc/systemd/system/default.target', false)) { sh.fs.remove('/etc/systemd/system/default.target'); ctx.out('Removed /etc/systemd/system/default.target.\n'); }
        sh.fs.symlink('/etc/systemd/system/default.target', inf.path, { owner: 'root', group: 'root', mode: 0o777 });
        ctx.out(`Created symlink /etc/systemd/system/default.target → ${inf.path}.\n`);
        return 0;
      }
      case 'isolate': {
        if (!units.length) { ctx.err('Too few arguments.\n'); return 1; }
        if (!root) { ctx.err('Failed to start ' + units[0] + ': Interactive authentication required.\nSee system logs and \'systemctl status ' + units[0] + '\' for details.\n'); return 1; }
        const t = units[0].endsWith('.target') ? units[0] : units[0] + '.target';
        const inf = Sd.info(sh, t);
        if (!inf.exists) { ctx.err(`Failed to start ${t}: Unit ${t} not found.\n`); return 5; }
        if (!/AllowIsolate=yes/.test(inf.text)) { ctx.err(`Failed to start ${t}: Operation refused, unit may not be isolated.\n`); return 1; }
        if (t === 'reboot.target' && Commands.reboot) return Commands.reboot.fn(ctx, []);
        if (t === 'poweroff.target' && Commands.poweroff) return Commands.poweroff.fn(ctx, []);
        Sd.sd(sh).target = t;
        Sd.log(sh, t, `Reached target ${inf.desc}.`);
        return 0;
      }
      case 'rescue': case 'emergency': Sd.sd(sh).target = cmd + '.target'; return 0;
      case 'reboot': case 'poweroff': case 'halt': { const f = Commands[cmd === 'halt' ? 'poweroff' : cmd]; return f ? f.fn(ctx, []) : 0; }
      case 'kill': {
        if (!needUnit()) return 1;
        if (!root) { ctx.err('Failed to kill unit ' + units[0] + ': Interactive authentication required.\n'); return 1; }
        const SIG = { HUP: 1, INT: 2, TERM: 15, KILL: 9, USR1: 10, USR2: 12, STOP: 19, CONT: 18 };
        const sig = o.sig ? (/^\d+$/.test(o.sig) ? parseInt(o.sig, 10) : SIG[o.sig.replace(/^SIG/, '')]) : 15;
        for (const u of units) { const rt = Sd.rt(sh, Sd.resolve(sh, u)); for (const pid of [...rt.pids]) { const p = Procs.get(sh, pid); if (p) Procs.signal(sh, p, sig, 'root'); } }
        return 0;
      }
      case 'edit': {
        if (!units.length) { ctx.err('Too few arguments.\n'); return 1; }
        if (!root) { ctx.err('Failed to edit ' + units[0] + ': Interactive authentication required.\n'); return 1; }
        const inf = Sd.info(sh, units[0]);
        if (!inf.exists) { ctx.err(`Failed to edit ${Sd.normName(units[0])}: Unit ${Sd.normName(units[0])} not found.\n`); return 1; }
        const full = o.flags.has('full');
        const path = full ? `/etc/systemd/system/${inf.name}` : `/etc/systemd/system/${inf.name}.d/override.conf`;
        const cur = sh.fs.lookup(path);
        const seed = cur ? cur.content : (full ? inf.text : '### Editing ' + path + '\n### Anything between here and the comment below will become the new contents of the file\n\n\n### Lines below this comment will be discarded\n\n### ' + inf.path + '\n' + inf.text.split('\n').map(l => '# ' + l).join('\n'));
        const r = await ctx.term.openEditor('nano', path, seed, true);
        if (!r || !r.saved) { ctx.out('Editing cancelled; no changes made.\n'); return 0; }
        const text = full ? r.content : r.content.split('### Lines below this comment will be discarded')[0].split('\n').filter(l => !l.startsWith('### ')).join('\n').trim() + '\n';
        if (!text.trim()) { ctx.out('Editing cancelled; no changes made.\n'); return 0; }
        if (!full && !sh.fs.lookup(path.replace(/\/[^/]*$/, ''))) sh.fs.mkdir(path.replace(/\/[^/]*$/, ''), { owner: 'root', group: 'root', mode: 0o755 });
        sh.fs.writeFile(path, text, { owner: 'root', group: 'root', mode: 0o644 });
        await Sd.daemonReload(sh);
        return 0;
      }
      case 'list-dependencies': return dependencies(ctx, units[0] || 'default.target');
      case 'is-system-running': ctx.out('running\n'); return 0;
      case 'show-environment': ctx.out('LANG=en_US.UTF-8\nPATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin:/snap/bin\n'); return 0;
      case 'help': ctx.out('systemctl [OPTIONS...] COMMAND ...\n\nQuery or send control commands to the system manager.\n'); return 0;
      default:
        ctx.err(`Unknown command verb ${cmd}.\n`);
        return 1;
    }
  }, 'systemctl - control the systemd system and service manager\n\nUsage: systemctl [COMMAND] [UNIT...]\n\nUnits:\n  status UNIT           show state, PID and the latest log lines\n  start|stop|restart|reload UNIT   (needs sudo)\n  enable|disable UNIT   start (or not) at boot — creates/removes a symlink   (add --now to also start/stop now)\n  mask|unmask UNIT      block a unit from being started at all\n  is-active|is-enabled|is-failed UNIT\n  cat UNIT              show the unit file\n\nOverview:\n  list-units [--failed] [--type=service]     list-unit-files     list-timers\n  daemon-reload         re-read unit files after you edit them (needs sudo)\n  get-default | set-default TARGET | isolate TARGET\n\nService names have the .service suffix by default, so  systemctl status ssh  works.');

  /* ================= service ================= */
  register('service', async (ctx, args) => {
    const sh = ctx.shell;
    if (args[0] === '--status-all') {
      const rows = Sd.allUnitNames(sh).filter(n => n.endsWith('.service') && Sd.info(sh, n).def);
      ctx.out(rows.map(n => ` [ ${Sd.rt(sh, n).active === 'active' ? '+' : '-'} ]  ${n.replace(/\.service$/, '')}`).sort((a, b) => a.slice(7).localeCompare(b.slice(7))).join('\n') + '\n');
      return 0;
    }
    if (args.length < 2) { ctx.err('Usage: service < option > | --status-all | [ service_name [ command | --full-restart ] ]\n'); return 1; }
    const [name, verb] = args;
    const inf = Sd.info(sh, name);
    if (!inf.exists) { ctx.err(`${name}: unrecognized service\n`); return 4; }
    const map = { start: 'start', stop: 'stop', restart: 'restart', reload: 'reload', status: 'status', 'force-reload': 'reload-or-restart' };
    if (!map[verb]) { ctx.err(`Usage: ${name} {start|stop|restart|status|reload}\n`); return 1; }
    return Commands.systemctl.fn(ctx, [map[verb], inf.name]);
  }, 'service - run a System V init script (here: a wrapper around systemctl)\n\nUsage: service NAME start|stop|restart|status|reload\n       service --status-all');

  /* ================= systemd-analyze ================= */
  register('systemd-analyze', async (ctx, args) => {
    const sh = ctx.shell;
    const sub = args[0] || 'time';
    if (sub === 'time') {
      ctx.out('Startup finished in 3.482s (kernel) + 12.917s (userspace) = 16.399s \nmulti-user.target reached after 12.801s in userspace\n');
      return 0;
    }
    if (sub === 'blame') {
      const names = Sd.allUnitNames(sh).filter(n => n.endsWith('.service') && Sd.rt(sh, n).active === 'active');
      const t = (n, i) => (6000 - i * 310 + (n.length * 7)) % 6000 + 40;
      const rows = names.map((n, i) => [t(n, i), n]).sort((a, b) => b[0] - a[0]);
      ctx.out(rows.map(([ms, n]) => `${ms >= 1000 ? (ms / 1000).toFixed(3) + 's' : ms + 'ms'}`.padStart(8) + ' ' + n).join('\n') + '\n');
      return 0;
    }
    if (sub === 'calendar') {
      const specs = args.slice(1).filter(a => !a.startsWith('--'));
      if (!specs.length) { ctx.err('Expression required.\n'); return 1; }
      let code = 0;
      specs.forEach((spec, i) => {
        if (i) ctx.out('\n');
        let c;
        try { c = Cal.parse(spec); } catch (e) { ctx.err(`Failed to parse calendar specification '${spec}': Invalid argument\n`); code = 1; return; }
        const now = Clock.now(sh), tz = Clock.tz(sh);
        const nx = Cal.next(c, now, tz);
        ctx.out(`  Original form: ${spec}\nNormalized form: ${c.normalized}\n`);
        if (nx === null) { ctx.out('    Next elapse: never\n'); return; }
        ctx.out(`    Next elapse: ${Sd.stamp(sh, nx)}\n`);
        if (tz !== 'UTC') ctx.out(`       (in UTC): ${Clock.format('%a %Y-%m-%d %H:%M:%S UTC', nx, 'UTC')}\n`);
        ctx.out(`       From now: ${Sd.left(nx - now)} left\n`);
      });
      return code;
    }
    if (sub === 'verify') {
      const files = args.slice(1).filter(a => !a.startsWith('-'));
      let code = 0;
      for (const f of files) {
        const path = sh.fs.norm(f, ctx.cwd, ctx.env.HOME);
        const nd = sh.fs.lookup(path);
        if (!nd) { ctx.err(`Failed to load ${f}: No such file or directory\n`); code = 1; continue; }
        const parsed = parseUnitText(nd.content);
        const base = path.split('/').pop();
        if (/\.service$/.test(base)) {
          const S = parsed.Service;
          if (!S) { ctx.err(`${base}: Service lacks both ExecStart= and ExecStop= setting. Refusing.\n`); code = 1; continue; }
          for (const ex of (S.ExecStart || [])) {
            const bin = ex.replace(/^[-@+!:]+/, '').split(/\s+/)[0];
            if (!bin.startsWith('/')) { ctx.err(`${path}: Executable path is not absolute: ${ex}\n`); code = 1; }
            else if (!sh.fs.lookup(bin)) { ctx.err(`${base}: Command ${bin} is not executable: No such file or directory\n`); code = 1; }
          }
          if (!(S.ExecStart || []).length && !(S.ExecStop || []).length) { ctx.err(`${base}: Service lacks both ExecStart= and ExecStop= setting. Refusing.\n`); code = 1; }
        }
        if (/\.timer$/.test(base)) {
          const T = parsed.Timer;
          if (!T || !Object.keys(T).some(k => /^On/.test(k))) { ctx.err(`${base}: Timer unit lacks value setting. Refusing.\n`); code = 1; }
          for (const spec of ((T || {}).OnCalendar || [])) { try { Cal.parse(spec); } catch (e) { ctx.err(`${base}: OnCalendar= setting ${spec} is invalid.\n`); code = 1; } }
        }
      }
      return code;
    }
    ctx.err(`Unknown operation '${sub}'.\n`);
    return 1;
  }, 'systemd-analyze - analyze and debug system manager\n\nUsage: systemd-analyze [time | blame | calendar EXPR | verify FILE]\n\n  time        how long boot took\n  blame       services ordered by startup time\n  calendar    check a timer expression and show the next time it fires, e.g.  systemd-analyze calendar "*:0/10"\n  verify      look for mistakes in a unit file');
})();
