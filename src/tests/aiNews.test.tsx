import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { DesktopOS } from '../retro/DesktopOS';
import { ago, mergeNews, parseFeed } from '../lib/aiNews';
import { resetNewsCache } from '../retro/googol';

const RSS = `<rss><channel>
<item><title><![CDATA[Robots &amp; teachers]]></title><link>https://a.example/1</link>
<pubDate>Sat, 19 Dec 2026 10:00:00 +0000</pubDate></item>
<item><title>Bad link</title><link>javascript:alert(1)</link><pubDate>Sat, 19 Dec 2026 10:00:00 +0000</pubDate></item>
<item><title>No date</title><link>https://a.example/2</link></item>
</channel></rss>`;
const ATOM = `<feed><entry><title type="html"><![CDATA[New <b>model</b> &#8217;s out]]></title>
<link rel="alternate" type="text/html" href="https://b.example/x?a=1&amp;b=2" />
<published>2026-12-20T06:00:00-05:00</published></entry></feed>`;

describe('AI news feed parsing', () => {
  it('reads RSS and Atom as plain text and drops unsafe or undated items', () => {
    expect(parseFeed(RSS, 'A')).toEqual([
      { title: 'Robots & teachers', url: 'https://a.example/1', source: 'A', published: '2026-12-19T10:00:00.000Z' },
    ]);
    const [b] = parseFeed(ATOM, 'B');
    expect(b.title).toBe('New model ’s out');
    expect(b.url).toBe('https://b.example/x?a=1&b=2');
  });

  it('merges newest first, gives each source a share and drops duplicates', () => {
    const mk = (src: string, n: number) =>
      Array.from({ length: n }, (_, i) => ({
        title: `${src} ${i}`,
        url: `https://${src}.example/${i}`,
        source: src,
        published: new Date(Date.UTC(2026, 11, 20, 12 - i)).toISOString(),
      }));
    const merged = mergeNews([mk('a', 10), mk('b', 10), [mk('a', 1)[0]]], 4);
    expect(merged.map((n) => n.title)).toEqual(['a 0', 'b 0', 'a 1', 'b 1']);
  });

  it('says how long ago', () => {
    const now = Date.UTC(2026, 11, 20, 12);
    expect(ago(new Date(now - 5 * 60000).toISOString(), now)).toBe('5 minutes ago');
    expect(ago(new Date(now - 3 * 3600000).toISOString(), now)).toBe('3 hours ago');
    expect(ago(new Date(now - 26 * 3600000).toISOString(), now)).toBe('1 day ago');
  });
});

describe('AI news box on the Googol page', () => {
  beforeEach(() => resetNewsCache());
  afterEach(() => vi.unstubAllGlobals());

  it('shows headlines from /api/news as new-tab links', async () => {
    const items = [
      { title: 'Big AI story', url: 'https://news.example/1', source: 'The Verge', published: new Date().toISOString() },
      { title: 'Sneaky', url: 'javascript:alert(1)', source: 'X', published: new Date().toISOString() },
    ];
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ items }))));
    render(
      <MemoryRouter initialEntries={['/safari']}>
        <DesktopOS />
      </MemoryRouter>,
    );
    const link = await screen.findByRole('link', { name: 'Big AI story' });
    expect(link).toHaveAttribute('target', '_blank');
    expect(screen.getByRole('region', { name: 'AI news today' })).toHaveTextContent('The Verge');
    expect(screen.queryByText('Sneaky')).not.toBeInTheDocument();
  });

  it('opens the AI Today news page from the News tab with summaries', async () => {
    const user = userEvent.setup();
    const now = Date.now();
    const items = [
      { title: 'Lead story', url: 'https://news.example/1', source: 'Ars Technica', published: new Date(now - 3600000).toISOString(), summary: 'What happened today.' },
      { title: 'Second story', url: 'https://news.example/2', source: 'The Verge', published: new Date(now - 7200000).toISOString() },
    ];
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ items }))));
    render(
      <MemoryRouter initialEntries={['/safari']}>
        <DesktopOS />
      </MemoryRouter>,
    );
    await user.click(screen.getByRole('tab', { name: /News/ }));
    expect(screen.getByRole('tab', { name: /News/ })).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByRole('link', { name: 'Lead story' })).toBeInTheDocument();
    expect(screen.getByText('AI Today')).toBeInTheDocument();
    expect(screen.getByText('What happened today.')).toBeInTheDocument();
    expect(screen.getByText('Top Story')).toBeInTheDocument();
  });
});
