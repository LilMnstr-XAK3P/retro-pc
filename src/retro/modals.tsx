import { Link } from 'react-router-dom';
import { type ReactNode } from 'react';
import { useOs, type SafariTarget } from './osState';
import { offeringCategories } from '../data/offerings';
import { profile } from '../data/profile';

const asset = (p: string) => import.meta.env.BASE_URL + p;

/**
 * 🥚 Hidden game, disguised as Help → Keyboard shortcuts.
 *
 * The game lives in its own repo (LilMnstR-XAK3P/LilMnstR-vs-DeadLine) and is
 * published on GitHub Pages; it loads inside the Safari window via iframe.
 * It is deliberately NOT listed in src/data/games.ts, so it stays hidden from
 * Finder, Terminal, and the Safari bookmarks.
 */
const EASTER_EGG_GAME: SafariTarget = {
  title: 'LilMnstR vs DeadLine',
  url: 'https://lilmnstr-xak3p.github.io/LilMnstR-vs-DeadLine/',
  status: 'live',
};

function ModalBox({
  title,
  label,
  maxWidth,
  children,
}: {
  title: string;
  label: string;
  maxWidth?: number;
  children: ReactNode;
}) {
  const { closeModal } = useOs();
  return (
    <div className="dlg" role="dialog" aria-modal="true" aria-label={label}>
      <div className="dlgbox win" style={maxWidth ? { maxWidth } : undefined}>
        <div className="tb">
          <button
            type="button"
            className="cls"
            onClick={closeModal}
            aria-label="Close"
            style={{ cursor: 'pointer', padding: 0 }}
          />
          <span className="ttl">{title}</span>
          <span className="zoom" aria-hidden="true" />
        </div>
        {children}
      </div>
    </div>
  );
}

function FrowSplit({
  title,
  meta,
  right,
  first,
}: {
  title: string;
  meta: string;
  right: ReactNode;
  first?: boolean;
}) {
  return (
    <div
      className="frow"
      style={{ justifyContent: 'space-between', gap: 12, ...(first ? { borderTop: 'none' } : {}) }}
    >
      <div style={{ flex: '1 1 220px', minWidth: 0 }}>
        <p className="px" style={{ fontSize: 11, margin: '0 0 4px' }}>
          {title}
        </p>
        <span className="ui" style={{ fontSize: 13, color: 'var(--muted)' }}>
          {meta}
        </span>
      </div>
      {right}
    </div>
  );
}

export function Modals() {
  const { modal, openModal, closeModal, openSafari, bot, askBot, isDark, toggleTheme } = useOs();
  if (!modal) return null;

  if (modal === 'trash') {
    return (
      <ModalBox title="Trash" label="Trash">
        <div
          className="body"
          style={{ display: 'flex', gap: 18, alignItems: 'center', flexWrap: 'wrap' }}
        >
          <img
            src={asset('images/retro/lily-victory.webp')}
            alt="Pixel-art Lily doing a victory fist-pump"
            className="pixel"
            style={{ height: 150, flex: '0 0 auto' }}
          />
          <div style={{ flex: '1 1 200px', minWidth: 0 }}>
            <p className="px" style={{ fontSize: 14, margin: '0 0 10px' }}>
              You found it. 🗑️
            </p>
            <p className="ui" style={{ fontSize: 15, margin: '0 0 16px' }}>
              In here: AI hype, buzzword bingo, and every "prompt engineer" business card. Threw 'em
              all out. Nothing of value was lost.
            </p>
            <button type="button" className="btn def" onClick={closeModal}>
              OK
            </button>
          </div>
        </div>
      </ModalBox>
    );
  }

  if (modal === 'quit') {
    return (
      <ModalBox title="Quit?" label="Quit">
        <div
          className="body"
          style={{ display: 'flex', gap: 18, alignItems: 'center', flexWrap: 'wrap' }}
        >
          <img
            src={asset('images/retro/lily-arms.webp')}
            alt="Pixel-art Lily with arms crossed, unimpressed"
            className="pixel"
            style={{ height: 150, flex: '0 0 auto' }}
          />
          <div style={{ flex: '1 1 200px', minWidth: 0 }}>
            <p className="px" style={{ fontSize: 14, margin: '0 0 10px' }}>
              How DARE you?! 😤
            </p>
            <p className="ui" style={{ fontSize: 15, margin: '0 0 16px' }}>
              You just got here. There's no quitting — this is the fun part. Stick around.
            </p>
            <button type="button" className="btn def" onClick={closeModal}>
              Fine, I'll stay
            </button>
          </div>
        </div>
      </ModalBox>
    );
  }

  if (modal === 'shortcuts') {
    return (
      <ModalBox title="Keyboard shortcuts" label="Keyboard shortcuts">
        <div className="body">
          <p className="ui" style={{ fontSize: 15, margin: '0 0 6px', lineHeight: 1.5 }}>
            There are no shortcuts in learning — only deadlines.
          </p>
          <p className="ui" style={{ fontSize: 14, margin: '0 0 2px', color: 'var(--muted)' }}>
            Do you want to proceed?
          </p>
          <div style={{ marginTop: 16, display: 'flex', gap: 10 }}>
            <button
              type="button"
              className="btn def"
              onClick={() => {
                closeModal();
                openSafari(EASTER_EGG_GAME);
              }}
            >
              Yes
            </button>
            <button type="button" className="btn" onClick={() => openModal('deadline')}>
              No
            </button>
          </div>
        </div>
      </ModalBox>
    );
  }

  if (modal === 'deadline') {
    return (
      <ModalBox title="Keyboard shortcuts" label="Missed the deadline">
        <div className="body">
          <p className="ui" style={{ fontSize: 15, margin: '0 0 2px', lineHeight: 1.5 }}>
            Sorry, I guess you missed the deadline.
          </p>
          <div style={{ marginTop: 16 }}>
            <button type="button" className="btn def" onClick={closeModal}>
              Close
            </button>
          </div>
        </div>
      </ModalBox>
    );
  }

  if (modal === 'skynet') {
    const bq = (k: string) => (bot === k ? 'block' : 'none');
    return (
      <ModalBox title="Ask LilBot — (definitely not Skynet)" label="Ask LilBot" maxWidth={540}>
        <div className="body">
          <div className="chat">
            <div className="bub bot">
              🤖 Hi! I'm <b>LilBot</b> — Professor Morningstar's friendly AI assistant. Not Skynet.
              Ask me something 👇
            </div>
            <div className="bub me" style={{ display: bq('q1') }}>
              What does she teach?
            </div>
            <div className="bub bot" style={{ display: bq('q1') }}>
              Cybersecurity, Linux, digital forensics, and ethical hacking — plus responsible AI
              across the curriculum. She's built 5 courses and redesigned 7 at the College of
              Southern Nevada.
            </div>
            <div className="bub me" style={{ display: bq('q2') }}>
              Wait… is this actually Skynet?
            </div>
            <div className="bub bot" style={{ display: bq('q2') }}>
              Absolutely not. 🤖🚫 No world-ending robots here — she builds AI tools and teaches
              humans to use them responsibly. No Skynet, promise.
            </div>
            <div className="bub me" style={{ display: bq('q3') }}>
              How do I book her?
            </div>
            <div className="bub bot" style={{ display: bq('q3') }}>
              Easy — <b>File → New Session</b>, or the <b>book a meeting</b> button on the contact
              card (Google Meet). CSN students can still use Office Hours.
            </div>
            <div className="bub me" style={{ display: bq('q4') }}>
              What's with "LilMnstR"?
            </div>
            <div className="bub bot" style={{ display: bq('q4') }}>
              That's her handle across the internet. The meaning? Classified. 😉
            </div>
          </div>
          <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap', marginTop: 12 }}>
            <button type="button" className="qr" onClick={() => askBot('q1')}>
              What does she teach?
            </button>
            <button type="button" className="qr" onClick={() => askBot('q2')}>
              Is this Skynet?
            </button>
            <button type="button" className="qr" onClick={() => askBot('q3')}>
              How do I book her?
            </button>
            <button type="button" className="qr" onClick={() => askBot('q4')}>
              Why "LilMnstR"?
            </button>
          </div>
          <div className="chatin">
            <input
              type="text"
              placeholder="type a message…"
              aria-label="Chat message (demo)"
              disabled
            />
            <button type="button" className="btn" disabled>
              send
            </button>
          </div>
          <p className="ui" style={{ fontSize: 12, color: 'var(--muted)', margin: '8px 0 10px' }}>
            Demo assistant — canned answers for now. A real grounded chat can plug in later.
          </p>
          <button type="button" className="btn def" onClick={closeModal}>
            Close
          </button>
        </div>
      </ModalBox>
    );
  }

  if (modal === 'booking') {
    // The booking app opens inside the desktop's Safari, so visitors stay on the site.
    const book = () => {
      closeModal();
      openSafari({ title: 'Book a Meeting — LilMnstR', url: profile.personalBookingEmbedUrl, status: 'live' });
    };
    const officeHours = () => {
      closeModal();
      openSafari({ title: 'CSN Office Hours — students', url: profile.bookingUrl, status: 'live' });
    };
    const bookBtn = (label: string) => (
      <button
        type="button"
        className="doclink"
        style={{ fontSize: 19, flex: '0 0 auto' }}
        onClick={book}
      >
        {label}
      </button>
    );
    return (
      <ModalBox title="Book a meeting" label="Book a meeting" maxWidth={540}>
        <div className="body">
          <p className="ui" style={{ fontSize: 15, margin: '0 0 14px' }}>
            Pick a time for a short chat about any of these, or something custom. Meetings are over
            Google Meet; booking opens in Safari.
          </p>
          {offeringCategories.map((c, i) => (
            <FrowSplit
              key={c.id}
              title={c.title}
              meta={c.items.map((o) => o.title).join(' · ')}
              right={bookBtn('book ▸')}
              first={i === 0}
            />
          ))}
          <FrowSplit
            title="Custom"
            meta="tell me what your team needs — I'll build it"
            right={bookBtn('ask ▸')}
          />
          <div style={{ marginTop: 16, display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <button type="button" className="btn def" onClick={book}>
              open booking page ▸
            </button>
            <button type="button" className="btn blue" onClick={closeModal}>
              maybe later
            </button>
          </div>
          {profile.bookingUrl && (
            <p className="ui" style={{ fontSize: 14, color: 'var(--muted)', margin: '14px 0 0' }}>
              CSN student?{' '}
              <button type="button" className="doclink" onClick={officeHours}>
                Book CSN Office Hours ▸
              </button>
            </p>
          )}
        </div>
      </ModalBox>
    );
  }

  if (modal === 'settings') {
    return (
      <ModalBox title="Settings" label="Settings" maxWidth={480}>
        <div className="body">
          <p className="px" style={{ fontSize: 11, margin: '0 0 6px', color: 'var(--teal)' }}>
            Appearance
          </p>
          <div
            className="frow"
            style={{
              borderTop: 'none',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 12,
            }}
          >
            <span className="ui" style={{ fontSize: 15 }}>
              Theme — currently {isDark ? 'DARK' : 'LIGHT'}
            </span>
            <button type="button" className="toggle" onClick={toggleTheme}>
              {isDark ? '☀ Switch to Light' : '☾ Switch to Dark'}
            </button>
          </div>
          <p className="px" style={{ fontSize: 11, margin: '16px 0 6px', color: 'var(--teal)' }}>
            Design
          </p>
          <div
            className="frow"
            style={{ justifyContent: 'space-between', alignItems: 'center', gap: 12 }}
          >
            <div style={{ flex: '1 1 220px', minWidth: 0 }}>
              <span className="ui" style={{ fontSize: 15 }}>
                You're viewing: Updated (Retro OS)
              </span>
              <p className="ui" style={{ fontSize: 13, color: 'var(--muted)', margin: '2px 0 0' }}>
                Prefer the original look? View the classic design — the old site lives on.
              </p>
            </div>
            <Link to="/classic" style={{ fontSize: 19, flex: '0 0 auto' }} onClick={closeModal}>
              Classic ↗
            </Link>
          </div>
          <div style={{ marginTop: 16 }}>
            <button type="button" className="btn def" onClick={closeModal}>
              Done
            </button>
          </div>
        </div>
      </ModalBox>
    );
  }

  if (modal === 'expertise') {
    const items: [string, string, string][] = [
      [
        '🤖',
        'AI in Higher Education',
        'AI fluency, responsible AI, curriculum evaluation, and institutional AI policy leadership.',
      ],
      [
        '📊',
        'Assessment & Learning Analytics',
        'Evidence-driven assessment design, learning analytics, and metacognitive student reflection.',
      ],
      [
        '📚',
        'Curriculum & Program Development',
        "Degree redesigns, new course creation, and Bloom's-aligned learning-outcome development.",
      ],
      [
        '🛡️',
        'Cybersecurity Education',
        'Certification-aligned instruction across Security+, Network+, ethical hacking, and security operations.',
      ],
      [
        '🔎',
        'Digital Forensics',
        'Digital and network forensics courses, CHFI-aligned pathways, and applied investigation labs.',
      ],
      [
        '🎮',
        'Experiential & Gamified Learning',
        'Capture-the-Flag learning, simulations, and gamified labs that build real confidence and skill.',
      ],
      [
        '🐧',
        'Linux Systems Administration',
        'Red Hat Academy instruction, SCORM-based Linux simulations, and hands-on systems administration courses.',
      ],
      [
        '💼',
        'Workforce Development',
        'Industry advisory collaboration, CTE pathway alignment, and certification-aligned degree design.',
      ],
    ];
    return (
      <ModalBox title="Areas of Expertise" label="Areas of Expertise" maxWidth={660}>
        <div className="body" style={{ maxHeight: '78vh', overflow: 'auto' }}>
          <p className="ui" style={{ fontSize: 15, color: 'var(--muted)', margin: '0 0 6px' }}>
            Depth across cybersecurity practice, curriculum leadership, and responsible AI
            integration.
          </p>
          {items.map(([icon, title, desc], i) => (
            <div
              className="frow"
              key={title}
              style={{ borderTop: i === 0 ? 'none' : undefined, alignItems: 'flex-start', gap: 12 }}
            >
              <span style={{ fontSize: 22 }}>{icon}</span>
              <div style={{ flex: '1 1 300px', minWidth: 0 }}>
                <p className="px" style={{ fontSize: 12, margin: '0 0 4px' }}>
                  {title}
                </p>
                <span className="ui" style={{ fontSize: 14, color: 'var(--muted)' }}>
                  {desc}
                </span>
              </div>
            </div>
          ))}
          <div style={{ marginTop: 16 }}>
            <button type="button" className="btn def" onClick={closeModal}>
              Close
            </button>
          </div>
        </div>
      </ModalBox>
    );
  }

  if (modal === 'featured') {
    const items: [string, string, string][] = [
      [
        'National Curriculum · ACM CCECC',
        'CS-Transfer2026: Artificial Intelligence and Data Management',
        'Participated in the development of national curricular guidance for AI and data management in community-college computing programs.',
      ],
      [
        'National Curriculum · ACM CCECC',
        'CS-Transfer2026: Cybersecurity and Society, Ethics, and the Profession',
        "Active contributor proposing Bloom's-taxonomy-aligned revisions that increased rigor and assessment alignment.",
      ],
      [
        'National Assessment · AP',
        'AP Cybersecurity Curriculum Evaluation',
        'AP Reader / Contributor — evaluated AP Cybersecurity curriculum for alignment with AP expectations.',
      ],
      [
        'Student Success',
        'National Cyber League Coaching',
        'Coached the CSN CTF Squad through the 2026 NCL seasons: CSN ranked 18th nationally in the Fall 2026 college Power Ranking among 500+ colleges.',
      ],
      [
        'Curriculum Leadership',
        'CSN Cybersecurity Degree Redesign',
        'Led the redesign of two AAS degrees with specialization pathways in cloud security, digital forensics, offensive security, compliance, and AI.',
      ],
      [
        'Workforce Alignment',
        'Industry & CTE Pathway Collaboration',
        'Industry-advisory participation and high-school-to-college pathway alignment connecting CSN programs to regional workforce needs.',
      ],
    ];
    return (
      <ModalBox title="Featured Contributions" label="Featured Contributions" maxWidth={660}>
        <div className="body" style={{ maxHeight: '78vh', overflow: 'auto' }}>
          <p className="ui" style={{ fontSize: 15, color: 'var(--muted)', margin: '0 0 6px' }}>
            Selected national, institutional, and student-facing work.
          </p>
          {items.map(([kicker, title, desc], i) => (
            <div
              className="frow"
              key={title}
              style={{ borderTop: i === 0 ? 'none' : undefined, alignItems: 'flex-start' }}
            >
              <div style={{ flex: '1 1 100%' }}>
                <p className="px" style={{ fontSize: 10, margin: '0 0 4px', color: 'var(--teal)' }}>
                  {kicker}
                </p>
                <p className="px" style={{ fontSize: 12, margin: '0 0 4px' }}>
                  {title}
                </p>
                <span className="ui" style={{ fontSize: 14, color: 'var(--muted)' }}>
                  {desc}
                </span>
              </div>
            </div>
          ))}
          <div
            style={{
              marginTop: 16,
              display: 'flex',
              gap: 12,
              flexWrap: 'wrap',
              alignItems: 'center',
            }}
          >
            <Link to="/classic/contributions" style={{ fontSize: 19 }} onClick={closeModal}>
              All contributions ↗
            </Link>
            <button type="button" className="btn def" onClick={closeModal}>
              Close
            </button>
          </div>
        </div>
      </ModalBox>
    );
  }

  if (modal === 'impact') {
    return (
      <ModalBox title="Professional Impact" label="Professional Impact" maxWidth={560}>
        <div className="body">
          <p className="ui" style={{ fontSize: 15, color: 'var(--muted)', margin: '0 0 12px' }}>
            Calculated from the verified records published on the site.
          </p>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            {[
              ['7+', 'Years teaching cybersecurity'],
              ['12', 'Courses developed or redesigned'],
              ['336', 'Professional-development hours'],
            ].map(([n, l]) => (
              <div
                key={l}
                style={{
                  flex: '1 1 140px',
                  border: '2px solid var(--line)',
                  boxShadow: '3px 3px 0 var(--sh)',
                  background: 'var(--menubg)',
                  padding: 12,
                }}
              >
                <p className="px" style={{ fontSize: 20, margin: '0 0 4px' }}>
                  {n}
                </p>
                <span className="ui" style={{ fontSize: 13, color: 'var(--muted)' }}>
                  {l}
                </span>
              </div>
            ))}
          </div>
          <p className="ui" style={{ fontSize: 13, color: 'var(--muted)', margin: '12px 0 0' }}>
            + 4 national curriculum initiatives · 19 AI-focused trainings · 24 certificates · 2
            national competition placements.
          </p>
          <p className="ui" style={{ fontSize: 13, color: 'var(--muted)', margin: '6px 0 0' }}>
            The full line runs along the status bar at the bottom of the desktop. ↓
          </p>
          <div style={{ marginTop: 16 }}>
            <button type="button" className="btn def" onClick={closeModal}>
              Close
            </button>
          </div>
        </div>
      </ModalBox>
    );
  }

  if (modal === 'recent') {
    const items: [string, string, string][] = [
      [
        'CompTIA Security+ (SY0-801) Train-the-Trainer',
        'CompTIA (CIN) · Cybersecurity Education',
        'Fall 2026',
      ],
      [
        'AI Policies and Compliance in Education',
        'AI for Educators · Artificial Intelligence',
        'Fall 2026',
      ],
      [
        'Working Connections — Intermediate AI + Cyber: AI-Powered Cybersecurity',
        'Working Connections (NSF NITIC)',
        'Fall 2026',
      ],
      [
        'College Board AP Summit — Advanced Placement Cybersecurity',
        'College Board · Summit',
        'Oct 9–11, 2026',
      ],
      ['Infosec Age of AI Summit 2026', 'Infosec', 'Aug 14, 2026'],
    ];
    return (
      <ModalBox title="Recent Activity" label="Recent Activity" maxWidth={660}>
        <div className="body" style={{ maxHeight: '78vh', overflow: 'auto' }}>
          <p className="ui" style={{ fontSize: 15, color: 'var(--muted)', margin: '0 0 6px' }}>
            The five most recent professional-development and contribution activities.
          </p>
          {items.map(([title, meta, when], i) => (
            <div
              className="frow"
              key={title}
              style={{
                borderTop: i === 0 ? 'none' : undefined,
                justifyContent: 'space-between',
                gap: 12,
              }}
            >
              <div style={{ flex: '1 1 300px', minWidth: 0 }}>
                <p className="px" style={{ fontSize: 12, margin: '0 0 4px' }}>
                  {title}
                </p>
                <span className="ui" style={{ fontSize: 13, color: 'var(--muted)' }}>
                  {meta}
                </span>
              </div>
              <span
                className="ui"
                style={{ fontSize: 14, color: 'var(--muted)', flex: '0 0 auto' }}
              >
                {when}
              </span>
            </div>
          ))}
          <div
            style={{
              marginTop: 16,
              display: 'flex',
              gap: 12,
              flexWrap: 'wrap',
              alignItems: 'center',
            }}
          >
            <Link
              to="/classic/professional-development"
              style={{ fontSize: 19 }}
              onClick={closeModal}
            >
              Full professional-development record ↗
            </Link>
            <button type="button" className="btn def" onClick={closeModal}>
              Close
            </button>
          </div>
        </div>
      </ModalBox>
    );
  }

  return null;
}
