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
    return { user: this.user, host: this.env.HOSTNAME, dir, sym: this.user === 'root' ? ' #' : ' %' };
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

  // ---- Easter egg: su / sudo -i / the dd of doom ---------------------------
  // `su` (to root) refuses with a joke. `sudo -i` asks for a password; the hint
  // is the desktop sticky note ("What is a sudoer's favorite puzzle game?").
  // The answer, sudoku, drops you into a root shell with a disk-wipe command
  // already typed. Pressing Enter "destroys" the disk, shows the quote, and
  // the Terminal window closes itself (a fresh one opens next time).
  const ROOT_PASSWORD = 'sudoku';
  const DOOM_CMD = 'dd if=/dev/zero of=/dev/sdX bs=4M status=progress';
  const SU_ROOT_MSG = "su: user root is not found, he's on a coffee break ☕\n";
  const QUOTE = [
    "Macs are for those who don't want to know why their computer works.",
    'Linux is for those who want to know why their computer works.',
    "DOS is for those who want to know why their computer doesn't work.",
    "Windows is for those who don't want to know why their computer doesn't work.",
  ];

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const red = (s) => '\x01err\x02' + s + '\x03';

  const origSu = window.Commands['su'];
  window.Commands['su'] = {
    ...origSu,
    fn: async (ctx, args) => {
      const names = args.filter((a) => a !== '-' && a !== '-l' && a !== '--login');
      const target = names.find((a) => !a.startsWith('-')) || 'root';
      if (target === 'root' && ctx.user !== 'root') {
        ctx.err(SU_ROOT_MSG);
        return 1;
      }
      return origSu.fn(ctx, args);
    },
  };

  const origSudo = window.Commands['sudo'];
  window.Commands['sudo'] = {
    ...origSudo,
    fn: async (ctx, args) => {
      const loginShell = args.length === 1 && (args[0] === '-i' || args[0] === '--login');
      if (!loginShell || ctx.user === 'root') return origSudo.fn(ctx, args);
      for (let tries = 1; tries <= 3; tries++) {
        const pw = await ctx.term.readSecret('[sudo] password for ' + ctx.user + ': ');
        if (pw === ROOT_PASSWORD) {
          ctx.shell.userStack.push({ user: ctx.shell.user, cwd: ctx.shell.cwd });
          ctx.shell.becomeUser('root');
          mkdirp('/root');
          ctx.shell.cwd = '/root';
          // Pre-type the command; the terminal shows it at the next prompt.
          term.buffer = DOOM_CMD;
          term.cursor = DOOM_CMD.length;
          armDoom();
          return 0;
        }
        if (tries < 3) ctx.err('Sorry, try again.\n');
      }
      ctx.err('sudo: 3 incorrect password attempts\n');
      return 1;
    },
  };

  const origDd = window.Commands['dd'];
  window.Commands['dd'] = {
    ...origDd,
    fn: async (ctx, args) => {
      const of = (args.find((a) => a.startsWith('of=')) || '').slice(3);
      if (ctx.user === 'root' && /^\/dev\/(sd|nvme|disk|hd|vd)/.test(of)) return diskCrash(of);
      return origDd.fn(ctx, args);
    },
  };

  // Once root, the pre-typed dd line is locked in: typing, erasing, Ctrl+C,
  // anything does nothing, and Enter always runs it. No escape.
  let doomArmed = false;
  function armDoom() {
    if (doomArmed) return;
    doomArmed = true;
    document.addEventListener(
      'keydown',
      (e) => {
        if (!doomArmed || term.mode !== 'input') return;
        term.buffer = DOOM_CMD;
        term.cursor = DOOM_CMD.length;
        if (e.key === 'Enter') {
          doomArmed = false; // let this Enter through to run the line
          return;
        }
        e.preventDefault();
        e.stopImmediatePropagation();
        term.renderInput();
      },
      true,
    );
    document.addEventListener(
      'paste',
      (e) => {
        if (!doomArmed) return;
        e.preventDefault();
        e.stopImmediatePropagation();
      },
      true,
    );
  }

  async function diskCrash(dev) {
    const out = container.querySelector('.term-output');
    const screen = container.querySelector('.term-screen');
    const scroll = () => (screen.scrollTop = screen.scrollHeight);

    // 1. dd's progress line, updating in place.
    const line = document.createElement('div');
    out.appendChild(line);
    let bytes = 0;
    for (let s = 1; s <= 7; s++) {
      bytes += 1_100_000_000 + Math.floor(Math.random() * 300_000_000);
      const gb = (bytes / 1e9).toFixed(1);
      const gib = (bytes / 2 ** 30).toFixed(1);
      line.textContent = `${bytes} bytes (${gb} GB, ${gib} GiB) copied, ${s} s, ${(bytes / 1e9 / s).toFixed(1)} GB/s`;
      scroll();
      await sleep(420);
    }

    // 2. The system notices it is eating itself.
    const d = dev.replace('/dev/', '');
    const t0 = 61 + Math.random() * 3;
    const errors = [
      `blk_update_request: I/O error, dev ${d}, sector 0 op 0x1:(WRITE)`,
      `EXT4-fs error (device ${d}1): ext4_find_entry:1455: inode #2: comm zsh: reading directory lblock 0`,
      `Buffer I/O error on dev ${d}1, logical block 0, lost async page write`,
      `EXT4-fs (${d}1): previous I/O error to superblock detected`,
      `Aborting journal on device ${d}1-8.`,
      `EXT4-fs (${d}1): Remounting filesystem read-only`,
      'zsh: /bin/ls: Input/output error',
      'zsh: /usr/lib/dyld: Input/output error',
      'systemd[1]: Caught <SIGBUS>, dumped core as pid 4242.',
      'systemd[1]: Freezing execution.',
    ];
    for (let i = 0; i < errors.length; i++) {
      term.write(red(`[ ${(t0 + i * 0.137).toFixed(6)}] ${errors[i]}`) + '\n');
      scroll();
      await sleep(160 + Math.random() * 180);
    }
    term.write(
      red('---[ end Kernel panic - not syncing: VFS: Unable to mount root fs on unknown-block(0,0) ]---') + '\n',
    );
    scroll();
    await sleep(700);

    // 3. Screen glitch, then black.
    document.body.classList.add('crash-glitch');
    await sleep(1400);
    document.body.classList.remove('crash-glitch');
    document.body.classList.add('crash-dead');
    await sleep(900);

    // 4. The moral of the story.
    const q = document.createElement('div');
    q.className = 'crash-quote';
    document.body.appendChild(q);
    for (const sentence of QUOTE) {
      const p = document.createElement('p');
      q.appendChild(p);
      for (const ch of sentence) {
        p.textContent += ch;
        await sleep(22);
      }
      await sleep(500);
    }
    await sleep(6000);

    // 5. The Terminal "dies": ask the desktop to close this window.
    try {
      window.parent.postMessage({ type: 'lilmnstr:close-terminal' }, ORIGIN);
    } catch (e) {
      /* standalone */
    }
    return 0;
  }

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

  // ---- Phone keyboard ------------------------------------------------------
  // The engine reads keydown on the document, but a phone only shows its
  // keyboard for a real text field. On touch screens a tap focuses a hidden
  // input. iOS sends normal keydowns (the engine handles them); Android sends
  // "Unidentified" (229), so we read the input event and replay each character
  // as a keydown the engine and the doom lock understand.
  if (window.matchMedia('(hover: none)').matches) {
    const kb = document.createElement('input');
    kb.type = 'text';
    kb.setAttribute('autocapitalize', 'off');
    kb.setAttribute('autocorrect', 'off');
    kb.setAttribute('autocomplete', 'off');
    kb.setAttribute('spellcheck', 'false');
    kb.setAttribute('aria-label', 'Terminal input');
    kb.style.cssText =
      'position:fixed;left:0;bottom:0;width:1px;height:1px;opacity:0;border:0;padding:0;font-size:16px;';
    document.body.appendChild(kb);
    const SENTINEL = ' '; // keeps Backspace producing an input event
    const reset = () => { kb.value = SENTINEL; kb.setSelectionRange(1, 1); };
    reset();
    const send = (key) =>
      document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    let handled = false;
    kb.addEventListener('keydown', (e) => { handled = !(e.key === 'Unidentified' || e.keyCode === 229); });
    kb.addEventListener('input', (e) => {
      if (!handled) {
        if (e.inputType === 'deleteContentBackward') send('Backspace');
        else if (e.inputType === 'insertLineBreak') send('Enter');
        else {
          const typed = kb.value.startsWith(SENTINEL) ? kb.value.slice(1) : kb.value;
          for (const ch of typed) send(ch);
        }
      }
      handled = false;
      reset();
    });
    const screen = container.querySelector('.term-screen');
    screen.addEventListener('click', () => {
      if (!window.getSelection().toString()) kb.focus({ preventScroll: true });
    });
  }

  // debugging hook
  window.LAB_ENV = { fs, shell, term, run: (line) => shell.execLine(line) };
})();
