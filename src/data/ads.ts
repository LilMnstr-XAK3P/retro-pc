/**
 * "Sponsored Links" shown on the right of the Safari search page (the Googol
 * results page), styled like 2000s text ads. They rotate on their own and the
 * ones whose keywords match the search go first.
 *
 * HOW TO ADD AN AD (owner):
 *   1. Copy one block below and give it a new `id`.
 *   2. Keep the old AdWords limits (a test checks them):
 *        title ≤ 25 characters, line1 and line2 ≤ 35 each, displayUrl ≤ 35.
 *   3. Pick where a click goes:
 *        open: { window: 'services' }            → a desktop window
 *        open: { safari: 'https://…', title: '…' } → inside the Safari window
 *                                                 (only sites Safari allows)
 *        open: { href: 'https://…' }              → a new browser tab
 *                                                 (use this for friends' sites)
 *   4. `pinned: true` keeps an ad at the top of the column at all times (in the
 *      order below); the rest take turns underneath.
 *   5. `keywords` are lowercase words that move the ad to the top when someone
 *      searches for them.
 *
 * Friends & family ads: set `sponsor: 'friends'` or 'family'. Ask before
 * listing anyone, and never use someone's real name if they go by a handle.
 */
import { profile } from './profile';

export type AdOpen =
  | { window: 'services' | 'games' | 'contact' | 'apps' }
  | { safari: string; title: string }
  | { href: string };

export interface Ad {
  id: string;
  title: string;
  line1: string;
  line2: string;
  displayUrl: string;
  open: AdOpen;
  keywords: string[];
  sponsor: 'lily' | 'family' | 'friends';
  /** Always shown, at the top of the column, in this file's order. */
  pinned?: boolean;
}

export const AD_LIMITS = { title: 25, line: 35, url: 35 } as const;

export const ads: Ad[] = [
  // ---- Pinned at the top, in this order ----
  {
    id: 'heilman-tech',
    title: 'Heilman Tech',
    line1: 'Wi-Fi, computers & practical AI.',
    line2: 'On-site help in Las Vegas.',
    displayUrl: 'heilmantech.com',
    open: { href: 'https://heilmantech.com/' },
    keywords: ['tech', 'support', 'wifi', 'computer', 'help', 'las', 'vegas', 'printer', 'ai'],
    sponsor: 'friends',
    pinned: true,
  },
  {
    id: 'coursecraft',
    title: 'CourseCraft',
    line1: 'Build a whole course with AI.',
    line2: 'Outcomes, rubrics, activities.',
    displayUrl: 'www.coursecraft.build',
    open: { safari: 'https://www.coursecraft.build/', title: 'CourseCraft' },
    keywords: ['coursecraft', 'course', 'ai', 'builder', 'syllabus', 'rubric'],
    sponsor: 'lily',
    pinned: true,
  },
  {
    id: 'shellwood',
    title: 'Learn Linux in 3D',
    line1: 'Shellwood: quests solved at the',
    line2: 'terminal. By Lily & Coolby.',
    displayUrl: 'shellwood.fyi',
    open: { href: 'https://shellwood.fyi/' },
    keywords: ['linux', 'shellwood', 'terminal', 'game', '3d', 'bash', 'coolby'],
    sponsor: 'family',
    pinned: true,
  },

  // ---- Lily's business (take turns) ----
  {
    id: 'ai-essentials',
    title: 'AI Workshops for Faculty',
    line1: 'Hands-on, practical and fun.',
    line2: 'Virtual or on-site. Book today!',
    displayUrl: 'lilmnstr.com/services',
    open: { window: 'services' },
    keywords: ['ai', 'workshop', 'faculty', 'training', 'teaching'],
    sponsor: 'lily',
  },
  {
    id: 'scorm-studio',
    title: 'SCORM Modules, Fast',
    line1: 'Idea to interactive SCORM module',
    line2: 'in one session. No coding needed.',
    displayUrl: 'lilmnstr.com/services',
    open: { window: 'services' },
    keywords: ['scorm', 'lms', 'canvas', 'module', 'elearning', 'course'],
    sponsor: 'lily',
  },
  {
    id: 'course-design-lab',
    title: 'Redesign Your Course',
    line1: 'Rebuild a course with AI in a',
    line2: '4-6 week cohort. Limited seats.',
    displayUrl: 'lilmnstr.com/services',
    open: { window: 'services' },
    keywords: ['course', 'design', 'redesign', 'ai', 'cohort', 'faculty'],
    sponsor: 'lily',
  },
  {
    id: 'speaking',
    title: 'Keynote Speaker on AI',
    line1: 'AI, cybersecurity & game-based',
    line2: 'learning. Invite Lily to speak.',
    displayUrl: 'lilmnstr.com/services',
    open: { window: 'services' },
    keywords: ['speaker', 'keynote', 'conference', 'ai', 'cyber', 'cybersecurity'],
    sponsor: 'lily',
  },
  {
    id: 'book',
    title: 'Talk to Lily Today',
    line1: 'Free 15-minute services chat.',
    line2: 'Pick a time that works for you.',
    displayUrl: 'book.lilmnstr.com',
    open: { safari: profile.personalBookingEmbedUrl, title: 'Book a Meeting — LilMnstR' },
    keywords: ['book', 'meeting', 'call', 'contact', 'lily', 'consulting'],
    sponsor: 'lily',
  },

  {
    id: 'ai-ready',
    title: 'AI Course for Educators',
    line1: 'Mission: AI Ready. Free and fun,',
    line2: 'play it in your browser today.',
    displayUrl: 'lilmnstr-xak3p.github.io',
    open: {
      safari: 'https://lilmnstr-xak3p.github.io/ai-ready-ecourseware/courseware/index.html',
      title: 'Mission: AI Ready',
    },
    keywords: ['ai', 'course', 'free', 'teacher', 'educator', 'mission', 'literacy'],
    sponsor: 'lily',
  },

  // ---- Family ----
  {
    id: 'bellis-quest',
    title: "Play Belli's Quest",
    line1: 'Nine sky courses, one Demon Bell.',
    line2: 'A free platformer by Coolby.',
    displayUrl: 'lilmnstr.com/games',
    open: { window: 'games' },
    keywords: ['game', 'games', 'platformer', 'belli', 'coolby', 'play', 'kids'],
    sponsor: 'family',
  },

  // ---- Friends ----
  // {
  //   id: 'friend-bakery',
  //   title: "Maria's Bakery",
  //   line1: 'Fresh bread every morning.',
  //   line2: 'Order online for pickup.',
  //   displayUrl: 'www.example.com',
  //   open: { href: 'https://www.example.com/' },
  //   keywords: ['bakery', 'bread', 'cake'],
  //   sponsor: 'friends',
  // },
];

/** Shown at the bottom of the column, like "See your message here...". */
export const advertiseAd = {
  text: 'See your message here...',
  open: { safari: profile.personalBookingEmbedUrl, title: 'Book a Meeting — LilMnstR' } as AdOpen,
};

/**
 * The ads to show: pinned ads first (always), then the ones matching the
 * search, then the rest in a rotation starting at `offset`. Returns at most
 * `count`, never repeating.
 */
export function pickAds(query: string, offset: number, count: number, list: Ad[] = ads): Ad[] {
  const pinned = list.filter((a) => a.pinned);
  const pool = list.filter((a) => !a.pinned);
  const words = query.toLowerCase().split(/\W+/).filter((w) => w.length > 1);
  const hits = (a: Ad) =>
    words.filter((w) => a.keywords.some((k) => k.startsWith(w) || w.startsWith(k))).length;
  const matched = words.length
    ? pool.filter((a) => hits(a) > 0).sort((a, b) => hits(b) - hits(a))
    : [];
  const rest = pool.filter((a) => !matched.includes(a));
  const n = rest.length;
  const rotated = n ? rest.map((_, i) => rest[(i + (offset % n) + n) % n]) : [];
  return [...pinned, ...matched, ...rotated].slice(0, count);
}
