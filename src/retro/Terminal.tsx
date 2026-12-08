import { Window } from './Window';

const SRC = import.meta.env.BASE_URL.replace(/\/$/, '') + '/terminal/index.html';

/**
 * The Terminal window. The interactive shell itself is a copy of Lily's Linux
 * command-line emulator, re-booted with a Mac-style `~` filesystem that mirrors
 * this site (see public/terminal/boot.js). It runs in a same-origin iframe and
 * talks to the OS over postMessage (handled in osState) so `open <thing>`
 * launches apps/games in Safari and sections as desktop windows.
 */
export function TerminalWindow() {
  return (
    <Window
      winKey="terminal"
      seoTitle="Terminal"
      seoDescription="A zsh-style shell into Lily's apps, games, and portfolio."
    >
      <div className="winbody termbody">
        <iframe className="termframe" src={SRC} title="Terminal — zsh" />
      </div>
    </Window>
  );
}
