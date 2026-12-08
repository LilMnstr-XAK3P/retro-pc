import { Link, useLocation } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { siteConfig } from '../data/siteConfig';
import { useBase, useHref } from '../classic/base';

/** Breadcrumb trail derived from the current route. Hidden on the home page. */
export function Breadcrumbs() {
  const { pathname } = useLocation();
  const base = useBase();
  const href = useHref();
  // Resolve the path relative to the active base (e.g. strip '/classic').
  const rel = base && pathname.startsWith(base) ? pathname.slice(base.length) || '/' : pathname;
  if (rel === '/') return null;

  const current = siteConfig.nav.find((item) => item.path === rel);
  const label = current?.label ?? 'Page not found';

  return (
    <nav aria-label="Breadcrumb" className="no-print container-content pt-6">
      <ol className="flex items-center gap-1.5 text-sm text-stone-500 dark:text-stone-400">
        <li>
          <Link to={href('/')} className="hover:text-stone-900 dark:hover:text-white">
            Home
          </Link>
        </li>
        <li aria-hidden="true">
          <ChevronRight className="h-3.5 w-3.5" />
        </li>
        <li aria-current="page" className="font-medium text-stone-900 dark:text-white">
          {label}
        </li>
      </ol>
    </nav>
  );
}
