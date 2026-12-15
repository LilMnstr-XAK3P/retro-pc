import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { useSearchParams } from 'react-router-dom';
import { Window } from './Window';
import { games } from '../data/games';
import type { GameEntry } from '../data/types';

/** Game Center (desktop Games icon, /games): games Lily and her son made.
 *  Play opens the game over the whole screen (and real browser full screen
 *  where allowed), so nobody has to scroll. /games?play=<id> links straight
 *  into a game. Add games in src/data/games.ts. */
const list = games.filter((g) => g.public);

export function GameCenterWindow() {
  const [params, setParams] = useSearchParams();
  const playing = list.find((g) => g.id === params.get('play') && g.status === 'live') ?? null;

  const play = (g: GameEntry) => {
    // Ask for real full screen inside the click; the overlay covers the page either way.
    document.documentElement.requestFullscreen?.().catch(() => {});
    setParams({ play: g.id });
  };
  const exit = useCallback(() => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    setParams({}, { replace: true });
  }, [setParams]);

  return (
    <Window winKey="games" seoTitle="Game Center" seoDescription="Browser games made by Lily Morningstar and her son. Play full screen.">
      <div className="winbody gamecenter">
        <header className="gchead">
          <h1 className="px">Game Center</h1>
          <p className="ui">Homemade games by Lily &amp; son. Press Play: it opens full screen.</p>
        </header>
        <ul className="gcgrid">
          {list.map((g) => (
            <li key={g.id} className="gccard">
              <div className="gccover" style={{ background: g.color ?? 'var(--teal)' }} aria-hidden="true">
                {g.cover ? (
                  <img
                    src={import.meta.env.BASE_URL + g.cover}
                    alt=""
                    loading="lazy"
                    style={{ objectFit: g.coverFit ?? 'cover', objectPosition: g.coverFocus }}
                  />
                ) : (
                  <span>{g.glyph ?? g.title.charAt(0)}</span>
                )}
              </div>
              <div className="gcinfo">
                <h2>{g.title}</h2>
                {g.madeBy && <p className="gcby ui">by {g.madeBy}</p>}
                <p className="gcdesc ui">{g.description}</p>
                {g.controls && <p className="gcmeta ui">{g.controls}</p>}
                {g.needsKeyboard && <p className="gcmeta gckb ui">Needs a keyboard: best on a computer.</p>}
                {g.status === 'live' ? (
                  <button type="button" className="btn" onClick={() => play(g)} aria-label={`Play ${g.title}`}>
                    ▶ Play
                  </button>
                ) : (
                  <span className="gcsoon ui">Coming soon</span>
                )}
              </div>
            </li>
          ))}
        </ul>
      </div>
      {playing && <GamePlayer game={playing} onExit={exit} />}
    </Window>
  );
}

function GamePlayer({ game, onExit }: { game: GameEntry; onExit: () => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  const onKey = (e: KeyboardEvent) => {
    // Keep Escape from also closing the Game Center window behind the game.
    e.stopPropagation();
    if (e.key === 'Escape') onExit();
  };

  const fullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else document.documentElement.requestFullscreen?.().catch(() => {});
  };

  return createPortal(
    <div className="gameplayer" role="dialog" aria-modal="true" aria-label={`Playing ${game.title}`} onKeyDown={onKey}>
      <div className="gpbar">
        <span className="gptitle">{game.title}</span>
        {document.fullscreenEnabled && (
          <button type="button" onClick={fullscreen} aria-label="Toggle full screen">
            ⛶
          </button>
        )}
        <button type="button" onClick={onExit} aria-label="Exit game">
          ✕ Exit
        </button>
      </div>
      {loading && <div className="gploading">Loading {game.title}…</div>}
      <iframe
        ref={frame}
        src={game.url}
        title={game.title}
        allow="fullscreen; autoplay; gamepad; clipboard-write"
        allowFullScreen
        onLoad={() => {
          setLoading(false);
          frame.current?.focus();
        }}
      />
    </div>,
    document.body,
  );
}
