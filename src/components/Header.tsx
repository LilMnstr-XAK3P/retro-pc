import { useEffect, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { Menu, X, ShieldCheck } from 'lucide-react';
import { siteConfig } from '../data/siteConfig';
import { useHref } from '../classic/base';
import { ThemeToggle } from './ThemeToggle';

export function Header() {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const href = useHref();

  // Close the mobile menu after navigation.
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-medium transition-colors ${
      isActive
        ? 'bg-stone-100 text-stone-900 dark:bg-stone-800 dark:text-white'
        : 'text-stone-600 hover:bg-stone-50 hover:text-stone-900 dark:text-stone-300 dark:hover:bg-stone-800/60 dark:hover:text-white'
    }`;

  return (
    <header className="no-print sticky top-0 z-40 border-b border-stone-200 bg-stone-50/90 backdrop-blur dark:border-stone-800 dark:bg-stone-950/90">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-brand-700 focus:px-3 focus:py-2 focus:text-white"
      >
        Skip to main content
      </a>
      <div className="container-content flex h-14 items-center justify-between gap-4">
        <NavLink
          to={href('/')}
          end
          className="flex items-center gap-2 font-semibold text-stone-900 dark:text-white"
        >
          <ShieldCheck className="h-6 w-6 text-brand-600 dark:text-brand-400" aria-hidden="true" />
          <span>Lily Morningstar</span>
        </NavLink>

        <div className="flex items-center gap-2">
          <ThemeToggle />
          <button
            type="button"
            className="rounded-md p-2 text-stone-600 hover:bg-stone-100 dark:text-stone-300 dark:hover:bg-stone-800 lg:hidden"
            aria-expanded={open}
            aria-controls="mobile-nav"
            aria-label={open ? 'Close menu' : 'Open menu'}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? (
              <X className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Menu className="h-5 w-5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      <nav aria-label="Primary" className="hidden lg:block">
        <div className="container-content flex flex-wrap items-center gap-0.5 pb-2">
          {siteConfig.nav.map((item) => (
            <NavLink key={item.path} to={href(item.path)} className={linkClass} end={item.path === '/'}>
              {item.label}
            </NavLink>
          ))}
        </div>
      </nav>

      {open && (
        <nav
          id="mobile-nav"
          aria-label="Primary mobile"
          className="border-t border-stone-200 bg-stone-50 px-4 pb-4 pt-2 dark:border-stone-800 dark:bg-stone-950 lg:hidden"
        >
          <ul className="flex flex-col gap-1">
            {siteConfig.nav.map((item) => (
              <li key={item.path}>
                <NavLink
                  to={href(item.path)}
                  end={item.path === '/'}
                  className={({ isActive }) =>
                    `block rounded-md px-3 py-2 text-base font-medium ${
                      isActive
                        ? 'bg-stone-100 text-stone-900 dark:bg-stone-800 dark:text-white'
                        : 'text-stone-600 hover:bg-stone-50 dark:text-stone-300 dark:hover:bg-stone-800/60'
                    }`
                  }
                >
                  {item.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </header>
  );
}
