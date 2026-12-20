/**
 * GET /api/news: today's AI headlines for the Safari Googol page. Reads a few
 * public RSS/Atom feeds, keeps the newest few, and caches the answer at the
 * edge for 30 minutes so the feeds are hit at most twice an hour per location.
 */
import { NEWS_FEEDS, parseFeed, mergeNews, type NewsItem } from '../../src/lib/aiNews';

const CACHE_SECONDS = 1800;

interface Ctx {
  request: Request;
  waitUntil: (p: Promise<unknown>) => void;
}

async function fetchFeed(source: string, url: string): Promise<NewsItem[]> {
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'lilmnstr.com news box', Accept: 'application/rss+xml, application/atom+xml, text/xml' },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return [];
    return parseFeed(await res.text(), source);
  } catch {
    return [];
  }
}

export async function onRequestGet({ request, waitUntil }: Ctx): Promise<Response> {
  const cache = (caches as unknown as { default: Cache }).default;
  // Bump the version when the response shape changes so old cached copies are skipped.
  const key = new Request(new URL('/api/news?v=2', request.url).toString());
  const hit = await cache.match(key);
  if (hit) return hit;

  const lists = await Promise.all(NEWS_FEEDS.map((f) => fetchFeed(f.source, f.url)));
  const items = mergeNews(lists);
  const res = new Response(JSON.stringify({ items, updated: new Date().toISOString() }), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': `public, max-age=${items.length ? CACHE_SECONDS : 60}`,
    },
  });
  if (items.length) waitUntil(cache.put(key, res.clone()));
  return res;
}
