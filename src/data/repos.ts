import { repoSnapshot } from './repos.generated';

/** GitHub account whose public repos fill ~/Applications in the Finder. */
export const GITHUB_USER = 'LilMnstR-XAK3P';

/** One public repo, as captured by scripts/fetch-repos.mjs at build time. */
export interface RepoSnapshot {
  name: string;
  description: string;
  language: string;
  htmlUrl: string;
  /** GitHub Pages URL when the repo publishes a site, else ''. */
  pagesUrl: string;
  homepage: string;
  stars: number;
  fork: boolean;
  archived: boolean;
  empty: boolean;
  pushedAt: string;
  topics: string[];
}

/**
 * Repos to leave out of ~/Applications.
 * Owner: add a repo name here to hide it.
 *  - LilMnstR-vs-DeadLine stays secret: it's the Help → Keyboard shortcuts easter egg.
 */
const HIDDEN = new Set<string>(['LilMnstR-vs-DeadLine']);

/** Public repos shown in the Finder (Computer → Applications) and Terminal. */
export const repos: RepoSnapshot[] = repoSnapshot.filter(
  (r) => !r.fork && !r.empty && !HIDDEN.has(r.name),
);
