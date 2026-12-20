/**
 * Documents › Pictures — Lily's art & craft photos.
 *
 * To add a photo:
 *   1. Put the image in public/documents/pictures/ (JPG/PNG/WebP; ~1600px on
 *      the long side keeps it sharp but light).
 *   2. Add an entry below. `file` is relative to the site base.
 *
 * Example:
 *   {
 *     file: 'documents/pictures/crochet-dragon.jpg',
 *     title: 'Crochet dragon',
 *     caption: 'Amigurumi dragon, worsted-weight yarn, about 30 cm.',
 *     date: '2026-11',
 *     by: 'Lily',          // or 'Coolby'
 *     public: true,
 *   },
 */
export interface Picture {
  /** Path relative to the site base, e.g. 'documents/pictures/x.jpg'. */
  file: string;
  title: string;
  caption?: string;
  /** YYYY or YYYY-MM, shown in the listing. */
  date?: string;
  /** Who made it, e.g. 'Lily' or 'Coolby' (shown in Safari's Googol Images). */
  by?: string;
  public: boolean;
}

export const pictures: Picture[] = [];

/** Optional link shown in the Pictures folder (e.g. a Pinterest board). '' hides it. */
export const picturesBoardUrl = '' as string;

export const publicPictures = (): Picture[] => pictures.filter((p) => p.public);
