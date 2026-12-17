import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useOs } from './osState';
import { WINDOWS, DOCK_ORDER, keyForPath, type WinKey } from './windows.config';
import { profile, emailEnc } from '../data/profile';
import { ContactButton } from '../components/ContactButton';
import { copyrightNotice } from '../data/siteConfig';

const asset = (p: string) => import.meta.env.BASE_URL + p;
const GITHUB = 'https://github.com/LilMnstr-XAK3P';
const LINKEDIN = 'https://www.linkedin.com/in/lily-morningstar-7532a8124';
const IDCARD = 'https://www.csn.edu/directory/lily-morningstar';

/** A real <Link> to a window's route that also updates the dock + closes menus. */
function WinLink({
  winKey,
  className,
  children,
}: {
  winKey: WinKey;
  className?: string;
  children: ReactNode;
}) {
  const { markOpened, closeMenu } = useOs();
  return (
    <Link
      to={WINDOWS[winKey].path}
      className={className}
      onClick={() => {
        markOpened(winKey);
        closeMenu();
      }}
    >
      {children}
    </Link>
  );
}

function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(id);
  }, []);
  const time = now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return <span className="clock" style={{ marginLeft: 'auto' }}>{time}</span>;
}

function MenuGroup({
  name,
  label,
  bold,
  children,
}: {
  name: string;
  label: string;
  bold?: boolean;
  children: ReactNode;
}) {
  const { menu, toggleMenu } = useOs();
  const open = menu === name;
  return (
    <span className="mgroup">
      <button
        type="button"
        className={`mi ${open ? 'on' : ''}`}
        style={bold ? { fontWeight: 700 } : undefined}
        onClick={() => toggleMenu(name)}
        aria-haspopup="true"
        aria-expanded={open}
      >
        {label}
      </button>
      <div className="menu" style={{ display: open ? 'block' : 'none' }}>
        {children}
      </div>
    </span>
  );
}

export function MenuBar() {
  const { openWindow, openModal, minimizeWindow, closeMenu, openSafari } = useOs();
  const { pathname } = useLocation();
  const activeKey = keyForPath(pathname);
  const ext = (href: string, text: string) => (
    <a href={href} target="_blank" rel="noopener" onClick={closeMenu}>
      {text}
    </a>
  );

  return (
    <div className="menubar">
      <div className="in">
        <button
          type="button"
          onClick={() => openWindow('about')}
          aria-label="Home"
          style={{ flex: '0 0 auto', display: 'flex', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
        >
          <img
            src={asset('images/retro/lily-portrait.webp')}
            alt="Pixel-art avatar of Lily — Home"
            className="pixel"
            style={{ width: 30, height: 30, border: '2px solid var(--line)', display: 'block' }}
          />
        </button>

        <MenuGroup name="app" label="LilMnstR" bold>
          <WinLink winKey="about">About</WinLink>
          <WinLink winKey="cv">CV</WinLink>
          {ext(LINKEDIN, 'LinkedIn ↗')}
          {ext(IDCARD, 'ID Card — CSN ↗')}
          <div className="sep" />
          <button type="button" onClick={() => openModal('settings')}>
            Settings…
          </button>
          <div className="sep" />
          <button type="button" onClick={() => openModal('quit')}>
            Quit
          </button>
        </MenuGroup>

        <MenuGroup name="file" label="File">
          <WinLink winKey="apps">Open Files (Projects)</WinLink>
          {ext(GITHUB, 'Open Folders ↗ (GitHub)')}
          <div className="sep" />
          <button
            type="button"
            onClick={() =>
              openSafari({ title: 'Book a Meeting — LilMnstR', url: profile.personalBookingEmbedUrl, status: 'live' })
            }
          >
            New Session… (book a meeting)
          </button>
        </MenuGroup>

        <MenuGroup name="edit" label="Edit">
          {/* Owner's secret door: looks like a greyed-out "Undo", but opens the
              booking app's Host Admin login in a new tab (Google sign-in can't
              run inside the Safari window). The admin page is password-protected. */}
          <a
            className="dis secret"
            href={`${profile.personalBookingUrl}/admin`}
            target="_blank"
            rel="noopener"
            tabIndex={-1}
            onClick={closeMenu}
          >
            Undo
          </a>
          <span className="dis">Redo</span>
          <div className="sep" />
          <span className="dis">Cut</span>
          <span className="dis">Copy</span>
          <span className="dis">Paste</span>
          <div className="sep" />
          <WinLink winKey="services">Course design service ▸</WinLink>
          <button
            type="button"
            onClick={() => openSafari({ title: 'CourseCraft', url: 'https://www.coursecraft.build/', status: 'live' })}
          >
            CourseCraft — my app
          </button>
          <a href="https://claude.ai/artifact/4AAhDT5B1cNvmtBsKWyRSq" target="_blank" rel="noopener" onClick={closeMenu}>
            CourseCraft in Claude ↗
          </a>
        </MenuGroup>

        <MenuGroup name="view" label="View">
          <button type="button" onClick={() => openModal('expertise')}>
            Areas of Expertise
          </button>
          <button type="button" onClick={() => openModal('featured')}>
            Featured Contributions
          </button>
          <button type="button" onClick={() => openModal('impact')}>
            Professional Impact
          </button>
          <button type="button" onClick={() => openModal('recent')}>
            Recent Activity
          </button>
        </MenuGroup>

        <MenuGroup name="go" label="Go">
          <WinLink winKey="work">Work (Curriculum &amp; Teaching)</WinLink>
          <WinLink winKey="ai">AI Leadership</WinLink>
          <WinLink winKey="prodev">ProDev (Professional Development)</WinLink>
          <WinLink winKey="contribution">Contributions</WinLink>
          <WinLink winKey="students">Student Success</WinLink>
          <WinLink winKey="pr">PR (Public Relations)</WinLink>
          <WinLink winKey="research">Research</WinLink>
          <div className="sep" />
          <WinLink winKey="notepad">NotePad</WinLink>
        </MenuGroup>

        <MenuGroup name="window" label="Window">
          <button
            type="button"
            onClick={() => {
              if (activeKey) minimizeWindow(activeKey);
              closeMenu();
            }}
          >
            Minimize
          </button>
          <span className="dis">Zoom</span>
          <div className="sep" />
          <WinLink winKey="about">Bring About to Front</WinLink>
        </MenuGroup>

        <MenuGroup name="help" label="Help">
          <WinLink winKey="contact">Contact a human ▸</WinLink>
          <ContactButton
            encoded={emailEnc('help')}
            kind="email"
            label="Email support…"
            ariaLabel="Email support about my apps, games or this site"
            subject="Help: lilmnstr.com"
            fallbackHref={profile.personalBookingUrl}
          />
          <button type="button" onClick={() => openModal('shortcuts')}>
            Keyboard shortcuts
          </button>
          <WinLink winKey="privacy">Privacy Policy</WinLink>
          <WinLink winKey="terms">Terms of Service</WinLink>
          <div className="sep" />
          <button type="button" onClick={() => openModal('skynet')}>
            Summon Skynet ☠
          </button>
        </MenuGroup>

        <Clock />
      </div>
    </div>
  );
}

function DeskIcon({ winKey, label, children }: { winKey: WinKey; label: string; children: ReactNode }) {
  return (
    <WinLink winKey={winKey} className="ico">
      {children}
      <span className="lbl">{label}</span>
    </WinLink>
  );
}

/** Desktop News icon: opens the "AI Today" site (profile.newsUrl) in Safari,
 *  or a "coming soon" page there until that site is live. */
function NewsIcon() {
  const { openSafari } = useOs();
  const open = () =>
    openSafari(
      profile.newsUrl
        ? { title: 'AI Today — News', url: profile.newsUrl, status: 'live' }
        : { title: 'AI Today — News', status: 'coming-soon' },
    );
  return (
    <button type="button" className="ico" onClick={open} aria-label="News — open AI Today in Safari">
      <svg viewBox="0 0 48 48" width="52" height="52" aria-hidden="true" style={{ display: 'block', margin: '0 auto 5px' }}>
        <path d="M9 10 h26 v28 a3 3 0 0 1 -3 3 h-20 a3 3 0 0 1 -3 -3 z" fill="var(--win)" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" />
        <path d="M35 17 h5 v21 a3 3 0 0 1 -3 3 h-5" fill="var(--win)" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" />
        <rect x="13" y="14" width="18" height="5" fill="#e8463c" />
        <rect x="13" y="22" width="8" height="8" fill="var(--blue)" />
        <rect x="23" y="22" width="8" height="2" fill="currentColor" />
        <rect x="23" y="26" width="8" height="2" fill="currentColor" />
        <rect x="13" y="32" width="18" height="2" fill="currentColor" />
        <rect x="13" y="36" width="12" height="2" fill="currentColor" />
      </svg>
      <span className="lbl">News</span>
    </button>
  );
}

/** Today's date, refreshed every minute so the icon flips over at midnight. */
function useToday() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(t);
  }, []);
  return now;
}

/**
 * Desktop calendar widget: an iCal-style page showing today's month and day.
 * Clicking shows the public booking app (book.lilmnstr.com) inside Safari, so
 * visitors see availability without leaving the desktop.
 */
function CalendarIcon() {
  const { openSafari } = useOs();
  const now = useToday();
  const month = now.toLocaleDateString('en-US', { month: 'short' }).toUpperCase();
  const day = now.getDate();
  const weekday = now.toLocaleDateString('en-US', { weekday: 'long' });
  const full = now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  const open = () => {
    openSafari({ title: 'Book a Meeting — LilMnstR', url: profile.personalBookingEmbedUrl, status: 'live' });
  };
  return (
    <button
      type="button"
      className="ico"
      onClick={open}
      aria-label={`Calendar — today is ${full}. Book a meeting.`}
      title={full}
    >
      <span className="calico" aria-hidden="true">
        <span className="calmon">{month}</span>
        <span className="calday">{day}</span>
        <span className="calwk">{weekday}</span>
      </span>
      <span className="lbl">Calendar</span>
    </button>
  );
}

export function Desktop() {
  const { openWindow } = useOs();
  return (
    <>
      <div className="deskicons">
        <DeskIcon winKey="finder" label="Computer">
          <svg viewBox="0 0 48 48" width="52" height="52" aria-hidden="true" style={{ display: 'block', margin: '0 auto 5px' }}>
            <rect x="10" y="5" width="28" height="33" rx="2" fill="var(--win)" stroke="currentColor" strokeWidth="2.5" />
            <rect x="14" y="9" width="20" height="15" fill="var(--blue)" stroke="currentColor" strokeWidth="2" />
            <rect x="15" y="29" width="11" height="3" fill="currentColor" />
            <rect x="30" y="28" width="4" height="4" fill="currentColor" />
            <rect x="7" y="38" width="34" height="5" rx="1" fill="var(--win)" stroke="currentColor" strokeWidth="2" />
          </svg>
        </DeskIcon>
        <DeskIcon winKey="documents" label="Documents">
          <svg viewBox="0 0 48 48" width="52" height="52" aria-hidden="true" style={{ display: 'block', margin: '0 auto 5px' }}>
            <path d="M5 13 h13 l4 4 h21 v23 h-38 z" fill="var(--amber)" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" />
            <path d="M5 20 h43" fill="none" stroke="currentColor" strokeWidth="1.5" opacity="0.45" />
          </svg>
        </DeskIcon>
        <DeskIcon winKey="apps" label="Apps">
          <svg viewBox="0 0 48 48" width="52" height="52" aria-hidden="true" style={{ display: 'block', margin: '0 auto 5px' }}>
            <rect x="8" y="10" width="32" height="28" rx="2" fill="var(--win)" stroke="currentColor" strokeWidth="2.5" />
            <rect x="8" y="10" width="32" height="7" fill="var(--green)" stroke="currentColor" strokeWidth="2.5" />
            <circle cx="12" cy="13.5" r="1.3" fill="#07160d" />
            <rect x="14" y="23" width="9" height="9" fill="var(--blue)" />
            <rect x="26" y="23" width="9" height="9" fill="var(--teal)" />
          </svg>
        </DeskIcon>
        <DeskIcon winKey="games" label="Games">
          <svg viewBox="0 0 48 48" width="52" height="52" aria-hidden="true" style={{ display: 'block', margin: '0 auto 5px' }}>
            <path d="M9 17 h30 a6 6 0 0 1 6 6 l1 9 a5 5 0 0 1 -9 3 l-3 -4 h-20 l-3 4 a5 5 0 0 1 -9 -3 l1 -9 a6 6 0 0 1 6 -6 z" fill="var(--amber)" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" />
            <rect x="12" y="23" width="9" height="3" fill="currentColor" />
            <rect x="15" y="20" width="3" height="9" fill="currentColor" />
            <circle cx="32" cy="22" r="2.2" fill="#e8463c" stroke="currentColor" strokeWidth="1.2" />
            <circle cx="37" cy="27" r="2.2" fill="var(--blue)" stroke="currentColor" strokeWidth="1.2" />
          </svg>
        </DeskIcon>
        <DeskIcon winKey="services" label="Services">
          <svg viewBox="0 0 48 48" width="52" height="52" aria-hidden="true" style={{ display: 'block', margin: '0 auto 5px' }}>
            <rect x="18" y="9" width="12" height="7" rx="2" fill="none" stroke="currentColor" strokeWidth="2.5" />
            <rect x="7" y="15" width="34" height="24" rx="2" fill="var(--teal)" stroke="currentColor" strokeWidth="2.5" />
            <rect x="7" y="24" width="34" height="3" fill="currentColor" />
            <rect x="21" y="22" width="6" height="6" rx="1" fill="var(--win)" stroke="currentColor" strokeWidth="1.5" />
          </svg>
        </DeskIcon>
        <DeskIcon winKey="notepad" label="NotePad">
          <svg viewBox="0 0 48 48" width="52" height="52" aria-hidden="true" style={{ display: 'block', margin: '0 auto 5px' }}>
            <path d="M12 5 h17 l9 9 v29 h-26 z" fill="var(--win)" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" />
            <path d="M29 5 v9 h9" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" />
            <rect x="16" y="22" width="16" height="2.5" fill="currentColor" />
            <rect x="16" y="28" width="16" height="2.5" fill="currentColor" />
            <rect x="16" y="34" width="10" height="2.5" fill="currentColor" />
          </svg>
        </DeskIcon>
        <DeskIcon winKey="terminal" label="Terminal">
          <svg viewBox="0 0 48 48" width="52" height="52" aria-hidden="true" style={{ display: 'block', margin: '0 auto 5px' }}>
            <rect x="6" y="9" width="36" height="30" rx="2" fill="#15201b" stroke="currentColor" strokeWidth="2.5" />
            <rect x="6" y="9" width="36" height="6" fill="var(--teal)" stroke="currentColor" strokeWidth="2.5" />
            <path d="M12 23 l5 4 l-5 4" fill="none" stroke="var(--green)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
            <rect x="20" y="31" width="12" height="2.5" fill="var(--green)" />
          </svg>
        </DeskIcon>
        <DeskIcon winKey="safari" label="Safari">
          <svg viewBox="0 0 48 48" width="52" height="52" aria-hidden="true" style={{ display: 'block', margin: '0 auto 5px' }}>
            <circle cx="24" cy="24" r="18" fill="var(--blue)" stroke="currentColor" strokeWidth="2.5" />
            <circle cx="24" cy="24" r="18" fill="none" stroke="currentColor" strokeWidth="1" opacity="0.5" />
            <polygon points="24,24 33,15 27,27" fill="#fff" stroke="currentColor" strokeWidth="1" />
            <polygon points="24,24 15,33 21,21" fill="#e8463c" stroke="currentColor" strokeWidth="1" />
            <circle cx="24" cy="24" r="2" fill="currentColor" />
          </svg>
        </DeskIcon>
        <CalendarIcon />
        <NewsIcon />
      </div>

      <div className="desktrash">
        {/* Hint for the Terminal easter egg (sudo -i → password "sudoku"). */}
        <div className="sticky" style={{ transform: 'rotate(2deg)' }} aria-hidden="true">
          <div className="bar">
            <i />
          </div>
          <div className="txt">What is a sudoer's favorite puzzle game?</div>
        </div>
        <button type="button" className="trash" onClick={() => openWindow('basketball')} aria-label="Open Trash">
          <svg viewBox="0 0 48 48" width="50" height="50" aria-hidden="true" style={{ display: 'block', margin: '0 auto 5px' }}>
            <rect x="13" y="8" width="22" height="4" rx="1" fill="currentColor" />
            <rect x="20" y="5" width="8" height="3" rx="1" fill="currentColor" />
            <path d="M15 13 h18 l-2 29 h-14 z" fill="var(--win)" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" />
            <rect x="20" y="19" width="2.5" height="18" fill="currentColor" />
            <rect x="25" y="19" width="2.5" height="18" fill="currentColor" />
          </svg>
          <span className="lbl" style={{ fontSize: 17 }}>
            Trash
          </span>
        </button>
      </div>
    </>
  );
}

export function StatusStrip() {
  const notice = copyrightNotice();
  return (
    // A running line (marquee). The text is doubled so the loop is seamless;
    // the copy is hidden from screen readers. Pauses on hover; static when the
    // visitor prefers reduced motion.
    <div className="statusstrip">
      <div className="marquee">
        <span>{notice}</span>
        <span aria-hidden="true">{notice}</span>
      </div>
    </div>
  );
}

export function Dock() {
  const { opened, minimized, markOpened, closeMenu } = useOs();
  const { pathname } = useLocation();
  const activeKey = keyForPath(pathname);
  return (
    <div className="dock">
      {DOCK_ORDER.filter((k) => opened.includes(k)).map((k) => {
        const isMin = minimized.includes(k);
        const cls = !isMin && activeKey === k ? 'dockchip on' : isMin ? 'dockchip min' : 'dockchip';
        return (
          <Link
            key={k}
            to={WINDOWS[k].path}
            className={cls}
            onClick={() => {
              markOpened(k);
              closeMenu();
            }}
          >
            {WINDOWS[k].dock}
          </Link>
        );
      })}
      <span className="hint">open an icon · minimize ▸ sends a window here</span>
    </div>
  );
}
