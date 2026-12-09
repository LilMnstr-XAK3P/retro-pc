import { useEffect, useState } from 'react';
import { GITHUB_USER, repos, type RepoSnapshot } from '../data/repos';

/**
 * A GitHub-style repository page rendered INSIDE the retro Safari window.
 *
 * github.com refuses to be iframed (X-Frame-Options: deny), so instead this
 * page pulls the repo's live details from the public GitHub API — summary,
 * root file list, and the rendered README — and draws them itself. Anything
 * deeper (a file, the commit history) opens the real repo on GitHub in a new tab.
 *
 * Anonymous GitHub API calls are limited to 60/hour per visitor; responses are
 * cached per tab session, and on failure the page falls back to the build-time
 * snapshot plus a "View on GitHub" link.
 */

const API = 'https://api.github.com';

interface RepoMeta {
  description: string;
  language: string;
  stars: number;
  forks: number;
  pushedAt: string;
  topics: string[];
  defaultBranch: string;
  license: string;
}

interface RepoFile {
  name: string;
  type: 'dir' | 'file';
}

interface RepoData {
  meta: RepoMeta | null;
  files: RepoFile[] | null;
  readme: string | null;
}

type State = { status: 'loading' } | { status: 'ready'; data: RepoData } | { status: 'error' };

const cacheKey = (name: string) => `lilmnstr:repo:${name}`;

function readCache(name: string): RepoData | null {
  try {
    const raw = sessionStorage.getItem(cacheKey(name));
    return raw ? (JSON.parse(raw) as RepoData) : null;
  } catch {
    return null;
  }
}

function writeCache(name: string, data: RepoData) {
  try {
    sessionStorage.setItem(cacheKey(name), JSON.stringify(data));
  } catch {
    /* storage unavailable — fine, just no cache */
  }
}

async function getJson<T>(url: string, signal: AbortSignal): Promise<T | null> {
  const res = await fetch(url, { headers: { Accept: 'application/vnd.github+json' }, signal });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(String(res.status));
  return (await res.json()) as T;
}

async function getReadmeHtml(name: string, signal: AbortSignal): Promise<string | null> {
  const res = await fetch(`${API}/repos/${GITHUB_USER}/${name}/readme`, {
    headers: { Accept: 'application/vnd.github.html+json' },
    signal,
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(String(res.status));
  return res.text();
}

async function loadRepo(name: string, signal: AbortSignal): Promise<RepoData> {
  type ApiRepo = {
    description: string | null;
    language: string | null;
    stargazers_count: number;
    forks_count: number;
    pushed_at: string;
    topics?: string[];
    default_branch: string;
    license: { spdx_id?: string; name?: string } | null;
  };
  const [repo, contents, readme] = await Promise.all([
    getJson<ApiRepo>(`${API}/repos/${GITHUB_USER}/${name}`, signal),
    getJson<Array<{ name: string; type: string }>>(
      `${API}/repos/${GITHUB_USER}/${name}/contents`,
      signal,
    ),
    getReadmeHtml(name, signal),
  ]);
  const meta: RepoMeta | null = repo
    ? {
        description: repo.description ?? '',
        language: repo.language ?? '',
        stars: repo.stargazers_count,
        forks: repo.forks_count,
        pushedAt: repo.pushed_at,
        topics: repo.topics ?? [],
        defaultBranch: repo.default_branch,
        license: repo.license?.spdx_id && repo.license.spdx_id !== 'NOASSERTION'
          ? repo.license.spdx_id
          : (repo.license?.name ?? ''),
      }
    : null;
  const files: RepoFile[] | null = Array.isArray(contents)
    ? contents
        .map((c) => ({ name: c.name, type: (c.type === 'dir' ? 'dir' : 'file') as RepoFile['type'] }))
        .sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'dir' ? -1 : 1))
    : null;
  return { meta, files, readme };
}

/**
 * Make GitHub's rendered README safe and self-contained: drop active content,
 * point relative images at raw.githubusercontent.com and relative links at the
 * repo on GitHub, and open every link in a new tab.
 */
function cleanReadme(html: string, name: string, branch: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc
    .querySelectorAll('script, iframe, object, embed, style, link, meta, form, base')
    .forEach((el) => el.remove());
  const rawBase = `https://raw.githubusercontent.com/${GITHUB_USER}/${name}/${branch}/`;
  const blobBase = `https://github.com/${GITHUB_USER}/${name}/blob/${branch}/`;
  const isAbs = (u: string) => /^(https?:|data:|mailto:|#)/i.test(u);
  doc.querySelectorAll('*').forEach((el) => {
    for (const attr of Array.from(el.attributes)) {
      const n = attr.name.toLowerCase();
      if (n.startsWith('on')) el.removeAttribute(attr.name);
      else if ((n === 'href' || n === 'src') && /^\s*javascript:/i.test(attr.value)) {
        el.removeAttribute(attr.name);
      }
    }
  });
  doc.querySelectorAll('img').forEach((img) => {
    const src = img.getAttribute('src') ?? '';
    if (src && !isAbs(src)) img.setAttribute('src', rawBase + src.replace(/^\.?\//, ''));
    img.setAttribute('loading', 'lazy');
  });
  doc.querySelectorAll('a[href]').forEach((a) => {
    const href = a.getAttribute('href') ?? '';
    if (href.startsWith('#')) return;
    if (!isAbs(href)) a.setAttribute('href', blobBase + href.replace(/^\.?\//, ''));
    a.setAttribute('target', '_blank');
    a.setAttribute('rel', 'noopener noreferrer');
  });
  return doc.body.innerHTML;
}

function fmtDate(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ''
    : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function RepoPage({ name }: { name: string }) {
  const snap: RepoSnapshot | undefined = repos.find((r) => r.name === name);
  const [state, setState] = useState<State>(() => {
    const cached = readCache(name);
    return cached ? { status: 'ready', data: cached } : { status: 'loading' };
  });

  useEffect(() => {
    const cached = readCache(name);
    if (cached) {
      setState({ status: 'ready', data: cached });
      return;
    }
    setState({ status: 'loading' });
    const ctrl = new AbortController();
    loadRepo(name, ctrl.signal)
      .then((data) => {
        writeCache(name, data);
        setState({ status: 'ready', data });
      })
      .catch((err: unknown) => {
        if ((err as { name?: string })?.name !== 'AbortError') setState({ status: 'error' });
      });
    return () => ctrl.abort();
  }, [name]);

  const data = state.status === 'ready' ? state.data : null;
  const meta = data?.meta;
  const repoUrl = snap?.htmlUrl ?? `https://github.com/${GITHUB_USER}/${name}`;
  const description = meta?.description || snap?.description || '';
  const language = meta?.language || snap?.language || '';
  const topics = meta?.topics ?? snap?.topics ?? [];
  const pushedAt = meta?.pushedAt || snap?.pushedAt || '';
  const branch = meta?.defaultBranch || 'HEAD';

  return (
    <div className="ghpage">
      <div className="ghtop">
        <span className="ghcat" aria-hidden="true">
          🐙
        </span>
        <span className="ghcrumb">
          <a href={`https://github.com/${GITHUB_USER}`} target="_blank" rel="noopener noreferrer">
            {GITHUB_USER}
          </a>{' '}
          / <b>{name}</b>
        </span>
        <span className="ghpill">Public</span>
        <a className="ghbtn" href={repoUrl} target="_blank" rel="noopener noreferrer">
          View on GitHub ↗
        </a>
      </div>

      {description && <p className="ghdesc">{description}</p>}
      {topics.length > 0 && (
        <div className="ghtopics">
          {topics.map((t) => (
            <span key={t} className="ghtopic">
              {t}
            </span>
          ))}
        </div>
      )}
      <div className="ghstats">
        {language && <span>● {language}</span>}
        {meta && <span>★ {meta.stars}</span>}
        {meta && <span>⑂ {meta.forks}</span>}
        {meta?.license && <span>⚖ {meta.license}</span>}
        {pushedAt && <span>Updated {fmtDate(pushedAt)}</span>}
      </div>

      {state.status === 'loading' && <p className="ghmsg">Loading repository…</p>}
      {state.status === 'error' && (
        <p className="ghmsg">
          GitHub isn't answering right now (it limits how often a visitor can look). You can still{' '}
          <a href={repoUrl} target="_blank" rel="noopener noreferrer">
            open {name} on GitHub
          </a>
          .
        </p>
      )}

      {data?.files && data.files.length > 0 && (
        <div className="ghbox">
          <div className="ghboxh">
            <span>Files</span>
            <span className="ghmuted">{branch !== 'HEAD' ? branch : ''}</span>
          </div>
          <ul className="ghfiles">
            {data.files.map((f) => (
              <li key={f.name}>
                <span aria-hidden="true">{f.type === 'dir' ? '📁' : '📄'}</span>
                <a
                  href={`${repoUrl}/${f.type === 'dir' ? 'tree' : 'blob'}/${branch}/${encodeURIComponent(f.name)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {f.name}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}

      {data && (
        <div className="ghbox">
          <div className="ghboxh">
            <span>README</span>
          </div>
          {data.readme ? (
            <div
              className="ghreadme"
              // Rendered + sanitized by GitHub, then cleaned again in cleanReadme().
              dangerouslySetInnerHTML={{ __html: cleanReadme(data.readme, name, branch) }}
            />
          ) : (
            <p className="ghmsg">This repository doesn't have a README yet.</p>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * The GitHub profile page inside Safari: every public repo from the build-time
 * snapshot (no API call), each opening its in-Safari repo page.
 */
export function GitHubProfilePage({ onOpenRepo }: { onOpenRepo: (name: string) => void }) {
  return (
    <div className="ghpage">
      <div className="ghtop">
        <span className="ghcat" aria-hidden="true">
          🐙
        </span>
        <span className="ghcrumb">
          <b>{GITHUB_USER}</b>
        </span>
        <span className="ghpill">{repos.length} public repositories</span>
      </div>
      <p className="ghdesc">
        Course labs, teaching apps, games, and the code behind this website.
      </p>
      <div className="ghbox">
        <div className="ghboxh">
          <span>Repositories</span>
          <span className="ghmuted">recently updated first</span>
        </div>
        <ul className="ghfiles ghrepos">
          {repos.map((r) => (
            <li key={r.name}>
              <span aria-hidden="true">📦</span>
              <div style={{ minWidth: 0 }}>
                <button type="button" className="ghrepolink" onClick={() => onOpenRepo(r.name)}>
                  {r.name}
                </button>
                {r.description && <div className="ghrepodesc">{r.description}</div>}
                <div className="ghrepometa">
                  {r.language && <span>● {r.language}</span>}
                  {r.pushedAt && <span>Updated {fmtDate(r.pushedAt)}</span>}
                </div>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
