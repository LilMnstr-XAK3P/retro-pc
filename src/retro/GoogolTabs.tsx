/**
 * The tabs of Safari's Googol page besides Web: News ("AI Today"), Images,
 * Groups and Directory. Each one is a period replica of the old search pages,
 * filled with Lily's own content.
 */
import { useEffect, useState } from 'react';
import { useOs } from './osState';
import { WINDOWS, type WinKey } from './windows.config';
import { ago, type NewsItem } from '../lib/aiNews';
import { loadNews } from './googol';
import { games } from '../data/games';
import { publicPictures } from '../data/pictures';
import { coursesTaught } from '../data/courses';
import { serviceRoles, volunteerRoles } from '../data/service';

const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');

/* ------------------------------------------------------------------ news */

function useAiNews(): { items: NewsItem[]; loaded: boolean } {
  const [state, setState] = useState<{ items: NewsItem[]; loaded: boolean }>({
    items: [],
    loaded: false,
  });
  useEffect(() => {
    let live = true;
    loadNews().then((items) => live && setState({ items, loaded: true }));
    return () => {
      live = false;
    };
  }, []);
  return state;
}

function NewsLink({ n, className }: { n: NewsItem; className: string }) {
  return (
    <a className={className} href={n.url} target="_blank" rel="noopener noreferrer">
      {n.title}
    </a>
  );
}

/** "AI news today" box at the top of the Web results; hidden if news can't load. */
export function AiNewsBox({ onMore }: { onMore: () => void }) {
  const { items } = useAiNews();
  if (!items.length) return null;
  return (
    <section className="ggnews" aria-label="AI news today">
      <div className="ggnewsh">
        <button type="button" className="ggnewst" onClick={onMore}>
          AI news today
        </button>
        <span className="gggrey"> - Top stories</span>
      </div>
      <ul>
        {items.slice(0, 5).map((n) => (
          <li key={n.url}>
            <NewsLink n={n} className="ggnewsa" />
            <span className="ggnewss">
              {' '}
              {n.source} - {ago(n.published)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** News tab: "Googol News — AI Today", a plain text front page of headlines. */
export function NewsTab({ query }: { query: string }) {
  const { items, loaded } = useAiNews();
  const words = query.toLowerCase().split(/\W+/).filter((w) => w.length > 2);
  const hits = words.length
    ? items.filter((n) => words.some((w) => `${n.title} ${n.summary ?? ''}`.toLowerCase().includes(w)))
    : [];
  const list = hits.length ? hits : items;
  const [lead, ...rest] = list;
  const today = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });

  return (
    <div className="ggnewspage">
      <div className="ggnpmast">
        <span className="ggnptitle">AI Today</span>
        <span className="ggnpdate">{today}</span>
      </div>
      <div className="ggnpnote">
        Headlines from The Verge, MIT Technology Review and Ars Technica, gathered automatically.
        Links open the full story in a new window.
      </div>
      {!loaded && <p className="ggnpload">Loading today's headlines…</p>}
      {loaded && !items.length && (
        <p className="ggnpload">The news desk is quiet right now. Please check back in a little while.</p>
      )}
      {lead && (
        <div className="ggnplead">
          <div className="ggnpsec">Top Story</div>
          <NewsLink n={lead} className="ggnph" />
          <div className="ggnpsrc">
            {lead.source} - {ago(lead.published)}
          </div>
          {lead.summary && <p className="ggnpsum">{lead.summary}</p>}
        </div>
      )}
      {rest.length > 0 && (
        <>
          <div className="ggnpsec">More AI headlines</div>
          {rest.map((n) => (
            <div className="ggnpitem" key={n.url}>
              <NewsLink n={n} className="ggnph small" />
              <div className="ggnpsrc">
                {n.source} - {ago(n.published)}
              </div>
              {n.summary && <p className="ggnpsum">{n.summary}</p>}
            </div>
          ))}
        </>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- images */

interface ImageHit {
  key: string;
  src: string;
  title: string;
  credit: string;
  open?: () => void;
}

/** Images tab: Lily's and Coolby's artwork (Documents › Pictures) plus game art. */
export function ImagesTab() {
  const { openWindow } = useOs();
  const art: ImageHit[] = publicPictures().map((p) => ({
    key: p.file,
    src: `${BASE}/${p.file}`,
    title: p.title,
    credit: p.by ? `by ${p.by}` : 'artwork',
    open: () => openWindow('documents'),
  }));
  const gameArt: ImageHit[] = games
    .filter((g) => g.public && g.cover)
    .map((g) => ({
      key: g.id,
      src: `${BASE}/${g.cover}`,
      title: g.title,
      credit: g.madeBy ? `game by ${g.madeBy}` : 'game art',
      open: () => openWindow('games'),
    }));

  const grid = (list: ImageHit[]) => (
    <div className="ggimgs">
      {list.map((h) => (
        <figure className="ggimg" key={h.key}>
          <button type="button" onClick={h.open} aria-label={`Open ${h.title}`}>
            <img src={h.src} alt={h.title} loading="lazy" />
          </button>
          <figcaption>
            <span className="ggimgt">{h.title}</span>
            <span className="ggimgc">{h.credit}</span>
            <span className="ggadu">lilmnstr.com</span>
          </figcaption>
        </figure>
      ))}
    </div>
  );

  return (
    <div className="ggimgpage">
      <div className="ggsecth">Artwork by Lily &amp; Coolby</div>
      {art.length ? (
        grid(art)
      ) : (
        <p className="ggempty">
          The art gallery is being hung. Lily's and Coolby's artwork will appear here soon.
        </p>
      )}
      <div className="ggsecth">Game art</div>
      {grid(gameArt)}
    </div>
  );
}

/* ---------------------------------------------------------------- groups */

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/** Groups tab: Lily's classes and communities, listed like old discussion groups. */
export function GroupsTab() {
  const { openWindow } = useOs();
  const classes = coursesTaught.filter((c) => c.public);
  const byTopic = new Map<string, typeof classes>();
  for (const c of classes) byTopic.set(c.group, [...(byTopic.get(c.group) ?? []), c]);
  const communities = [
    ...serviceRoles
      .filter((r) => r.public)
      .map((r) => ({ id: r.id, name: r.role, about: r.description ?? r.organization ?? '', when: r.period, win: 'contribution' as WinKey })),
    ...volunteerRoles
      .filter((v) => v.public)
      .map((v) => ({ id: v.id, name: v.organization, about: 'Volunteer', when: v.period, win: 'cv' as WinKey })),
  ];

  return (
    <div className="gggroups">
      <p className="gggintro">
        Lily's classes and communities. Each class is where students meet, ask questions and
        work through labs together.
      </p>
      <div className="ggsecth">Classes</div>
      {[...byTopic].map(([topic, list]) => (
        <div className="gggtopic" key={topic}>
          <div className="gggtopich">{topic}</div>
          {list.map((c) => (
            <div className="gggrow" key={c.id}>
              <button type="button" className="gglink ggtitle small" onClick={() => openWindow('work')}>
                csn.{slug(c.code.split('/')[0])}.{slug(c.title)}
              </button>
              <div className="ggsnip">
                {c.code}: {c.title}
              </div>
              <div className="ggurl">Taught {c.terms}</div>
            </div>
          ))}
        </div>
      ))}
      <div className="ggsecth">Committees &amp; communities</div>
      {communities.map((g) => (
        <div className="gggrow" key={g.id}>
          <button type="button" className="gglink ggtitle small" onClick={() => openWindow(g.win)}>
            {g.name}
          </button>
          {g.about && <div className="ggsnip">{g.about}</div>}
          <div className="ggurl">{g.when}</div>
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------- directory */

const DIRECTORY: Array<{ title: string; items: WinKey[] }> = [
  { title: 'Teaching', items: ['work', 'syllabi', 'students'] },
  { title: 'Artificial Intelligence', items: ['ai', 'apps'] },
  { title: 'Research & Writing', items: ['research', 'pr', 'notepad'] },
  { title: 'Career', items: ['cv', 'prodev', 'contribution', 'services'] },
  { title: 'Games & Fun', items: ['games', 'terminal', 'basketball'] },
  { title: 'About Lily', items: ['about', 'documents', 'contact'] },
];

/** Directory tab: the whole site as an old web-directory category page. */
export function DirectoryTab() {
  const { openWindow } = useOs();
  return (
    <div className="ggdir">
      <div className="ggdirpath">
        <b>Top</b> &gt; <b>Reference</b> &gt; <b>Education</b> &gt; <b>Professor Morningstar</b>
      </div>
      <div className="ggdirgrid">
        {DIRECTORY.map((cat) => (
          <div className="ggdircat" key={cat.title}>
            <div className="ggdirh">
              {cat.title} <span className="gggrey">({cat.items.length})</span>
            </div>
            <ul>
              {cat.items.map((k) => (
                <li key={k}>
                  <button type="button" className="gglink" onClick={() => openWindow(k)}>
                    {WINDOWS[k].dock}
                  </button>
                  <span className="ggdird"> - {WINDOWS[k].title}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <p className="ggdirfoot">
        Help build the largest human-edited directory of Professor Morningstar. Suggest a site:
        just kidding, Lily edits this one herself.
      </p>
    </div>
  );
}
