import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useOs } from './osState';
import { WINDOWS, type WinKey } from './windows.config';
import { emailEnc } from '../data/profile';
import { copyrightLine } from '../data/siteConfig';

/** help@ address, decoded at render time so it never sits in the bundle as plain text. */
export function LegalEmail() {
  const addr = atob(emailEnc('help'));
  return <a href={`mailto:${addr}`}>{addr}</a>;
}

export const Ext = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} target="_blank" rel="noopener noreferrer">
    {children}
  </a>
);

/** In-desktop link to another window (keeps the dock in sync). */
export function WinRef({ winKey, children }: { winKey: WinKey; children: ReactNode }) {
  const { markOpened } = useOs();
  return (
    <Link to={WINDOWS[winKey].path} onClick={() => markOpened(winKey)}>
      {children}
    </Link>
  );
}

/** Shared footer for the legal windows: © line · Privacy | Terms | Contact · tagline. */
export function LegalFooter({ copyright }: { copyright?: string }) {
  return (
    <footer className="legalnav">
      <p>{copyright ?? copyrightLine()}</p>
      <p>
        <WinRef winKey="privacy">Privacy Policy</WinRef>
        {' | '}
        <WinRef winKey="terms">Terms of Service</WinRef>
        {' | '}
        <WinRef winKey="contact">Contact</WinRef>
      </p>
      <p className="legalfoot">Independently operated personal and educational website.</p>
    </footer>
  );
}
