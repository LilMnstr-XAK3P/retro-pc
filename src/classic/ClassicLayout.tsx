import { useEffect } from 'react';
import { Link, Outlet } from 'react-router-dom';
import { Header } from '../components/Header';
import { Footer } from '../components/Footer';
import { Breadcrumbs } from '../components/Breadcrumbs';
import { BackToTop } from '../components/BackToTop';
import { BaseContext } from './base';

/**
 * The preserved "classic" editorial site, mounted under /classic so the retro
 * desktop OS can own the root paths. All shared chrome is base-aware, so links
 * stay inside /classic. Marked noindex to avoid duplicating the retro routes.
 */
export function ClassicLayout() {
  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex';
    document.head.appendChild(meta);
    return () => {
      document.head.removeChild(meta);
    };
  }, []);

  // When shown inside the retro OS Safari window, hide the "back to desktop"
  // banner (clicking it would load the whole OS recursively in the iframe).
  const embedded = typeof window !== 'undefined' && window.self !== window.top;

  return (
    <BaseContext.Provider value="/classic">
      <div className="flex min-h-screen flex-col">
        {!embedded && (
          <div className="no-print bg-brand-700 px-4 py-1.5 text-center text-sm text-white">
            You're viewing the classic design.{' '}
            <Link to="/" className="font-medium underline">
              Back to the desktop →
            </Link>
          </div>
        )}
        <Header />
        <Breadcrumbs />
        <main id="main-content" className="flex-1">
          <Outlet />
        </main>
        <Footer />
        <BackToTop />
      </div>
    </BaseContext.Provider>
  );
}
