import { useEffect, useState } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
import { OsProvider, useOs } from './osState';
import { MenuBar, Desktop, Dock, StatusStrip } from './Chrome';
import { Modals } from './modals';
import { keyForPath } from './windows.config';
import { useSeo } from '../hooks/useSeo';
import { siteConfig } from '../data/siteConfig';
import {
  AboutWindow,
  WorkWindow,
  NotepadWindow,
  ContactWindow,
  AiWindow,
  ProdevWindow,
  ContributionWindow,
  StudentsWindow,
  PrWindow,
  ResearchWindow,
  CvWindow,
  NotFoundWindow,
} from './windows';
import { AppsWindow } from './Apps';
import { FinderWindow } from './Finder';
import { TerminalWindow } from './Terminal';
import { ServicesWindow } from './Services';
import { SafariWindow } from './Safari';
import { DocumentsWindow } from './Documents';
import { QuickTimeWindow } from './QuickTime';
import { BasketballWindow } from './Basketball';
import { CalendarWindow } from './Calendar';
import { SyllabiWindow } from './Syllabi';
import { PrivacyWindow } from './Privacy';
import { TermsWindow } from './Terms';
import { GameCenterWindow } from './GameCenter';

function DesktopShell() {
  const { menu, closeMenu, modal, closeModal, closeWindow } = useOs();
  const { pathname } = useLocation();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (modal) {
        closeModal();
      } else if (menu) {
        closeMenu();
      } else {
        const key = keyForPath(pathname);
        if (key && key !== 'about') closeWindow(key);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modal, menu, pathname, closeModal, closeMenu, closeWindow]);

  return (
    <div className="os">
      <MenuBar />
      <div
        className="menu-scrim"
        style={{ display: menu ? 'block' : 'none' }}
        onClick={closeMenu}
        aria-hidden="true"
      />
      <div className="desktop">
        <Desktop />
        <div className="winlayer">
          <Routes>
            <Route path="/" element={<HomeRoute />} />
            <Route path="/about" element={<AboutWindow />} />
            <Route path="/desktop" element={<BareDesktop />} />
            <Route path="/teaching" element={<WorkWindow />} />
            <Route path="/documents" element={<DocumentsWindow />} />
            <Route path="/apps" element={<AppsWindow />} />
            <Route path="/services" element={<ServicesWindow />} />
            <Route path="/notepad" element={<NotepadWindow />} />
            <Route path="/contact" element={<ContactWindow />} />
            <Route path="/ai-leadership" element={<AiWindow />} />
            <Route path="/professional-development" element={<ProdevWindow />} />
            <Route path="/contributions" element={<ContributionWindow />} />
            <Route path="/student-success" element={<StudentsWindow />} />
            <Route path="/media" element={<PrWindow />} />
            <Route path="/research" element={<ResearchWindow />} />
            <Route path="/cv" element={<CvWindow />} />
            <Route path="/computer" element={<FinderWindow />} />
            <Route path="/terminal" element={<TerminalWindow />} />
            <Route path="/safari" element={<SafariWindow />} />
            <Route path="/quicktime" element={<QuickTimeWindow />} />
            <Route path="/office-basketball" element={<BasketballWindow />} />
            <Route path="/syllabi" element={<SyllabiWindow />} />
            <Route path="/privacy" element={<PrivacyWindow />} />
            <Route path="/terms" element={<TermsWindow />} />
            <Route path="/games" element={<GameCenterWindow />} />
            <Route path="/book" element={<CalendarWindow />} />
            <Route path="*" element={<NotFoundWindow />} />
          </Routes>
        </div>
      </div>
      <StatusStrip />
      <Dock />
      <Modals />
    </div>
  );
}

/** The empty desktop (every window closed) — just resets the page title. */
function BareDesktop() {
  useSeo(siteConfig.siteName);
  return null;
}

/** Matches the phone-mode breakpoint in retro.css. */
const PHONE_QUERY = '(max-width: 600px)';
function useIsPhone() {
  const [phone, setPhone] = useState(() => window.matchMedia(PHONE_QUERY).matches);
  useEffect(() => {
    const mq = window.matchMedia(PHONE_QUERY);
    const on = () => setPhone(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return phone;
}

/** First view: the About card on big screens; on phones the bare home
 *  screen (About opens from the avatar in the top-left corner). */
function HomeRoute() {
  return useIsPhone() ? <BareDesktop /> : <AboutWindow />;
}

/** The retro desktop-OS shell: menu bar, desktop, dock, and the active window
 *  (driven by the route). Mounts once for all retro routes. */
export function DesktopOS() {
  return (
    <OsProvider>
      <DesktopShell />
    </OsProvider>
  );
}
