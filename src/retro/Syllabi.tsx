import { Window } from './Window';
import { useOs } from './osState';
import { syllabiByTerm, type Syllabus } from '../data/syllabi';

/**
 * The Syllabi folder (desktop icon). Lists course syllabi by semester, newest
 * first; each PDF opens inside the desktop's Safari window. Owner: edit
 * src/data/syllabi.ts each semester.
 */
export function SyllabiWindow() {
  const { openSafari } = useOs();
  const groups = syllabiByTerm();

  const open = (s: Syllabus) =>
    openSafari({ title: `${s.course} — ${s.term} syllabus`, route: `/${s.file}`, status: 'live' });

  return (
    <Window
      winKey="syllabi"
      seoTitle="Syllabi"
      seoDescription="Current course syllabi for Professor Morningstar's cybersecurity and IT courses at CSN."
    >
      <div className="winbody body">
        {groups.length === 0 ? (
          <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ fontSize: 30 }} aria-hidden="true">
              📂
            </span>
            <p className="ui" style={{ fontSize: 15, margin: 0, flex: '1 1 260px', minWidth: 0 }}>
              This semester's syllabi are being prepared.{' '}
              <span style={{ color: 'var(--muted)' }}>Check back soon.</span>
            </p>
          </div>
        ) : (
          groups.map((g, gi) => (
            <div key={g.term} style={{ marginTop: gi === 0 ? 0 : 16 }}>
              <p className="px" style={{ fontSize: 11, margin: '0 0 4px', color: 'var(--teal)' }}>
                📁 {g.term}
              </p>
              {g.items.map((s, i) => (
                <div
                  className="frow"
                  key={s.file}
                  style={{ borderTop: i === 0 ? 'none' : undefined, justifyContent: 'space-between', gap: 12 }}
                >
                  <div style={{ flex: '1 1 300px', minWidth: 0 }}>
                    <p className="px" style={{ fontSize: 12, margin: '0 0 4px' }}>
                      📄 {s.course}
                    </p>
                    <span className="ui" style={{ fontSize: 13, color: 'var(--muted)' }}>
                      {s.title}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => open(s)}
                    style={{ flex: '0 0 auto' }}
                  >
                    open ▸
                  </button>
                </div>
              ))}
            </div>
          ))
        )}
      </div>
    </Window>
  );
}
