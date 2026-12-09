import { Link } from 'react-router-dom';
import { Window } from './Window';
import { useOs } from './osState';
import { ContactButton } from '../components/ContactButton';
import { profile } from '../data/profile';

const asset = (p: string) => import.meta.env.BASE_URL + p;
const BOOKING = 'https://outlook.office.com/book/MorningstarOfficeHours@student.csn.edu/?ismsaljsauthenabled';

/** Space-separated retro tags. */
function Tags({ items }: { items: string[] }) {
  return (
    <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
      {items.map((t) => (
        <span key={t} className="tag">
          {t}
        </span>
      ))}
    </div>
  );
}

const linkMuted = { fontSize: 19 } as const;

/* ------------------------------------------------------------------ About */
export function AboutWindow() {
  const { openWindow } = useOs();
  return (
    <Window winKey="about" seoTitle="About">
      <div className="winbody">
        <div
          className="body"
          style={{ display: 'flex', gap: 22, alignItems: 'flex-start', flexWrap: 'wrap' }}
        >
          <img
            src={asset('images/retro/lily-portrait.webp')}
            alt="Pixel-art portrait of Lily"
            className="pixel"
            style={{
              width: 150,
              height: 150,
              border: '2px solid var(--line)',
              boxShadow: '4px 4px 0 var(--sh)',
              flex: '0 0 auto',
            }}
          />
          <div style={{ flex: '1 1 300px', minWidth: 0 }}>
            <p className="px" style={{ fontSize: 18, margin: '0 0 10px' }}>
              Hi, I'm LilMnstR…
            </p>
            <p style={{ fontSize: 23, color: 'var(--muted)', margin: '0 0 12px' }}>
              …but my students call me Professor Morningstar.
            </p>
            <p className="ui" style={{ fontSize: 16, margin: '0 0 12px' }}>
              I build AI tools and teach humans to use them. No Skynet, promise.
            </p>
            <p style={{ fontSize: 21, color: 'var(--muted)', margin: '0 0 10px' }}>
              Professor of Cybersecurity and Digital Forensics at the College of Southern Nevada, AI
              researcher and instructor, CTF coach, Doctoral Student at UNLV, big nerd
            </p>
            <p className="ui" style={{ fontSize: 14, color: 'var(--muted)', margin: '0 0 16px' }}>
              “Students learn cybersecurity by doing Cyber and practice Security.”
            </p>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <button type="button" className="btn" onClick={() => openWindow('cv')}>
                ▸ CV
              </button>
              <button type="button" className="btn blue" onClick={() => openWindow('contact')}>
                ▸ contact
              </button>
            </div>
          </div>
        </div>
        <div
          style={{
            background: 'var(--teal)',
            color: '#06211c',
            borderTop: '2px solid var(--line)',
            padding: '5px 12px',
            fontSize: 19,
          }}
        >
          status: online · caffeinated · 0 bugs (allegedly)
        </div>
      </div>
    </Window>
  );
}

/* ------------------------------------------------------------------- Work */
function WorkRow({ icon, title, meta, tag }: { icon: string; title: string; meta: string; tag: string }) {
  return (
    <div className="frow">
      <span style={{ fontSize: 22 }}>{icon}</span>
      <div style={{ flex: '1 1 280px', minWidth: 0 }}>
        <p className="px" style={{ fontSize: 12, margin: '0 0 5px' }}>
          {title}
        </p>
        <span className="ui" style={{ fontSize: 13, color: 'var(--muted)' }}>
          {meta}
        </span>
      </div>
      <span className="tag">{tag}</span>
    </div>
  );
}

export function WorkWindow() {
  return (
    <Window winKey="work" seoTitle="Curriculum & Teaching">
      <div className="winbody body">
        <div className="frow" style={{ borderTop: 'none' }}>
          <span style={{ fontSize: 22 }}>📘</span>
          <div style={{ flex: '1 1 280px', minWidth: 0 }}>
            <p className="px" style={{ fontSize: 12, margin: '0 0 5px' }}>
              CSEC 100 — Cloud Security
            </p>
            <span className="ui" style={{ fontSize: 13, color: 'var(--muted)' }}>
              College of Southern Nevada
            </span>
          </div>
          <span className="tag">created</span>
        </div>
        <WorkRow icon="📘" title="CSEC 181 & 281 — Ethical Hacking (CEH Practical)" meta="College of Southern Nevada" tag="created" />
        <WorkRow icon="🔎" title="CSEC 120–221 — Digital Forensics CHFI Pathway" meta="Four-course pathway · College of Southern Nevada" tag="created" />
        <WorkRow icon="📘" title="CIT 274 — Ethical Hacking Essentials" meta="College of Southern Nevada" tag="redesigned" />
        <WorkRow icon="📘" title="CSEC 110 — Digital Forensics Essentials" meta="College of Southern Nevada" tag="redesigned" />
        <WorkRow icon="🏛️" title="Cybersecurity AAS — Network Security & Digital Forensics" meta="Led degree + certificate redesign · CSN" tag="program lead" />
        <WorkRow icon="🚩" title="CSN CTF Squad — Faculty Coach & Mentor" meta="NCL Fall 2026 · #18 college Power Ranking nationally (up from #59)" tag="role" />
        <div style={{ marginTop: 14 }}>
          <span className="note" style={{ transform: 'rotate(-2deg)' }}>
            5 courses created · 7 redesigned · 2 AAS pathways led
          </span>
        </div>
      </div>
    </Window>
  );
}

/* --------------------------------------------------------------- Services */
function ServiceRow({ title, desc, onEnquire }: { title: string; desc: string; onEnquire: () => void }) {
  return (
    <div className="frow" style={{ justifyContent: 'space-between' }}>
      <div>
        {title}
        <p className="ui" style={{ fontSize: 14, color: 'var(--muted)', margin: '2px 0 0' }}>
          {desc}
        </p>
      </div>
      <button
        type="button"
        onClick={onEnquire}
        style={{ fontSize: 20, background: 'none', border: 'none', color: 'var(--blue)', cursor: 'pointer' }}
      >
        enquire ▸
      </button>
    </div>
  );
}

export function ServicesWindow() {
  const { openWindow } = useOs();
  const enquire = () => openWindow('contact');
  return (
    <Window winKey="services" seoTitle="Services">
      <div
        className="winbody body"
        style={{ display: 'flex', gap: 22, alignItems: 'flex-start', flexWrap: 'wrap' }}
      >
        <img
          src={asset('images/retro/lily-hips.webp')}
          alt=""
          aria-hidden="true"
          className="pixel"
          style={{ height: 230, flex: '0 0 auto' }}
        />
        <div style={{ flex: '1 1 320px', minWidth: 0, fontSize: 22 }}>
          <div className="frow" style={{ borderTop: 'none', justifyContent: 'space-between' }}>
            <div>
              AI consulting
              <p className="ui" style={{ fontSize: 14, color: 'var(--muted)', margin: '2px 0 0' }}>
                AI strategy & integration for programs and teams
              </p>
            </div>
            <button
              type="button"
              onClick={enquire}
              style={{ fontSize: 20, background: 'none', border: 'none', color: 'var(--blue)', cursor: 'pointer' }}
            >
              enquire ▸
            </button>
          </div>
          <ServiceRow title="AI training" desc="Faculty & workforce AI and cybersecurity training" onEnquire={enquire} />
          <ServiceRow title="Speaking" desc="Keynotes & talks on AI, security, and education" onEnquire={enquire} />
          <ServiceRow
            title="Course design & development"
            desc="I create & redesign courses, labs, and certification pathways — powered by my app, CourseCraft"
            onEnquire={enquire}
          />
        </div>
      </div>
    </Window>
  );
}

/* ---------------------------------------------------------------- NotePad */
export function NotepadWindow() {
  return (
    <Window winKey="notepad" seoTitle="NotePad">
      <div
        className="winbody body"
        style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}
      >
        <span style={{ fontSize: 24 }}>✍️</span>
        <p className="ui" style={{ fontSize: 15, margin: 0, flex: '1 1 260px', minWidth: 0 }}>
          Occasional notes on AI, security & teaching — just getting started.{' '}
          <span style={{ color: 'var(--muted)' }}>More soon.</span>
        </p>
        <a
          href="https://www.linkedin.com/in/lily-morningstar-7532a8124/recent-activity/articles/"
          target="_blank"
          rel="noopener"
          style={linkMuted}
        >
          read ▸
        </a>
      </div>
    </Window>
  );
}

/* ---------------------------------------------------------------- Contact */
export function ContactWindow() {
  const { openModal } = useOs();
  const enc = profile.emails[0]?.addressEnc ?? '';
  return (
    <Window winKey="contact" seoTitle="Contact">
      <div className="winbody body">
        <div style={{ display: 'flex', gap: 20, alignItems: 'flex-start', flexWrap: 'wrap' }}>
          <img
            src={asset('images/retro/lily-smile.webp')}
            alt="Pixel-art figure of Lily, smiling"
            className="pixel"
            style={{ height: 150, flex: '0 0 auto' }}
          />
          <div style={{ flex: '1 1 280px', minWidth: 0 }}>
            <p className="px" style={{ fontSize: 15, margin: '2px 0 8px' }}>
              Let's collaborate.
            </p>
            <p className="ui" style={{ fontSize: 16, margin: '0 0 16px' }}>
              Bring me your hardest AI or cybersecurity problem — consulting, training, or a talk for
              your event. Email me directly, or book a live meeting over Microsoft Teams.
            </p>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
              <ContactButton
                encoded={enc}
                kind="email"
                label="Email me ▸"
                ariaLabel="Email Lily Morningstar"
                subject="Hello from lilmnstr.com"
                className="btn def"
                fallbackHref={BOOKING}
                fallbackLabel="book a meeting"
              />
              <span className="ui" style={{ fontSize: 14, color: 'var(--muted)' }}>
                or
              </span>
              <button type="button" className="btn blue" onClick={() => openModal('booking')}>
                book a meeting
              </button>
            </div>
            <p className="ui" style={{ fontSize: 12, color: 'var(--muted)', margin: '14px 0 0' }}>
              Find me on{' '}
              <a href="https://github.com/LilMnstr-XAK3P" target="_blank" rel="noopener">
                GitHub
              </a>{' '}
              ·{' '}
              <a
                href="https://www.linkedin.com/in/lily-morningstar-7532a8124"
                target="_blank"
                rel="noopener"
              >
                LinkedIn
              </a>
              . Prefer a form?{' '}
              <Link to="/classic/contact">Classic contact page</Link>.
            </p>
          </div>
        </div>
      </div>
    </Window>
  );
}

/* ------------------------------------------------------------ AI Leadership */
export function AiWindow() {
  const { openWindow } = useOs();
  return (
    <Window winKey="ai" seoTitle="AI Leadership">
      <div className="winbody body">
        <p className="ui" style={{ fontSize: 15, color: 'var(--muted)', margin: '0 0 10px' }}>
          Working at the intersection of cybersecurity, AI, and curriculum — integrating responsible
          AI across higher education.
        </p>
        <p className="px" style={{ fontSize: 11, margin: '12px 0 6px', color: 'var(--teal)' }}>
          AI Curriculum & Evaluation
        </p>
        <p className="ui" style={{ fontSize: 14, margin: '0 0 6px' }}>
          Trained on and evaluated industry AI curricula for workforce alignment, responsible AI, AI
          security, offensive AI, and governance & ethics.
        </p>
        <Tags
          items={[
            'EC-Council AI Essentials',
            'Certified AI Program Manager',
            'Offensive AI Security Pro',
            'Responsible AI Governance & Ethics',
          ]}
        />
        <p className="px" style={{ fontSize: 11, margin: '16px 0 6px', color: 'var(--teal)' }}>
          AI Faculty Development
        </p>
        <Tags
          items={[
            'Anthropic Teaching AI Fluency',
            'OpenAI Codex',
            'Builder Bootcamp: Evals',
            'Builder Bootcamp: RAG',
            'BHIS Prompt Engineering 201',
            'CAE AI Horizon / NAIRR',
            'MS Minecraft Cyber Foundations',
          ]}
        />
        <p className="px" style={{ fontSize: 11, margin: '16px 0 6px', color: 'var(--teal)' }}>
          AI Competencies
        </p>
        <p className="px" style={{ fontSize: 11, margin: '0 0 6px', lineHeight: 1.7 }}>
          <b>AI Fluency:</b> delegation · description · discernment · diligence. <b>Engineering &
          evaluation:</b> context engineering, RAG, vector stores, File Search, grounded responses,
          model-based graders, deterministic checks. <b>Governance:</b> AI governance & responsible
          AI.
        </p>
        <p className="px" style={{ fontSize: 11, margin: '16px 0 6px', color: 'var(--teal)' }}>
          Institutional Leadership
        </p>
        <p className="ui" style={{ fontSize: 14, margin: '0 0 10px' }}>
          AI Force Initiative committee · AI policy development · curriculum integration · faculty
          development · student AI literacy · AI in cybersecurity courses.
        </p>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <button type="button" className="btn" onClick={() => openWindow('apps')}>
            AI tools I built ▸
          </button>
        </div>
      </div>
    </Window>
  );
}

/* ------------------------------------------------------- Professional Dev */
const PD: { year: string; items: { t: string; prov: string; when: string }[] }[] = [
  {
    year: '2026',
    items: [
      { t: 'CompTIA Security+ (SY0-801) Train-the-Trainer', prov: 'CompTIA (CIN)', when: 'Fall 2026 · 24h' },
      { t: 'AI Policies & Compliance in Education', prov: 'AI for Educators', when: 'Fall 2026 · 6h' },
      { t: 'Working Connections — AI-Powered Cybersecurity', prov: 'NSF NITIC', when: 'Fall 2026 · 18h' },
      { t: 'College Board AP Summit — AP Cybersecurity', prov: 'College Board', when: 'Oct 2026 · 20h' },
      { t: 'Infosec Age of AI Summit 2026', prov: 'Infosec', when: 'Aug 2026 · 7h' },
      { t: 'Google AI Professional Certificate', prov: 'Google / Coursera', when: '2026' },
      { t: 'Black Hat USA — GTK Cyber AI Bootcamp', prov: 'Black Hat USA', when: 'Aug 2026 · 32h' },
      { t: 'CompTIA AI Fundamentals Train-the-Trainer', prov: 'CompTIA (CIN)', when: 'Jul 2026' },
      { t: 'OpenAI Builder Bootcamp: RAG', prov: 'OpenAI', when: 'Jul 2026 · 1h' },
      { t: 'OpenAI Builder Bootcamp: Evals', prov: 'OpenAI', when: 'Jul 2026 · 1h' },
      { t: 'OpenAI Codex for Everyday Use', prov: 'OpenAI', when: 'Jul 2026' },
      { t: 'OpenAI ChatGPT for Higher Education Faculty', prov: 'OpenAI', when: '2026' },
      { t: 'BHIS Prompt Engineering 201: The Context Stack', prov: 'Black Hills InfoSec', when: 'Jun 2026 · 1h' },
      { t: 'Microsoft Minecraft Education: Cyber Foundations', prov: 'Microsoft', when: 'Jun 2026 · 1h' },
      { t: 'NICE Conference and Expo', prov: 'NICE', when: 'Jun 2026 · 20h' },
      { t: 'Anthropic — Teaching the AI Fluency Framework', prov: 'Anthropic', when: 'Jun 2026' },
      { t: 'EC-Council AI Curriculum Training & Evaluation', prov: 'EC-Council', when: 'Jun 2026' },
      { t: 'CAE Community Meet-Up: AI Horizon & NAIRR Pilot', prov: 'CAE Community', when: 'May 2026' },
      { t: 'CSN Computing & IT Advisory Committee', prov: 'College of Southern Nevada', when: 'May 2026 · 1h' },
      { t: 'ACM CCECC CS-Transfer2026: Cybersecurity & Society, Ethics', prov: 'ACM CCECC', when: 'Apr 2026 · 1h' },
      { t: 'ACM CCECC CS-Transfer2026: AI & Data Management', prov: 'ACM CCECC', when: 'Apr 2026 · 1h' },
      { t: 'Cybersecurity Program Update & CTE Pathway Alignment', prov: 'CSN', when: 'Apr 2026 · 1h' },
    ],
  },
  {
    year: '2025',
    items: [
      { t: 'Red Hat System Administration I (RH124)', prov: 'Red Hat', when: 'Aug 2025' },
      { t: 'NICE Conference and Expo', prov: 'NICE', when: 'May 2025 · 4h' },
    ],
  },
  {
    year: '2024',
    items: [
      { t: 'Live! 360 Tech Conference', prov: 'Live! 360', when: 'Nov 2024' },
      { t: 'CITI Program Research Training', prov: 'CITI Program', when: 'Jun 2024' },
    ],
  },
  {
    year: '2023',
    items: [
      { t: 'Live! 360 Tech Conference', prov: 'Live! 360', when: 'Nov 2023' },
      { t: 'SANS FOR509: Enterprise Cloud Forensics & IR', prov: 'SANS Institute', when: 'May 2023 · 36h' },
    ],
  },
  {
    year: '2022',
    items: [{ t: 'Getting Started with HyFlex Course Design', prov: 'CSN', when: 'Feb 2022' }],
  },
  {
    year: '2021',
    items: [
      { t: 'Working Connections “Plus” — AWS Cloud Architecting', prov: 'NSF ATE', when: 'Winter 2021–22 · 30h' },
      { t: 'SANS SEC510: Public Cloud Security (AWS, Azure, GCP)', prov: 'SANS Institute', when: 'Sep 2021 · 30h' },
      { t: 'Cisco CyberOps Associate', prov: 'Cisco Networking Academy', when: 'Aug 2021' },
      { t: 'Working Connections — Two-Year Data Science Degree', prov: 'NSF ATE', when: 'Summer 2021 · 30h' },
      { t: 'Autopsy Basics and Hands-On', prov: 'Basis Technology', when: 'May 2021 · 8h' },
      { t: 'Intro to DFIR: The Divide and Conquer Process', prov: '13Cubed', when: 'Apr 2021 · 3h' },
      { t: 'Quality Matters — Teaching Online Certificate', prov: 'Quality Matters', when: '2021–22' },
      { t: 'CompTIA Security+ (SY0-601) Train-the-Trainer', prov: 'CompTIA (CIN)', when: 'Mar 2021' },
    ],
  },
  {
    year: '2020',
    items: [
      { t: 'Bridge Learn: A Model for Designing Your Course', prov: 'Bridge Learn', when: 'Dec 2020' },
      { t: 'Palo Alto Networks Academy — Cyber Foundation & Essentials', prov: 'Palo Alto Networks', when: 'Aug–Nov 2020' },
      { t: 'CISSP Self-Paced Training', prov: '(ISC)²', when: 'Apr 2020 · 60h' },
      { t: 'RSA Conference', prov: 'RSA', when: '2020' },
    ],
  },
  {
    year: '2019 & earlier',
    items: [
      { t: 'BSides Las Vegas (annual attendee)', prov: 'Security BSides LV', when: '2019–present' },
      { t: 'CompTIA A+ (certified)', prov: 'CompTIA', when: '2018 · thru Jun 2027' },
      { t: 'DEF CON (annual attendee)', prov: 'DEF CON', when: '2017–present' },
    ],
  },
];

export function ProdevWindow() {
  return (
    <Window winKey="prodev" seoTitle="Professional Development">
      <div className="winbody body">
        <p className="ui" style={{ fontSize: 15, color: 'var(--muted)', margin: '0 0 4px' }}>
          Every professional-development activity — sustained and current across cybersecurity, AI,
          forensics, and pedagogy.
        </p>
        <p className="px" style={{ fontSize: 12, margin: '0 0 6px' }}>
          44 activities · 336 verified hours · 24 certificates
        </p>
        {PD.map((group) => (
          <div key={group.year}>
            <p className="px" style={{ fontSize: 11, margin: '14px 0 2px', color: 'var(--teal)' }}>
              {group.year}
            </p>
            {group.items.map((it, i) => (
              <div className="pdrow" key={it.t + i}>
                <span className="px" style={{ fontSize: 11 }}>
                  {it.t} <span className="prov">· {it.prov}</span>
                </span>
                <span className="when">{it.when}</span>
              </div>
            ))}
          </div>
        ))}
        <div style={{ marginTop: 16 }}>
          <Link to="/classic/professional-development" style={linkMuted}>
            Full record on the classic site ↗
          </Link>
        </div>
      </div>
    </Window>
  );
}

/* ----------------------------------------------------------- Contributions */
function ContribRow({ title, meta, national }: { title: string; meta: string; national?: boolean }) {
  return (
    <div className="frow" style={{ alignItems: 'flex-start' }}>
      <div style={{ flex: '1 1 100%' }}>
        <p className="px" style={{ fontSize: 12, margin: '0 0 4px' }}>
          {title}
        </p>
        <span className="ui" style={{ fontSize: 13, color: 'var(--muted)' }}>
          {meta}
        </span>{' '}
        {national && <span className="tag">national</span>}
      </div>
    </div>
  );
}

export function ContributionWindow() {
  return (
    <Window winKey="contribution" seoTitle="Contributions">
      <div className="winbody body">
        <p className="ui" style={{ fontSize: 15, color: 'var(--muted)', margin: '0 0 6px' }}>
          National, industry, and institutional contributions.
        </p>
        <div className="frow" style={{ borderTop: 'none', alignItems: 'flex-start' }}>
          <div style={{ flex: '1 1 100%' }}>
            <p className="px" style={{ fontSize: 12, margin: '0 0 4px' }}>
              CS-Transfer2026: Artificial Intelligence & Data Management
            </p>
            <span className="ui" style={{ fontSize: 13, color: 'var(--muted)' }}>
              ACM CCECC · April 2026
            </span>{' '}
            <span className="tag">national</span>
          </div>
        </div>
        <ContribRow
          title="CS-Transfer2026: Cybersecurity & Society, Ethics, and the Profession"
          meta="ACM CCECC · April 2026"
          national
        />
        <ContribRow title="AP Cybersecurity Curriculum Evaluation" meta="AP Reader / Contributor · 2026" national />
        <ContribRow
          title="Cybersecurity Program Update & CTE Pathway Alignment"
          meta="College of Southern Nevada · April 2026"
        />
        <ContribRow title="CSN Computing & IT Advisory Committee" meta="Industry collaboration · May 2026" />
        <div style={{ marginTop: 14 }}>
          <Link to="/classic/contributions" style={linkMuted}>
            All contributions ↗
          </Link>
        </div>
      </div>
    </Window>
  );
}

/* --------------------------------------------------------- Student Success */
function RankRow({ title, meta, rank }: { title: string; meta: string; rank: string }) {
  return (
    <div className="frow" style={{ justifyContent: 'space-between', gap: 12 }}>
      <div style={{ flex: '1 1 300px', minWidth: 0 }}>
        <p className="px" style={{ fontSize: 12, margin: '0 0 4px' }}>
          {title}
        </p>
        <span className="ui" style={{ fontSize: 13, color: 'var(--muted)' }}>
          {meta}
        </span>
      </div>
      <span className="px" style={{ fontSize: 16, flex: '0 0 auto' }}>
        {rank}
      </span>
    </div>
  );
}

export function StudentsWindow() {
  return (
    <Window winKey="students" seoTitle="Student Success">
      <div className="winbody body">
        <p className="px" style={{ fontSize: 12, margin: '0 0 6px' }}>
          CSN CTF Squad — Faculty Coach & Mentor
        </p>
        <p className="ui" style={{ fontSize: 14, margin: '0 0 10px' }}>
          Trained CSN students for the Spring and Fall 2026 National Cyber League seasons across the full range
          of competition skill areas.
        </p>
        <div className="frow" style={{ borderTop: 'none', justifyContent: 'space-between', gap: 12 }}>
          <div style={{ flex: '1 1 300px', minWidth: 0 }}>
            <p className="px" style={{ fontSize: 12, margin: '0 0 4px' }}>
              NCL — College Power Ranking
            </p>
            <span className="ui" style={{ fontSize: 13, color: 'var(--muted)' }}>
              Fall 2026 · among 500+ colleges · team #25 · individual #28 · participation #17
            </span>
          </div>
          <span className="px" style={{ fontSize: 16, flex: '0 0 auto' }}>
            #18 nationally
          </span>
        </div>
        <RankRow
          title="NCL — College Power Ranking"
          meta="Spring 2026 · among ~500 colleges & universities"
          rank="#59 nationally"
        />
        <RankRow title="NCL — CSN Team Placement" meta="Spring 2026" rank="#56 nationally" />
        <p className="px" style={{ fontSize: 11, margin: '16px 0 6px', color: 'var(--teal)' }}>
          Skill areas trained
        </p>
        <Tags
          items={[
            'Digital forensics',
            'Network defense',
            'OSINT',
            'Cryptography',
            'Web security',
            'Incident response',
            'Log analysis',
            'Password security',
            'Applied problem solving',
          ]}
        />
      </div>
    </Window>
  );
}

/* ----------------------------------------------------------- Public Relations */
function PrRow({ title, meta, href, action }: { title: string; meta: string; href: string; action: string }) {
  return (
    <div className="frow" style={{ justifyContent: 'space-between', gap: 12 }}>
      <div style={{ flex: '1 1 300px', minWidth: 0 }}>
        <p className="px" style={{ fontSize: 12, margin: '0 0 4px' }}>
          {title}
        </p>
        <span className="ui" style={{ fontSize: 13, color: 'var(--muted)' }}>
          {meta}
        </span>
      </div>
      <a href={href} target="_blank" rel="noopener" style={{ fontSize: 18, flex: '0 0 auto' }}>
        {action}
      </a>
    </div>
  );
}

export function PrWindow() {
  return (
    <Window winKey="pr" seoTitle="Public Relations">
      <div className="winbody body">
        <p className="ui" style={{ fontSize: 15, color: 'var(--muted)', margin: '0 0 6px' }}>
          Interviews, media, and writing on cybersecurity education.
        </p>
        <div className="frow" style={{ borderTop: 'none', justifyContent: 'space-between', gap: 12 }}>
          <div style={{ flex: '1 1 300px', minWidth: 0 }}>
            <p className="px" style={{ fontSize: 12, margin: '0 0 4px' }}>
              Insomniac Television Interview
            </p>
            <span className="ui" style={{ fontSize: 13, color: 'var(--muted)' }}>
              NBC Channel 3, Las Vegas · Apr 2026 · CSN program, Faraday cage, NCL, Linux
            </span>
          </div>
          <a href="https://youtu.be/7h8iM3HTLyY" target="_blank" rel="noopener" style={{ fontSize: 18, flex: '0 0 auto' }}>
            watch ↗
          </a>
        </div>
        <PrRow
          title="NICE Competitions Subgroup Podcast"
          meta="CyberFed · competition-based learning, NCL, cyber clubs"
          href="https://youtu.be/P1vFL0_6PJU"
          action="listen ↗"
        />
        <PrRow
          title={'Cybersecurity: The New "I Don\'t Know" Degree'}
          meta="LinkedIn article · 2026"
          href="https://www.linkedin.com/pulse/cybersecurity-new-i-dont-know-degree-lily-morningstar-ytshc/"
          action="read ↗"
        />
        <PrRow
          title="What 7,500 Students Taught Me About Closing the Cybersecurity Gap"
          meta="LinkedIn article · 2026"
          href="https://www.linkedin.com/pulse/what-7500-students-taught-me-closing-cybersecurity-gap-morningstar-xmikc/"
          action="read ↗"
        />
      </div>
    </Window>
  );
}

/* --------------------------------------------------------------- Research */
export function ResearchWindow() {
  return (
    <Window winKey="research" seoTitle="Research">
      <div className="winbody body">
        <p className="px" style={{ fontSize: 11, margin: '0 0 6px', color: 'var(--teal)' }}>
          Research in Development
        </p>
        <p className="px" style={{ fontSize: 13, margin: '0 0 5px' }}>
          Women in Cybersecurity Competitions
        </p>
        <p className="ui" style={{ fontSize: 14, margin: '0 0 12px' }}>
          Examining the experiences and performance of women in cybersecurity competitions — the
          relationships among team composition, self-efficacy, impostor phenomenon, and individual
          performance.
        </p>
        <p className="px" style={{ fontSize: 11, margin: '0 0 6px', color: 'var(--teal)' }}>
          Research interests
        </p>
        <Tags
          items={[
            'AI in education',
            'Cybersecurity education',
            'Women in cybersecurity',
            'CTF participation',
            'Self-efficacy',
            'Gamification',
            'Experiential learning',
            'Accessibility & UDL',
            'Learning analytics',
          ]}
        />
        <p className="px" style={{ fontSize: 11, margin: '16px 0 6px', color: 'var(--teal)' }}>
          Doctoral preparation
        </p>
        <Tags
          items={[
            'Curriculum theory',
            'Instructional design',
            'Learning sciences',
            'Research methods',
            'Quantitative',
            'Qualitative',
            'Mixed-methods',
          ]}
        />
        <p className="ui" style={{ fontSize: 13, color: 'var(--muted)', margin: '14px 0 0' }}>
          Publications & presentations forthcoming.
        </p>
      </div>
    </Window>
  );
}

/* --------------------------------------------------------------------- CV */
export function CvWindow() {
  return (
    <Window winKey="cv" seoTitle="CV">
      <div className="winbody body">
        <p className="px" style={{ fontSize: 13, margin: '0 0 8px' }}>
          Curriculum Vitae
        </p>
        <p className="ui" style={{ fontSize: 15, color: 'var(--muted)', margin: '0 0 14px' }}>
          Professor of Cybersecurity & Digital Forensics · College of Southern Nevada · Doctoral
          student, UNLV.
        </p>
        <p className="px" style={{ fontSize: 11, margin: '0 0 6px', color: 'var(--teal)' }}>
          Highlights
        </p>
        <Tags
          items={[
            '7+ years teaching',
            '12 courses built/redesigned',
            '336 PD hours',
            '24 certificates',
            'NCL #18 college (Fall 2026)',
          ]}
        />
        <div style={{ marginTop: 18, display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <a
            href={asset('documents/Lily-Morningstar-CV.pdf')}
            target="_blank"
            rel="noopener"
            className="btn def"
          >
            ▸ Download CV (PDF)
          </a>
          <Link to="/classic/cv" className="btn blue">
            Full CV on classic site ↗
          </Link>
        </div>
      </div>
    </Window>
  );
}

/* --------------------------------------------------------------- Not Found */
export function NotFoundWindow() {
  const { openWindow } = useOs();
  return (
    <section className="winframe win" aria-label="Not found">
      <div className="tb">
        <span className="ttl">404 — file not found</span>
      </div>
      <div className="winbody body">
        <p className="px" style={{ fontSize: 14, margin: '0 0 10px' }}>
          Oops. 🗂️
        </p>
        <p className="ui" style={{ fontSize: 15, margin: '0 0 16px' }}>
          That window doesn't exist on this desktop. It may have been moved to the Trash.
        </p>
        <button type="button" className="btn def" onClick={() => openWindow('about')}>
          ▸ Back to desktop
        </button>
      </div>
    </section>
  );
}
