import { useRef, useState, useEffect } from 'react';
import { Window } from './Window';
import { useOs } from './osState';
import { projects } from '../data/projects';
import type { Project } from '../data/types';

/**
 * The Apps window: a 1998-Mac "Software" catalog (master–detail) of web apps
 * that actually RUN in the browser.
 *   Left  — the catalog index.
 *   Right — the selected app as an Apple-Installer-style card: icon, faux
 *           metadata, blurb, technologies, and a bottom-right OPEN button
 *           (the Mac "default button", complete with its ring).
 *
 * OPEN loads the live app as a page inside Safari after a quick
 * install-thermometer wink. Source code lives elsewhere: Computer →
 * Applications lists every GitHub repo.
 *
 * Owner: an app appears here as soon as its entry in src/data/projects.ts has
 * a `demoUrl`.
 */

const apps = projects.filter((p) => p.public && !!p.demoUrl);

const BADGE_COLORS = ['var(--green)', 'var(--blue)', 'var(--teal)', 'var(--amber)'];
const BADGE_INK = ['#07160d', '#061225', '#06211c', '#1b1a16'];

/** Short 2–3 char badge from the app's title (digits kept, else initials). */
function badgeOf(p: Project): string {
  const digits = p.title.match(/\d{2,3}/);
  if (digits) return digits[0];
  const words = p.title.replace(/[^A-Za-z ]/g, '').split(/\s+/).filter(Boolean);
  const letters = words.slice(0, 2).map((w) => w[0]).join('');
  return (letters || p.title.slice(0, 2)).toUpperCase();
}

/** Deterministic, stable faux file size in KB. */
function sizeOf(p: Project): number {
  const n = p.description.length + p.title.length * 3;
  return 120 + (n % 60) * 16;
}

function versionOf(p: Project): string {
  return p.status === 'in-development' ? '0.9b' : '1.0';
}

function statusLabel(p: Project): string {
  return p.status === 'in-development' ? 'Available · beta' : 'Available';
}

export function AppsWindow() {
  const { openSafari } = useOs();
  const [selId, setSelId] = useState<string>(apps[0]?.id ?? '');
  const [installing, setInstalling] = useState(false);
  const timers = useRef<number[]>([]);

  useEffect(
    () => () => {
      timers.current.forEach((t) => window.clearTimeout(t));
    },
    [],
  );

  const shown = apps;
  const selected = apps.find((p) => p.id === selId) ?? apps[0];
  const idx = apps.findIndex((p) => p.id === selected?.id);

  const pick = (id: string) => {
    setInstalling(false);
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
    setSelId(id);
  };

  const open = (p: Project) => {
    if (!p.demoUrl || installing) return;
    setInstalling(true);
    const t = window.setTimeout(() => {
      setInstalling(false);
      openSafari({ title: p.title, url: p.demoUrl, status: 'live' });
    }, 950);
    timers.current.push(t);
  };

  return (
    <Window winKey="apps" seoTitle="Apps">
      <div className="winbody appbody">
        {/* Catalog index */}
        <div className="appside">
          <div className="appcat">
            <span className="appcatbtn sel">
              Web apps<span className="appcatn">{apps.length}</span>
            </span>
          </div>
          <ul className="applist">
            {shown.map((p) => {
              const i = apps.indexOf(p);
              return (
                <li key={p.id}>
                  <button
                    type="button"
                    className={`approw${selected?.id === p.id ? ' sel' : ''}`}
                    onClick={() => pick(p.id)}
                  >
                    <span
                      className="appdot"
                      style={{ background: BADGE_COLORS[i % 4] }}
                      aria-hidden="true"
                    />
                    <span className="appname">{p.title}</span>
                    <span className="appok" aria-hidden="true">
                      ●
                    </span>
                  </button>
                </li>
              );
            })}
            {shown.length === 0 && <li className="appempty">No software in this category yet.</li>}
          </ul>
        </div>

        {/* Detail card */}
        <div className="appmain">
          {selected ? (
            <div className="appcard">
              <div className="apphead">
                <span
                  className="appicon"
                  style={{ background: BADGE_COLORS[idx % 4], color: BADGE_INK[idx % 4] }}
                  aria-hidden="true"
                >
                  {badgeOf(selected)}
                </span>
                <div className="apptitle">
                  <h2 className="px">{selected.title}</h2>
                  <p className="appmeta">
                    Version {versionOf(selected)} · {sizeOf(selected)}K · Kind: Application
                  </p>
                  <p className="appmeta">Requires: Power Macintosh · System 7.5 or later</p>
                </div>
              </div>

              <div className="apprule" />

              <p className="appdesc ui">{selected.description}</p>

              {selected.outcomes && selected.outcomes.length > 0 && (
                <ul className="appout ui">
                  {selected.outcomes.map((o) => (
                    <li key={o}>{o}</li>
                  ))}
                </ul>
              )}

              <div className="apptags">
                {selected.technologies.map((t) => (
                  <span key={t} className="tag">
                    {t}
                  </span>
                ))}
              </div>

              <div className="appfoot">
                {installing ? (
                  <div className="thermo" role="progressbar" aria-label="Opening">
                    <span className="thermofill" />
                    <span className="thermotxt">Opening {selected.title}…</span>
                  </div>
                ) : (
                  <span className={`appstatus${selected.demoUrl ? ' ok' : ''}`}>
                    {statusLabel(selected)}
                  </span>
                )}
                {selected.demoUrl ? (
                  <span className="appring">
                    <button
                      type="button"
                      className="appopen"
                      onClick={() => open(selected)}
                      disabled={installing}
                    >
                      Open
                    </button>
                  </span>
                ) : (
                  <button type="button" className="appopen" disabled aria-disabled="true">
                    Open
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="appblank">Select software to view details.</div>
          )}
        </div>
      </div>
    </Window>
  );
}
