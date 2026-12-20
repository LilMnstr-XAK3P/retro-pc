/**
 * AI news headlines for the Safari Googol page. Shared by the Pages Function
 * (functions/api/news.ts), which fetches the feeds, and the page, which only
 * reads the result. Plain-text only: no feed HTML ever reaches the page.
 */

export interface NewsItem {
  title: string;
  url: string;
  source: string;
  /** ISO date. */
  published: string;
  /** The feed's own short summary, plain text, trimmed. Optional. */
  summary?: string;
}

export const NEWS_FEEDS = [
  { source: 'The Verge', url: 'https://www.theverge.com/rss/ai-artificial-intelligence/index.xml' },
  { source: 'MIT Technology Review', url: 'https://www.technologyreview.com/topic/artificial-intelligence/feed' },
  { source: 'Ars Technica', url: 'https://arstechnica.com/ai/feed/' },
] as const;

/** Headlines the API returns (the News tab shows them all, the Web tab a few). */
export const NEWS_COUNT = 15;
const SUMMARY_MAX = 220;

function clip(s: string, max: number): string {
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  return cut.slice(0, Math.max(cut.lastIndexOf(' '), max - 20)).replace(/[\s,.;:]+$/, '') + '…';
}

const ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', mdash: '—', ndash: '–', hellip: '…',
};

function decode(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

/** Text of a tag's content: CDATA unwrapped, tags stripped, entities decoded. */
function text(raw = ''): string {
  const unwrapped = raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
  return decode(unwrapped.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function tag(block: string, name: string): string | undefined {
  return block.match(new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)</${name}>`, 'i'))?.[1];
}

/** Parses an RSS 2.0 or Atom feed into headline items (bad entries skipped). */
export function parseFeed(xml: string, source: string): NewsItem[] {
  const blocks = xml.match(/<(item|entry)\b[\s\S]*?<\/\1>/gi) ?? [];
  const items: NewsItem[] = [];
  for (const b of blocks) {
    const title = text(tag(b, 'title'));
    const link =
      b.match(/<link\b[^>]*rel="alternate"[^>]*href="([^"]+)"/i)?.[1] ??
      b.match(/<link\b[^>]*href="([^"]+)"/i)?.[1] ??
      text(tag(b, 'link'));
    const url = decode(link ?? '').trim();
    const when = text(tag(b, 'published') ?? tag(b, 'pubDate') ?? tag(b, 'updated'));
    const date = new Date(when);
    if (!title || !/^https:\/\//.test(url) || Number.isNaN(date.getTime())) continue;
    const summary = clip(text(tag(b, 'summary') ?? tag(b, 'description')), SUMMARY_MAX);
    items.push({
      title: title.slice(0, 160),
      url,
      source,
      published: date.toISOString(),
      ...(summary ? { summary } : {}),
    });
  }
  return items;
}

/** Newest first, one copy of each headline, at most `count`. Each source gets
 *  a fair share (its newest few) so one busy feed can't fill the whole box. */
export function mergeNews(lists: NewsItem[][], count = NEWS_COUNT): NewsItem[] {
  const newest = (a: NewsItem, b: NewsItem) => b.published.localeCompare(a.published);
  const share = Math.max(1, Math.ceil(count / Math.max(1, lists.filter((l) => l.length).length)));
  const seen = new Set<string>();
  return lists
    .flatMap((l) => [...l].sort(newest).slice(0, share))
    .sort(newest)
    .filter((n) => {
      const key = n.title.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, count);
}

/** "3 hours ago" in the old results-page style. */
export function ago(iso: string, now = Date.now()): string {
  const mins = Math.max(1, Math.round((now - new Date(iso).getTime()) / 60000));
  if (mins < 60) return `${mins} minute${mins === 1 ? '' : 's'} ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs} hour${hrs === 1 ? '' : 's'} ago`;
  const days = Math.round(hrs / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}
