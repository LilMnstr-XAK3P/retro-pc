/* Portfolio boot for the copied Linux CLI emulator.
   Re-themes the engine as an Apple/zsh shell whose filesystem mirrors Lily's
   website, and adds an `open` command that launches apps/games/sections in the
   retro OS via postMessage. Replaces the original main.js (labs/SCORM removed). */
'use strict';

(function boot() {
  const ORIGIN = window.location.origin;
  const USER = 'admin';
  const HOST = 'lilmnstr';
  const HOME = '/Users/admin';

  const fs = new VFS();
  const container = document.getElementById('terminal');
  const term = new Terminal(container);
  const shell = new Shell(fs, term);
  term.attachShell(shell);

  // ---- Mac identity -------------------------------------------------------
  shell.user = USER;
  shell.env.USER = USER;
  shell.env.LOGNAME = USER;
  shell.env.HOME = HOME;
  shell.env.HOSTNAME = HOST;
  shell.env.PWD = HOME;
  shell.env.OLDPWD = HOME;
  shell.env.SHELL = '/bin/zsh';
  delete shell.env.MAIL;
  shell.cwd = HOME;
  shell.userdb = shell.userdb || {};
  shell.userdb[USER] = { pw: USER };

  // zsh-style prompt: lily@lilmnstr ~ %
  shell.promptText = function () {
    const dir =
      this.cwd === this.env.HOME
        ? '~'
        : this.cwd.startsWith(this.env.HOME + '/')
          ? '~' + this.cwd.slice(this.env.HOME.length)
          : this.cwd;
    return { user: this.user, host: this.env.HOSTNAME, dir, sym: ' %' };
  };

  // Create a directory and any missing parents (VFS.mkdir is single-level).
  function mkdirp(path) {
    const parts = path.split('/').filter(Boolean);
    let cur = '';
    for (const p of parts) {
      cur += '/' + p;
      if (!fs.lookup(cur)) fs.mkdir(cur, { owner: USER, group: USER });
    }
    return fs.lookup(cur);
  }

  // Home directory for lily (and a passwd line so `id`/`whoami` look right).
  mkdirp(HOME);
  try {
    const pw = fs.lookup('/etc/passwd');
    if (pw && !/^admin:/m.test(pw.content)) {
      pw.content += `admin:x:501:20:Administrator:${HOME}:/bin/zsh\n`;
    }
  } catch (e) {
    /* non-fatal */
  }

  // ---- build the site filesystem from the tree the OS sends ---------------
  const pathActionMap = Object.create(null);

  function joinPath(parent, name) {
    return parent === '/' ? '/' + name : parent + '/' + name;
  }

  function buildNode(node, abspath) {
    const hasChildren = node.children && node.children.length;
    if (hasChildren) {
      if (abspath !== HOME) mkdirp(abspath);
      if (node.action) pathActionMap[abspath] = node.action;
      for (const child of node.children) buildNode(child, joinPath(abspath, child.name));
    } else {
      let content;
      if (node.text) {
        content = node.text.endsWith('\n') ? node.text : node.text + '\n';
      } else {
        const desc = node.description ? node.description + '\n\n' : '';
        content = desc + 'Tip: type  open "' + node.name + '"\n';
      }
      fs.writeFile(abspath, content, { owner: USER, group: USER });
      if (node.action) pathActionMap[abspath] = node.action;
    }
  }

  function buildTree(tree) {
    if (!tree || !tree.children) return;
    for (const child of tree.children) buildNode(child, joinPath(HOME, child.name));
  }

  function fallbackTree() {
    // Used if the OS never answers (e.g. opened standalone): a friendly stub.
    mkdirp(joinPath(HOME, 'Applications'));
    mkdirp(joinPath(HOME, 'Games'));
    mkdirp(joinPath(HOME, 'Documents'));
    fs.writeFile(joinPath(HOME, 'README.txt'), 'Welcome to LilMnstR OS.\n', {
      owner: USER,
      group: USER,
    });
  }

  // ---- the `open` command -------------------------------------------------
  function postOpen(action) {
    try {
      window.parent.postMessage({ type: 'lilmnstr:open', action }, ORIGIN);
    } catch (e) {
      /* standalone: nothing to open into */
    }
  }

  window.Commands = window.Commands || {};
  window.Commands['open'] = {
    man: 'open <name> — open an app, game, page, or the portfolio in the desktop',
    fn: async (ctx, args) => {
      const target = args.find((a) => !a.startsWith('-'));
      if (!target) {
        ctx.err('usage: open <name>   (try: open README.txt is not it — try  ls  first)\n');
        return 1;
      }
      const abs = ctx.fs.norm(target, ctx.cwd, ctx.env.HOME);
      const action = pathActionMap[abs];
      if (action) {
        postOpen(action);
        ctx.out('Opening ' + (action.title || target) + '…\n');
        return 0;
      }
      const node = ctx.fs.lookup(abs);
      if (node && node.type === 'dir') {
        ctx.err('open: ' + target + ' is a folder — try  cd ' + target + '\n');
        return 1;
      }
      ctx.err('open: ' + target + ': no app, game, or page here (try  ls )\n');
      return 1;
    },
  };

  // Friendly, curated help (the full Unix command set still works).
  window.Commands['help'] = {
    man: 'help — the short version',
    fn: async (ctx) => {
      ctx.out(
        [
          'LilMnstR OS — zsh',
          '',
          'Getting around:',
          '  ls              list what’s here        cd <dir>    change folder',
          '  pwd             where am I              cat <file>  read a file',
          '  clear           clear the screen        open <name> launch it',
          '',
          'Where things live:',
          '  ~/Applications  Lily’s apps      ~/Games      games to play',
          '  ~/Documents     CV & contact     ~/Sites      the full portfolio',
          '',
          'Example:  cd Games  →  ls  →  open "<game name>"',
          '',
          '(Most standard Unix commands work too — grep, find, head, wc, and more.)',
          '',
        ].join('\n') + '\n',
      );
      return 0;
    },
  };

  // ---- MOTD + go ----------------------------------------------------------
  function motd() {
    const now = new Date();
    const stamp = now.toLocaleString([], {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
    term.writeln('Last login: ' + stamp + ' from 10.0.2.2');
    term.writeln('lilmnstr.com — web server (logged in as admin)');
    term.writeln("This machine serves Lily Morningstar's apps, games, and portfolio.");
    term.writeln('');
    term.writeln('Type  ls  to look around,  open <name>  to launch something, or  help.');
    term.writeln('');
    term.renderInput();
    container.querySelector('.term-screen').focus();
  }

  let started = false;
  function start(tree) {
    if (started) return;
    started = true;
    if (tree) buildTree(tree);
    else fallbackTree();
    motd();
  }

  window.addEventListener('message', (e) => {
    if (e.origin !== ORIGIN) return;
    const d = e.data;
    if (d && d.type === 'lilmnstr:tree') start(d.tree);
  });

  // Tell the OS we're ready to receive the tree; fall back if it never comes.
  try {
    window.parent.postMessage({ type: 'lilmnstr:ready' }, ORIGIN);
  } catch (e) {
    /* standalone */
  }
  setTimeout(() => start(null), 1500);

  // debugging hook
  window.LAB_ENV = { fs, shell, term, run: (line) => shell.execLine(line) };
})();
