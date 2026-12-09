/**
 * Site-wide configuration. Edit this file to change the deployed URL,
 * navigation, or global metadata.
 */
export const siteConfig = {
  /** Canonical production URL. Also update public/sitemap.xml and
   *  public/robots.txt if this changes. */
  siteUrl: 'https://lilmnstr.com',
  repoUrl: 'https://github.com/LilMnstR-XAK3P/retro-pc',
  siteName: 'Professor Lily Morningstar',
  defaultDescription:
    'Professional academic portfolio of Professor Lily Morningstar — Lead Cybersecurity Faculty at the College of Southern Nevada, specializing in cybersecurity education, Linux, digital forensics, AI integration, and curriculum innovation.',
  nav: [
    { label: 'Home', path: '/' },
    { label: 'About', path: '/about' },
    { label: 'Curriculum & Teaching', path: '/teaching' },
    { label: 'AI Leadership', path: '/ai-leadership' },
    { label: 'Research', path: '/research' },
    { label: 'Contributions', path: '/contributions' },
    { label: 'Professional Development', path: '/professional-development' },
    { label: 'Student Success', path: '/student-success' },
    { label: 'Public Relations', path: '/media' },
    { label: 'CV', path: '/cv' },
    { label: 'Contact', path: '/contact' },
  ],
  /** Year the site was first published; the copyright line shows
   *  "© 2026" now and "© 2026–<this year>" in later years. */
  copyrightSince: 2026,
  cvFiles: {
    pdf: 'documents/Lily-Morningstar-CV.pdf',
  },
} as const;

/** "© 2026 Lily Morningstar. All rights reserved." (a year range in later years). */
export function copyrightLine(now: Date = new Date()): string {
  const since = siteConfig.copyrightSince;
  const year = now.getFullYear();
  const years = year > since ? `${since}–${year}` : `${since}`;
  return `© ${years} Lily Morningstar. All rights reserved.`;
}

/** The full notice: copyright line plus the no-reuse sentence. */
export function copyrightNotice(now: Date = new Date()): string {
  return `${copyrightLine(now)} Design, code and content may not be copied or reused without written permission.`;
}
