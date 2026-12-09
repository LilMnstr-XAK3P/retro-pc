import { describe, expect, it } from 'vitest';
import { movies, youtubeEmbedUrl, youtubeId } from '../lib/youtube';
import { keyForPath } from '../retro/windows.config';

describe('QuickTime / YouTube helpers', () => {
  it('extracts the video id from common YouTube URL shapes', () => {
    expect(youtubeId('https://youtu.be/7h8iM3HTLyY')).toBe('7h8iM3HTLyY');
    expect(youtubeId('https://www.youtube.com/watch?v=P1vFL0_6PJU&t=30')).toBe('P1vFL0_6PJU');
    expect(youtubeId('https://www.youtube.com/embed/P1vFL0_6PJU')).toBe('P1vFL0_6PJU');
    expect(youtubeId('https://www.linkedin.com/pulse/some-article')).toBe('');
    expect(youtubeId(undefined)).toBe('');
  });

  it('embeds through the privacy-enhanced domain', () => {
    expect(youtubeEmbedUrl('7h8iM3HTLyY')).toMatch(/^https:\/\/www\.youtube-nocookie\.com\/embed\/7h8iM3HTLyY\?/);
  });

  it('library holds only YouTube media, and /quicktime is a real window route', () => {
    expect(movies.length).toBeGreaterThan(0);
    expect(movies.every((m) => /^[A-Za-z0-9_-]{11}$/.test(m.id))).toBe(true);
    expect(keyForPath('/quicktime')).toBe('quicktime');
  });
});
