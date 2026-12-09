import { useState } from 'react';
import { Window } from './Window';
import { useOs } from './osState';
import { education } from '../data/education';
import { professionalDevelopment } from '../data/professionalDevelopment';
import { profile } from '../data/profile';
import type { EducationEntry, ProfessionalActivity } from '../data/types';
import { syllabiByTerm, type Syllabus } from '../data/syllabi';
import { publicPictures, picturesBoardUrl, type Picture } from '../data/pictures';

/**
 * The Documents window: a realistic folder/file listing.
 *   Documents/ → Certificates, Diplomas, Pictures, Syllabi folders.
 *   Certificates/ → one file per certificate (24).
 *   Diplomas/ → one file per degree.
 *   Pictures/ → art & craft photos (src/data/pictures.ts).
 *   Syllabi/ → course syllabi by semester (src/data/syllabi.ts), opened in Safari.
 * Opening a file shows a 16-bit credential "keepsake" generated from the data —
 * never a scan of a real document. Every view has a Back button.
 */

type DegreeKind = 'conferred' | 'candidate' | 'record';
type View =
  | { k: 'root' }
  | { k: 'certs' }
  | { k: 'diplomas' }
  | { k: 'pictures' }
  | { k: 'syllabi' }
  | { k: 'diploma'; e: EducationEntry }
  | { k: 'cert'; c: ProfessionalActivity }
  | { k: 'picture'; p: Picture };

const BASE = import.meta.env.BASE_URL;

const NAME = (profile.name ?? 'Lily Morningstar').replace(/^Professor\s+/i, '');
const diplomas = education.filter((e) => e.public && e.id !== 'unlv-edd');
const certificates = professionalDevelopment.filter((a) => a.certificate && a.public);

function kindOf(e: EducationEntry): DegreeKind {
  if (e.id === 'unlv-edd') return 'record';
  if (e.status && /progress|candidate/i.test(e.status)) return 'candidate';
  if (e.year) return 'conferred';
  return 'record';
}

function fileName(e: EducationEntry): string {
  switch (e.id) {
    case 'unlv-phd':
      return 'Ph.D., Curriculum & Instruction.pdf';
    case 'utica-ms':
      return 'M.S., Cybersecurity & Digital Forensics.pdf';
    default:
      return e.degree + '.pdf';
  }
}

function Seal() {
  return (
    <svg className="dipseal" viewBox="0 0 64 72" width="64" height="72" aria-hidden="true">
      <polygon
        points="24,44 24,70 32,62 40,70 40,44"
        fill="#9a2d2d"
        stroke="#5c1414"
        strokeWidth="2"
      />
      <circle cx="32" cy="30" r="24" fill="#c9962f" stroke="#7a4e10" strokeWidth="3" />
      <circle cx="32" cy="30" r="17" fill="none" stroke="#7a4e10" strokeWidth="2" />
      <polygon
        points="32,16 35,26 46,26 37,32 40,43 32,36 24,43 27,32 18,26 29,26"
        fill="#fff3d0"
        stroke="#7a4e10"
        strokeWidth="1"
      />
    </svg>
  );
}

/** Shared parchment card used for both diplomas and certificates. */
function Card({
  backLabel,
  onBack,
  inst,
  lead,
  degree,
  sub,
  note,
  foot,
  sigs,
}: {
  backLabel: string;
  onBack: () => void;
  inst: string;
  lead: string;
  degree: string;
  sub?: string;
  note?: string;
  foot: string;
  sigs: [string, string];
}) {
  return (
    <div className="dipview">
      <div className="diptop">
        <button type="button" className="btn" onClick={onBack}>
          ◂ {backLabel}
        </button>
        <span className="diphint">a 16-bit keepsake — not the original document</span>
      </div>
      <div className="dipscroll">
        <div className="diploma">
          <div className="dipframe">
            <div className="dipinst">{inst}</div>
            <div className="dipsub">this certifies that</div>
            <div className="dipname">{NAME}</div>
            <div className="dipsub">{lead}</div>
            <div className="dipdegree">{degree}</div>
            {sub && <div className="dipspec">{sub}</div>}
            {note && <div className="dipnote">{note}</div>}
            <Seal />
            <div className="dipfoot">{foot}</div>
            <div className="dipsigs">
              <span>{sigs[0]}</span>
              <span>{sigs[1]}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Diploma({ e, onBack }: { e: EducationEntry; onBack: () => void }) {
  const kind = kindOf(e);
  const lead =
    kind === 'candidate' ? 'is a doctoral candidate in' : 'has been awarded the degree of';
  let foot: string;
  if (kind === 'candidate') {
    const credits = e.notes?.find((n) => /credit/i.test(n));
    foot = [e.expected?.replace('Expected graduation: ', 'Expected: '), credits]
      .filter(Boolean)
      .join('  ·  ');
  } else {
    foot = e.year ? `Conferred in the year ${e.year}` : (e.status ?? '');
  }
  const sub = [e.specialization, e.capstone ? `Capstone: ${e.capstone}` : '']
    .filter(Boolean)
    .join('  ·  ');
  return (
    <Card
      backLabel="Diplomas"
      onBack={onBack}
      inst={e.institution}
      lead={lead}
      degree={e.degree}
      sub={sub || undefined}
      note={
        kind === 'candidate'
          ? 'includes 27 Ed.D. credits transferred into the program (2025)'
          : undefined
      }
      foot={foot}
      sigs={['Registrar', 'Dean']}
    />
  );
}

function Certificate({ c, onBack }: { c: ProfessionalActivity; onBack: () => void }) {
  const foot = [c.displayDate, c.hours ? `${c.hours} hours` : ''].filter(Boolean).join('  ·  ');
  return (
    <Card
      backLabel="Certificates"
      onBack={onBack}
      inst={c.provider ?? c.organization ?? 'Professional Development'}
      lead="has successfully completed"
      degree={c.title}
      sub={c.category}
      foot={foot || 'Certificate of completion'}
      sigs={['Issued by', c.provider ?? '—']}
    />
  );
}

export function DocumentsWindow() {
  const { openWindow, openSafari } = useOs();
  const [view, setView] = useState<View>({ k: 'root' });
  const syllabusGroups = syllabiByTerm();
  const syllabusCount = syllabusGroups.reduce((n, g) => n + g.items.length, 0);
  const pics = publicPictures();

  if (view.k === 'diploma') {
    return (
      <Window winKey="documents" seoTitle="Documents">
        <div className="winbody docbody">
          <Diploma e={view.e} onBack={() => setView({ k: 'diplomas' })} />
        </div>
      </Window>
    );
  }
  if (view.k === 'cert') {
    return (
      <Window winKey="documents" seoTitle="Documents">
        <div className="winbody docbody">
          <Certificate c={view.c} onBack={() => setView({ k: 'certs' })} />
        </div>
      </Window>
    );
  }

  if (view.k === 'certs') {
    return (
      <Window winKey="documents" seoTitle="Documents">
        <div className="winbody docbody">
          <div className="docpathbar">
            <button type="button" className="btn" onClick={() => setView({ k: 'root' })}>
              ◂ Documents
            </button>
            <span className="docpathtxt">Documents › Certificates</span>
          </div>
          <ul className="doclist">
            {certificates.map((c) => (
              <li key={c.id}>
                <button type="button" className="docrow" onClick={() => setView({ k: 'cert', c })}>
                  <span className="docico" aria-hidden="true">
                    📄
                  </span>
                  <span className="docname">{c.title}.pdf</span>
                  <span className="docmeta">
                    {c.provider}
                    {c.displayDate ? ` · ${c.displayDate}` : ''}
                  </span>
                  <span className="dockind">Certificate</span>
                </button>
              </li>
            ))}
          </ul>
          <div className="dochint">
            24 certificates · 336 verified hours.{' '}
            <button type="button" className="doclink" onClick={() => openWindow('prodev')}>
              See the full professional-development record ▸
            </button>
          </div>
        </div>
      </Window>
    );
  }

  if (view.k === 'picture') {
    const p = view.p;
    return (
      <Window winKey="documents" seoTitle="Documents">
        <div className="winbody docbody">
          <PathBar
            label="Pictures"
            path={`Documents › Pictures › ${p.title}`}
            onBack={() => setView({ k: 'pictures' })}
          />
          <div className="picview">
            <img src={BASE + p.file} alt={p.title} />
            <div className="piccap">
              <b>{p.title}</b>
              {p.date ? ` · ${p.date}` : ''}
              {p.caption ? <div>{p.caption}</div> : null}
            </div>
          </div>
        </div>
      </Window>
    );
  }

  if (view.k === 'diplomas') {
    return (
      <Window winKey="documents" seoTitle="Documents">
        <div className="winbody docbody">
          <PathBar
            label="Documents"
            path="Documents › Diplomas"
            onBack={() => setView({ k: 'root' })}
          />
          <ul className="doclist">
            {diplomas.map((e) => {
              const kind = kindOf(e);
              return (
                <li key={e.id}>
                  <button
                    type="button"
                    className="docrow"
                    onClick={() => setView({ k: 'diploma', e })}
                  >
                    <span className="docico" aria-hidden="true">
                      📄
                    </span>
                    <span className="docname">{fileName(e)}</span>
                    <span className="docmeta">
                      {e.institution}
                      {e.year ? ` · ${e.year}` : ''}
                    </span>
                    <span className={`dockind${kind === 'candidate' ? ' prog' : ''}`}>
                      {kind === 'candidate' ? 'In progress' : 'Diploma'}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="dochint">
            Open a diploma to view it · 16-bit keepsakes, generated from the record — not scans of
            the real documents.
          </div>
        </div>
      </Window>
    );
  }

  if (view.k === 'syllabi') {
    const openSyllabus = (s: Syllabus) =>
      openSafari({
        title: `${s.course} — ${s.term} syllabus`,
        route: `/${s.file}`,
        status: 'live',
      });
    return (
      <Window winKey="documents" seoTitle="Documents">
        <div className="winbody docbody">
          <PathBar
            label="Documents"
            path="Documents › Syllabi"
            onBack={() => setView({ k: 'root' })}
          />
          {syllabusGroups.length === 0 ? (
            <div className="docempty">
              <span aria-hidden="true">📂</span> This semester's syllabi are being prepared. Check
              back soon.
            </div>
          ) : (
            <ul className="doclist">
              {syllabusGroups.map((g) => (
                <li key={g.term}>
                  <div className="docgroup">📁 {g.term}</div>
                  <ul className="doclist docsub">
                    {g.items.map((s) => (
                      <li key={s.file}>
                        <button type="button" className="docrow" onClick={() => openSyllabus(s)}>
                          <span className="docico" aria-hidden="true">
                            📄
                          </span>
                          <span className="docname">{s.course}.pdf</span>
                          <span className="docmeta">{s.title}</span>
                          <span className="dockind">Syllabus</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          )}
          <div className="dochint">Syllabi are updated every semester · they open in Safari.</div>
        </div>
      </Window>
    );
  }

  if (view.k === 'pictures') {
    return (
      <Window winKey="documents" seoTitle="Documents">
        <div className="winbody docbody">
          <PathBar
            label="Documents"
            path="Documents › Pictures"
            onBack={() => setView({ k: 'root' })}
          />
          {pics.length === 0 ? (
            <div className="docempty">
              <span aria-hidden="true">🖼️</span> Art &amp; craft photos are on their way. Check back
              soon.
            </div>
          ) : (
            <div className="picgrid">
              {pics.map((p) => (
                <button
                  key={p.file}
                  type="button"
                  className="picthumb"
                  onClick={() => setView({ k: 'picture', p })}
                >
                  <img src={BASE + p.file} alt="" loading="lazy" />
                  <span>{p.title}</span>
                </button>
              ))}
            </div>
          )}
          <div className="dochint">
            Lily's art &amp; craft photos.
            {picturesBoardUrl && (
              <>
                {' '}
                <a
                  className="doclink"
                  href={picturesBoardUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  More on Pinterest ↗
                </a>
              </>
            )}
          </div>
        </div>
      </Window>
    );
  }

  // root: folders only, A→Z
  const folders: { name: string; meta: string; go: View }[] = [
    { name: 'Certificates', meta: `${certificates.length} files · 336 hrs`, go: { k: 'certs' } },
    { name: 'Diplomas', meta: `${diplomas.length} files`, go: { k: 'diplomas' } },
    {
      name: 'Pictures',
      meta: pics.length ? `${pics.length} photos` : 'coming soon',
      go: { k: 'pictures' },
    },
    {
      name: 'Syllabi',
      meta: syllabusCount ? `${syllabusCount} files` : 'coming soon',
      go: { k: 'syllabi' },
    },
  ];
  return (
    <Window winKey="documents" seoTitle="Documents">
      <div className="winbody docbody">
        <div className="docpath">Documents</div>
        <ul className="doclist">
          {folders.map((f) => (
            <li key={f.name}>
              <button type="button" className="docrow" onClick={() => setView(f.go)}>
                <span className="docico" aria-hidden="true">
                  📁
                </span>
                <span className="docname">{f.name}</span>
                <span className="dockind">{f.meta}</span>
              </button>
            </li>
          ))}
        </ul>
        <div className="dochint">Certificates, diplomas, pictures &amp; syllabi.</div>
      </div>
    </Window>
  );
}

function PathBar({ label, path, onBack }: { label: string; path: string; onBack: () => void }) {
  return (
    <div className="docpathbar">
      <button type="button" className="btn" onClick={onBack}>
        ◂ {label}
      </button>
      <span className="docpathtxt">{path}</span>
    </div>
  );
}
