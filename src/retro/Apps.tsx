import { useMemo, useRef, useState, useEffect } from 'react';
import { Window } from './Window';
import { useOs } from './osState';
import { projects } from '../data/projects';
import type { Project } from '../data/types';

/**
 * The Apps window: a 1998-Mac "Software" catalog (master–detail).
 *   Left  — the catalog index (every public app), filterable by availability.
 *   Right — the selected app as an Apple-Installer-style card: icon, faux
 *           metadata, blurb, technologies, and a bottom-right OPEN button
 *           (the Mac "default button", complete with its ring).
 *
 * Launchable apps (those with a demoUrl in projects.ts) open INSIDE Safari
 * after a quick install-thermometer wink. Apps without a demoUrl read as
 * "Not installed / Coming soon" — no GitHub links anywhere.
 *
 * Owner: add apps by editing src/data/projects.ts. An app becomes launchable
 * the moment it has a `demoUrl`; everything else is handled automatically.
 */

type Avail = 'available' | 'coming';

const apps = projects.filter((p) => p.public);

const BADGE_COLORS = ['var(--green)', 'var(--blue)', 'var(--teal)', 'var(--amber)'];
const BADGE_INK = ['#07160d', '#061225', '#06211c', '#1b1a16'];

function availOf(p: Project): Avail {
  return p.demoUrl ? 'available' : 'coming';
}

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
  if (p.demoUrl) return '1.0';
  if (p.status === 'planned') return '0.1a';
  if (p.status === 'in-development') return '0.9b';
  return '1.0';
}

function statusLabel(p: Project): string {
  if (p.demoUrl) return 'Available';
  switch (p.status) {
    case 'planned':
      return 'Coming soon';
    case 'in-development':
      return 'In development';
    default:
      return 'Not installed';
  }
}

export function AppsWindow() {
  const { openSafari } = useOs();
  const [filter, setFilter] = useState<'all' | Avail>('all');
  const [selId, setSelId] = useState<string>(apps[0]?.id ?? '');
  const [installing, setInstalling] = useState(false);
  const timers = useRef<number[]>([]);

  useEffect(
    () => () => {
      timers.current.forEach((t) => window.clearTimeout(t));
    },
    [],
  );

  const shown = useMemo(
    () => (filter === 'all' ? apps : apps.filter((p) => availOf(p) === filter)),
    [filter],
  );

  // Keep a valid selection when the filter hides the current app.
  const selected = shown.find((p) => p.id === selId) ?? shown[0] ?? apps.find((p) => p.id === selId);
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

  const counts = {
    all: apps.length,
    available: apps.filter((p) => availOf(p) === 'available').length,
    coming: apps.filter((p) => availOf(p) === 'coming').length,
  };

  return (
    <Window winKey="apps" seoTitle="Apps">
      <div className="winbody appbody">
        {/* Catalog index */}
        <div className="appside">
          <div className="appcat" role="tablist" aria-label="Filter software">
            {(['all', 'available', 'coming'] as const).map((f) => (
              <button
                key={f}
                type="button"
                role="tab"
                aria-selected={filter === f}
                className={`appcatbtn${filter === f ? ' sel' : ''}`}
                onClick={() => setFilter(f)}
              >
                {f === 'all' ? 'All' : f === 'available' ? 'Available' : 'Soon'}
                <span className="appcatn">{counts[f]}</span>
              </button>
            ))}
          </div>
          <ul className="applist">
            {shown.map((p) => {
              const i = apps.indexOf(p);
              const avail = availOf(p);
              return (
                <li key={p.id}>
                  <button
                    type="button"
                    className={`approw${selected?.id === p.id ? ' sel' : ''}${
                      avail === 'coming' ? ' dim' : ''
                    }`}
                    onClick={() => pick(p.id)}
                  >
                    <span
                      className="appdot"
                      style={{ background: BADGE_COLORS[i % 4] }}
                      aria-hidden="true"
                    />
                    <span className="appname">{p.title}</span>
                    {avail === 'available' && (
                      <span className="appok" aria-hidden="true">
                        ●
                      </span>
                    )}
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
