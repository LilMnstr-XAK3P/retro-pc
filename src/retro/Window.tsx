import { useEffect, useRef, type ReactNode } from 'react';
import { useOs } from './osState';
import { WINDOWS, type WinKey } from './windows.config';
import { useSeo } from '../hooks/useSeo';

interface WindowProps {
  winKey: WinKey;
  /** Clean SEO/document title (defaults to the window's title-bar text). */
  seoTitle?: string;
  seoDescription?: string;
  children: ReactNode;
}

/**
 * A classic-Mac window frame. The close box returns to the desktop (route `/`);
 * the minimize box sends the window to the dock (in-app state). The window's
 * route is its URL, so each window is deep-linkable and gets its own SEO.
 */
export function Window({ winKey, seoTitle, seoDescription, children }: WindowProps) {
  const def = WINDOWS[winKey];
  const { minimized, markOpened, closeWindow, minimizeWindow } = useOs();
  const ref = useRef<HTMLElement>(null);

  useSeo(seoTitle ?? def.dock, seoDescription);

  useEffect(() => {
    markOpened(winKey);
  }, [winKey, markOpened]);

  const hidden = minimized.includes(winKey);

  useEffect(() => {
    if (!hidden) ref.current?.focus();
  }, [hidden]);

  if (hidden) return null;

  return (
    <section
      ref={ref}
      className="winframe win"
      aria-label={def.title}
      tabIndex={-1}
      style={{ outline: 'none' }}
    >
      <div className="tb">
        <button
          type="button"
          className="cls"
          onClick={() => closeWindow(winKey)}
          aria-label="Close window"
          style={{ cursor: 'pointer', padding: 0 }}
        />
        <span className="ttl">{def.title}</span>
        <button
          type="button"
          className="min"
          onClick={() => minimizeWindow(winKey)}
          aria-label="Minimize window"
          style={{ cursor: 'pointer', padding: 0 }}
        />
      </div>
      {children}
    </section>
  );
}
