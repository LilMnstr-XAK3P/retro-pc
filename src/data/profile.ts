import type { SocialLink } from './types';

/**
 * Core professional identity. Edit this file to update the name, titles,
 * biography, contact information, and social links shown across the site.
 */
export type EmailKey = 'professor' | 'sales' | 'help' | 'info';
export interface EmailBox {
  key: EmailKey;
  label: string;
  purpose: string;
  addressEnc: string;
}

export const profile = {
  name: 'Professor Lily Morningstar',
  shortName: 'Lily Morningstar',
  // Title per CV (2026): appointed 2019, tenured 2023; serves as lead faculty.
  primaryTitle: 'Professor of Cybersecurity and Digital Forensics',
  institution: 'College of Southern Nevada',
  doctoralProgram:
    'Doctoral Student in Curriculum and Instruction, Interaction & Media Sciences — University of Nevada, Las Vegas',
  focusStatement:
    'Cybersecurity Education | Linux | Digital Forensics | Artificial Intelligence | Curriculum Innovation',
  /** Year she began teaching cybersecurity at CSN. Drives the
   *  "years teaching cybersecurity" statistic — edit if incorrect. */
  teachingSince: 2019,
  /** The site's own @lilmnstr.com mailboxes (never the work or personal
   *  address). Each is stored BASE64-ENCODED (addressEnc) so the raw address
   *  never appears in the page source / bundle / public repo; it is decoded
   *  only at runtime inside a click handler — see src/lib/contact.ts +
   *  ContactButton. Look one up with emailEnc('sales') etc.
   *  To encode a new one:  printf 'name@lilmnstr.com' | base64 */
  emails: [
    { key: 'professor', label: 'Professor', purpose: 'Teaching, talks, research and collaboration', addressEnc: 'cHJvZmVzc29yQGxpbG1uc3RyLmNvbQ==' },
    { key: 'sales', label: 'Sales', purpose: 'Workshops, course builds and other services', addressEnc: 'c2FsZXNAbGlsbW5zdHIuY29t' },
    { key: 'help', label: 'Help', purpose: 'Support for my apps, games and this site', addressEnc: 'aGVscEBsaWxtbnN0ci5jb20=' },
    { key: 'info', label: 'Info', purpose: 'General questions and permissions', addressEnc: 'aW5mb0BsaWxtbnN0ci5jb20=' },
  ] as EmailBox[],
  /** Campus office contact. Public office location; the phone is likewise
   *  base64-encoded (phoneEnc). Set office: null to hide the office section. */
  office: {
    campus: 'North Las Vegas Campus',
    building: 'Arberry Telecom Building',
    room: 'Office 2721',
    address: '3200 E. Cheyenne Ave, North Las Vegas, NV 89030',
    phoneEnc: 'NzAyLjY1MS4yNjUz',
  },
  /** "AI Today" news site (LilMnstR-XAK3P/ai-today on GitHub Pages), shown
   *  inside Safari by the desktop News icon. Set to '' to show a "coming soon"
   *  page instead. */
  newsUrl: 'https://lilmnstr-xak3p.github.io/ai-today/' as string,
  /** CSN STUDENT office hours only (Microsoft Bookings, in person or Teams).
   *  Shown as "CSN Office Hours" — kept separate from the public booking app.
   *  Set to '' to hide the student links. */
  bookingUrl:
    'https://bookings.cloud.microsoft/book/MorningstarOfficeHours@student.csn.edu/?ismsaljsauthenabled',
  /** Public booking app (book.lilmnstr.com: services, demos, collaborations,
   *  Google Meet). Everything that isn't CSN office hours books here. */
  personalBookingUrl: 'https://book.lilmnstr.com' as string,
  /** Same app without its own menu bar/dock, for showing inside Safari. */
  personalBookingEmbedUrl: 'https://book.lilmnstr.com/?embed=1' as string,
  /** Path (relative to the site base) of the professional headshot.
   *  Add the image at public/images/headshot.jpg, then set this to
   *  'images/headshot.jpg'. While empty, a styled placeholder is shown. */
  headshot: 'images/headshot.jpg',
  bio: `Professor Lily Morningstar is a Lead Cybersecurity Faculty member at the College of Southern Nevada and a doctoral student in Curriculum and Instruction, with a specialization in Interaction and Media Sciences, at the University of Nevada, Las Vegas. She specializes in cybersecurity education, Linux systems administration, digital forensics, artificial intelligence integration, and workforce-aligned curriculum development.

Professor Morningstar has led the redesign of multiple cybersecurity degree pathways; developed innovative courses in cloud security, ethical hacking, and digital forensics; and actively contributes to national computing education initiatives through the Association for Computing Machinery Committee for Computing Education in Community Colleges. Her professional activities include AI curriculum evaluation, faculty development in AI fluency and responsible AI, and collaboration with industry and academic partners to strengthen cybersecurity education.

As coach of the CSN CTF Squad, she mentors students in national cybersecurity competitions, helping them achieve top national rankings. Her research and professional interests focus on AI-enhanced learning, gamification, experiential cybersecurity education, and preparing students for the evolving AI-enabled workforce.`,
  introSummary:
    'Working at the intersection of cybersecurity, artificial intelligence, and curriculum leadership — designing workforce-aligned degree pathways, integrating responsible AI into higher education, and coaching students to national success in cybersecurity competitions.',
  professionalPhilosophy:
    'Education should prepare students for the workforce they will actually enter. That means curriculum grounded in industry certifications and real tooling, honest engagement with emerging technology such as AI, and programs designed around measurable student outcomes rather than tradition.',
  teachingPhilosophy:
    'Students learn cybersecurity by doing Cyber and practice Security. Hands-on labs, Capture-the-Flag challenges, simulations, and reflection-driven assessment turn abstract concepts into durable skills — and gamified, experiential learning builds the confidence and self-efficacy students need to persist in the field.',
  affiliations: [
    'ACM Committee for Computing Education in Community Colleges (CCECC) — Contributor (2026)',
    'AP Reader — AP Cybersecurity Pilot Program, Contributor (2026)',
    'CAE in Cybersecurity Community — Regular Participant (2025–Present)',
    'National Cyber League — Faculty Coach',
    "Women's Society of Cyberjutsu (member since 2017; volunteer)",
    'WiCyS (Women in CyberSecurity)', // TODO (owner): CV reads "WyCiS" — confirm exact organization name
    'Information Systems Security Association (ISSA)',
  ],
} as const;

/**
 * Social and scholarly profile links.
 * Leave url: '' for accounts not yet supplied — blank entries are hidden
 * from the site automatically. Do not guess URLs.
 */
export const socialLinks: SocialLink[] = [
  {
    id: 'linkedin',
    label: 'LinkedIn',
    url: 'https://www.linkedin.com/in/lily-morningstar-7532a8124',
  },
  { id: 'github', label: 'GitHub', url: 'https://github.com/LilMnstr-XAK3P' },
  { id: 'orcid', label: 'ORCID', url: 'https://orcid.org/0009-0002-3587-4835' },
  { id: 'scholar', label: 'Google Scholar', url: '' }, // TODO: owner to supply
  { id: 'researchgate', label: 'ResearchGate', url: '' }, // TODO: owner to supply
];

/** Base64-encoded address of one site mailbox (see profile.emails). */
export function emailEnc(key: EmailKey): string {
  return profile.emails.find((e) => e.key === key)?.addressEnc ?? '';
}
