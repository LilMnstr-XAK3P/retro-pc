/** Shared bits of Safari's Googol page (kept out of the component files). */
import type { NewsItem } from '../lib/aiNews';

export type GoogolTab = 'web' | 'images' | 'groups' | 'directory' | 'news';

export const GOOGOL_TABS: Array<{ id: GoogolTab; label: string; isNew?: boolean }> = [
  { id: 'web', label: 'Web' },
  { id: 'images', label: 'Images' },
  { id: 'groups', label: 'Groups' },
  { id: 'directory', label: 'Directory' },
  { id: 'news', label: 'News', isNew: true },
];

let newsRequest: Promise<NewsItem[]> | null = null;

/** Loads /api/news once per page view; tabs share the answer. */
export function loadNews(): Promise<NewsItem[]> {
  newsRequest ??= fetch('/api/news')
    .then((r) => (r.ok ? r.json() : null))
    .then((d: { items?: NewsItem[] } | null) =>
      (d?.items ?? []).filter(
        (n) => typeof n.title === 'string' && /^https:\/\//.test(n.url ?? ''),
      ),
    )
    .catch(() => {
      newsRequest = null; // try again next time
      return [];
    });
  return newsRequest;
}

/** Test hook: forget the cached news request. */
export function resetNewsCache() {
  newsRequest = null;
}
