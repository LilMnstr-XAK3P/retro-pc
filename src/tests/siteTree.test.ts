import { describe, expect, it } from 'vitest';
import {
  homeTree,
  safariBookmarks,
  featuredBookmarks,
  isAllowedUrl,
  terminalTree,
  nodeAction,
  PORTFOLIO_ROUTE,
  type TreeNode,
} from '../retro/siteTree';

const childNamed = (node: TreeNode, name: string) =>
  (node.children ?? []).find((c) => c.name === name)!;

describe('site tree (Finder / Terminal / Safari share one model)', () => {
  it('home (~) has the Mac folders', () => {
    const names = (homeTree.children ?? []).map((n) => n.name);
    expect(names).toEqual(expect.arrayContaining(['Applications', 'Games', 'Documents', 'Sites']));
  });

  it('Sites contains the portfolio, whose children are section windows', () => {
    const portfolio = childNamed(childNamed(homeTree, 'Sites'), 'lilmnstr.com');
    expect(portfolio.kind).toBe('portfolio');
    expect(portfolio.route).toBe(PORTFOLIO_ROUTE);
    expect((portfolio.children ?? []).length).toBeGreaterThan(5);
    expect((portfolio.children ?? []).every((c) => c.kind === 'section' && !!c.winKey)).toBe(true);
  });

  it('nodeAction routes sections to windows and apps/games to Safari', () => {
    const portfolio = childNamed(childNamed(homeTree, 'Sites'), 'lilmnstr.com');
    expect(nodeAction(portfolio.children![0]).kind).toBe('window');

    const apps = childNamed(homeTree, 'Applications');
    if ((apps.children ?? []).length) {
      expect(nodeAction(apps.children![0]).kind).toBe('safari');
    }
    const games = childNamed(homeTree, 'Games');
    if ((games.children ?? []).length) {
      expect(nodeAction(games.children![0]).kind).toBe('safari');
    }
  });

  it('Applications lists GitHub repos that open as repo pages, minus hidden ones', () => {
    const apps = childNamed(homeTree, 'Applications');
    const kids = apps.children ?? [];
    expect(kids.length).toBeGreaterThan(0);
    expect(kids.every((c) => c.kind === 'repo' && !!c.repo)).toBe(true);
    expect(kids.some((c) => c.name === 'LilMnstR-vs-DeadLine')).toBe(false);
    const action = nodeAction(kids[0]);
    expect(action).toMatchObject({ kind: 'safari', repo: kids[0].repo });
  });

  it('Safari pins CourseCraft, CourseCraft for Claude, coursecraft.courses, Book a Meeting, GitHub, the CSN Cyber Center, then AI Today on top', () => {
    expect(featuredBookmarks.map((b) => b.title)).toEqual([
      'CourseCraft',
      'CourseCraft for Claude',
      'coursecraft.courses',
      'Book a Meeting — LilMnstR',
      'GitHub — LilMnstR-XAK3P',
      'CSN Cyber Security Center',
      'AI Today — News',
    ]);
    expect(safariBookmarks.slice(0, featuredBookmarks.length)).toEqual(featuredBookmarks);
    expect(isAllowedUrl('https://www.coursecraft.build/')).toBe(true);
    expect(isAllowedUrl('https://lilmnstr-xak3p.github.io/ai-today/')).toBe(true);
    // The public booking app (embed mode) loads in Safari.
    expect(isAllowedUrl('https://book.lilmnstr.com/?embed=1')).toBe(true);
  });

  it('Safari app bookmarks are only runnable web apps', () => {
    const apps = safariBookmarks.filter((b) => b.kind === 'app');
    expect(apps.length).toBeGreaterThan(0);
    expect(apps.every((b) => b.status === 'live' && /^https:\/\//.test(b.url ?? ''))).toBe(true);
  });

  it('Safari allowlist includes the portfolio and rejects outside URLs', () => {
    expect(safariBookmarks.some((b) => b.kind === 'portfolio')).toBe(true);
    expect(isAllowedUrl(PORTFOLIO_ROUTE + '/teaching')).toBe(true);
    expect(isAllowedUrl('https://evil.example.com/phish')).toBe(false);
    expect(isAllowedUrl('')).toBe(false);
  });

  it('terminalTree serializes folders with children and actions on openable nodes', () => {
    const t = terminalTree();
    expect((t.children ?? []).some((c) => c.name === 'Applications')).toBe(true);
    const sites = (t.children ?? []).find((c) => c.name === 'Sites')!;
    const portfolio = sites.children![0];
    expect(portfolio.action).toBeTruthy();
    expect(portfolio.action!.kind).toBe('safari');
  });
});
