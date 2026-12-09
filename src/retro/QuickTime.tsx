import { Link, useSearchParams } from 'react-router-dom';
import { Window } from './Window';
import { movies, youtubeEmbedUrl } from '../lib/youtube';

/**
 * QuickTime Player: plays YouTube videos inside the desktop, framed like a
 * late-90s QuickTime 4 window. The movie lives in the URL (`/quicktime?v=<id>`),
 * so every video is deep-linkable. Without `?v`, it shows the movie library.
 *
 * Owner: any public media item in src/data/media.ts with a YouTube `url`
 * shows up here (and gets a ▶ play button in Public Relations) automatically.
 */
export function QuickTimeWindow() {
  const [params] = useSearchParams();
  const v = params.get('v') ?? '';
  const movie = movies.find((m) => m.id === v);

  return (
    <Window
      winKey="quicktime"
      seoTitle={movie ? `${movie.item.title} — QuickTime` : 'QuickTime Player'}
      seoDescription={movie?.item.summary}
    >
      <div className="winbody qtbody">
        <div className="qtbar">
          <span className="qtlogo" aria-hidden="true">
            Q
          </span>
          <span className="qttitle">{movie ? movie.item.title : 'QuickTime Player'}</span>
          <Link className="qtback" to="/media">
            ◀ Public Relations
          </Link>
        </div>

        {movie ? (
          <>
            <div className="qtscreen">
              <iframe
                key={movie.id}
                src={youtubeEmbedUrl(movie.id)}
                title={movie.item.title}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                referrerPolicy="strict-origin-when-cross-origin"
              />
            </div>
            <div className="qtinfo ui">
              <p className="qtmeta">
                {movie.item.outlet}
                {movie.item.displayDate ? ` · ${movie.item.displayDate}` : ''}
              </p>
              <p className="qtsum">{movie.item.summary}</p>
              <a href={movie.item.url} target="_blank" rel="noopener noreferrer">
                Watch on YouTube ↗
              </a>
            </div>
          </>
        ) : (
          <div className="qtlib ui">
            {v && <p className="qtmeta">That movie isn't in the library. Pick one below.</p>}
            <p className="qtmeta">Open Movie…</p>
            <ul>
              {movies.map((m) => (
                <li key={m.id}>
                  <Link to={`/quicktime?v=${m.id}`}>
                    <span aria-hidden="true">🎬</span> {m.item.title}
                  </Link>
                  <span className="qtmeta">
                    {' '}
                    — {m.item.outlet}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Window>
  );
}
