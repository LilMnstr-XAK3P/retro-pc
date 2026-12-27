import { useEffect, useRef, useState } from 'react';
import { Window } from './Window';

/** The Office Basketball game (its own repo, served from GitHub Pages). */
export const BASKETBALL_URL = 'https://lilmnstr-xak3p.github.io/office-basketball/';

/**
 * Office Basketball: the Trash easter egg. Clicking the desktop Trash
 * "launches" it like an installed app: a short splash screen with a loading
 * bar, then the game itself running in the window. The frame is sandboxed
 * without top navigation, so the game can't take the page away; popups are allowed
 * only so its Ko-fi button can open in a new tab.
 */
export function BasketballWindow() {
  const [booting, setBooting] = useState(true);
  const [progress, setProgress] = useState(0);
  const frame = useRef<HTMLIFrameElement>(null);

  // The game is played with the arrow keys + Space: hand it keyboard focus
  // as soon as the splash screen ends.
  useEffect(() => {
    if (!booting) frame.current?.focus();
  }, [booting]);

  useEffect(() => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const total = reduce ? 300 : 1800;
    const start = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / total);
      setProgress(p);
      if (p < 1) raf = requestAnimationFrame(tick);
      else setBooting(false);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <Window
      winKey="basketball"
      seoTitle="Office Basketball"
      seoDescription="Office Basketball: a paper-toss game hidden in the Trash of Lily's retro desktop."
    >
      <div className="winbody gamebody">
        {/* The game loads behind the splash so it's ready when the splash ends. */}
        <iframe
          ref={frame}
          className="gameframe"
          src={BASKETBALL_URL}
          title="Office Basketball"
          sandbox="allow-scripts allow-same-origin allow-pointer-lock allow-popups allow-popups-to-escape-sandbox"
          allow="autoplay; fullscreen; gamepad"
          style={{ visibility: booting ? 'hidden' : 'visible' }}
        />
        {booting && (
          <div className="gamesplash" role="status" aria-live="polite">
            <svg viewBox="0 0 64 64" width="84" height="84" aria-hidden="true" className="gamelogo">
              <circle
                cx="32"
                cy="22"
                r="13"
                fill="#e8873a"
                stroke="currentColor"
                strokeWidth="2.5"
              />
              <path
                d="M19 22 h26 M32 9 v26 M22 13 q10 9 0 18 M42 13 q-10 9 0 18"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
              />
              <path
                d="M17 40 h30 l-4 18 h-22 z"
                fill="var(--win)"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinejoin="round"
              />
              <path
                d="M24 40 l2 18 M32 40 v18 M40 40 l-2 18"
                stroke="currentColor"
                strokeWidth="1.5"
              />
            </svg>
            <p className="px gametitle">Office Basketball</p>
            <p className="ui gamever">Version 1.0 · © 2026 Lily Morningstar</p>
            <div className="gamebar" aria-hidden="true">
              <i style={{ width: `${Math.round(progress * 100)}%` }} />
            </div>
            <p className="ui gameload">
              {progress < 0.45
                ? 'Loading paper balls…'
                : progress < 0.85
                  ? 'Emptying the trash can…'
                  : 'Ready!'}
            </p>
          </div>
        )}
      </div>
    </Window>
  );
}
