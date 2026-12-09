import { mediaItems } from '../data/media';
import type { MediaItem } from '../data/types';

/** The 11-character video id from any common YouTube URL, or '' if it isn't one. */
export function youtubeId(url: string | undefined): string {
  if (!url) return '';
  const m = url.match(
    /(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/))([A-Za-z0-9_-]{11})/,
  );
  return m ? m[1] : '';
}

/** Privacy-enhanced embed URL (no cookies until the visitor presses play). */
export function youtubeEmbedUrl(id: string): string {
  return `https://www.youtube-nocookie.com/embed/${id}?rel=0&modestbranding=1&playsinline=1`;
}

export interface Movie {
  id: string;
  item: MediaItem;
}

/** Every public media item that is a YouTube video — QuickTime's library. */
export const movies: Movie[] = mediaItems
  .filter((m) => m.public)
  .map((item) => ({ id: youtubeId(item.url), item }))
  .filter((m) => m.id !== '');
