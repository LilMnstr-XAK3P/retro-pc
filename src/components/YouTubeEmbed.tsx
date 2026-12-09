import { youtubeEmbedUrl } from '../lib/youtube';

/**
 * A YouTube player that keeps visitors on this site.
 *
 * The iframe is sandboxed WITHOUT `allow-popups` and `allow-top-navigation`, so
 * the player's own links (video title, channel, YouTube logo, "Watch on
 * YouTube") can't open a new tab or navigate away. Playback, fullscreen, and
 * picture-in-picture still work.
 */
export function YouTubeEmbed({
  id,
  title,
  className,
}: {
  id: string;
  title: string;
  className?: string;
}) {
  return (
    <iframe
      key={id}
      className={className}
      src={youtubeEmbedUrl(id)}
      title={title}
      sandbox="allow-scripts allow-same-origin allow-presentation"
      allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; fullscreen"
      referrerPolicy="strict-origin-when-cross-origin"
    />
  );
}
