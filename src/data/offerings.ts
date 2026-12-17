/**
 * Services catalog: what Lily offers, shown in the desktop's Services window
 * as "software" listings. Edit freely; order here is the order shown.
 *
 * status:
 *   'open'    → "Accepting bookings"   (button: Enquire)
 *   'limited' → "Limited seats"        (button: Enquire)
 *   'soon'    → "Coming soon"          (button: Join waitlist)
 */
export type OfferingStatus = 'open' | 'limited' | 'soon';

export interface Offering {
  id: string;
  /** Short badge code shown in the icon, e.g. 'AI', 'SCO'. */
  code: string;
  title: string;
  version: string;
  /** Length, e.g. 'Half day'. Optional. */
  duration?: string;
  kind: string;
  /** e.g. 'CourseCraft' → "Powered by CourseCraft" (opens in Safari). */
  poweredBy?: { name: string; url: string };
  requires: string;
  description: string;
  tags: string[];
  status: OfferingStatus;
}

export interface OfferingCategory {
  id: string;
  title: string;
  items: Offering[];
}

export const offeringCategories: OfferingCategory[] = [
  {
    id: 'workshops',
    title: 'Workshops',
    items: [
      {
        id: 'ai-essentials',
        code: 'AI',
        title: 'AI Essentials for Faculty',
        version: '2026',
        duration: '90 min to full day',
        kind: 'Workshop',
        requires: 'Curious faculty · any LMS · coffee recommended',
        description:
          'Faculty leave with AI-built outcomes, a rubric and one assignment redesigned for the AI era.',
        tags: ['AI literacy', 'Hands-on', 'Virtual / On-site'],
        status: 'open',
      },
      {
        id: 'scorm-studio',
        code: 'SCO',
        title: 'SCORM Studio',
        version: '1.0',
        duration: 'Half day',
        kind: 'Workshop',
        requires: 'An idea · zero coding skills',
        description:
          'Go from idea to a working interactive SCORM module in your LMS in a single session.',
        tags: ['SCORM', 'Interactive', 'AI-assisted'],
        status: 'open',
      },
      {
        id: 'course-design-lab',
        code: 'LAB',
        title: 'Course Design Lab',
        version: '2026',
        duration: '4–6 weeks',
        kind: 'Cohort',
        requires: 'One real course · up to 20 faculty',
        description:
          'Rebuild a course with AI, from aligned outcomes and engaging activities to AI feedback and an integrity-ready policy.',
        tags: ['Cohort', 'Coaching', 'Course redesign'],
        status: 'limited',
      },
      {
        id: 'train-the-trainer',
        code: 'T3',
        title: 'Train-the-Trainer',
        version: '1.0',
        duration: 'Multi-session',
        kind: 'Certification',
        requires: 'Your future in-house AI champions',
        description:
          'Certify your own facilitators to run AI workshops, with every material included.',
        tags: ['Scalable', 'Licensed materials'],
        status: 'open',
      },
    ],
  },
  {
    id: 'course-builds',
    title: 'Course Builds',
    items: [
      {
        id: 'launchready-shell',
        code: 'RDY',
        title: 'LaunchReady Course Shell',
        version: '1.0',
        kind: 'Course template',
        poweredBy: { name: 'CourseCraft', url: 'https://www.coursecraft.build/' },
        requires: 'Canvas, Blackboard, D2L or Moodle · your content',
        description:
          'A complete, accessible course framework with modules, rubrics, an AI policy and fill-in AI prompts. You bring the content.',
        tags: ['Canvas', 'IMSCC', 'UDL', 'Accessible'],
        status: 'soon',
      },
      {
        id: 'ai-ready-redesign',
        code: 'R+',
        title: 'AI-Ready Course Redesign',
        version: 'Pro',
        kind: 'Bundle',
        requires: 'A department ready to level up',
        description:
          'A LaunchReady shell, a faculty workshop and 30 days of support in one package.',
        tags: ['Shell + Training + Support'],
        status: 'open',
      },
    ],
  },
  {
    id: 'creative-strategy',
    title: 'Creative & Strategy',
    items: [
      {
        id: 'concept-sprint',
        code: '!?',
        title: 'Concept Sprint',
        version: '∞',
        duration: '1–2 weeks',
        kind: 'Creative direction',
        requires: 'Allergy to cookie-cutter design',
        description:
          "Two or three original concepts, with mockups, for a course, learning app or site that doesn't look like everyone else's. This desktop is a live example.",
        tags: ['Original', 'Mockups', 'UX'],
        status: 'open',
      },
      {
        id: 'ai-consulting',
        code: 'AI',
        title: 'AI Consulting',
        version: '2026',
        kind: 'Advisory',
        requires: 'A program or team facing AI decisions',
        description:
          'AI strategy, policy and integration for programs and teams, from someone who has done it from inside a college.',
        tags: ['Strategy', 'Policy', 'Rollout'],
        status: 'open',
      },
      {
        id: 'speaking',
        code: 'MIC',
        title: 'Speaking',
        version: 'Live',
        kind: 'Keynote / Talk',
        requires: 'A stage, a Zoom link or a conference room',
        description:
          'Keynotes and talks on AI, security and education that leave audiences with something to do on Monday.',
        tags: ['Keynote', 'Panel', 'Conference'],
        status: 'open',
      },
    ],
  },
];

export const STATUS_LABEL: Record<OfferingStatus, string> = {
  open: 'Accepting bookings',
  limited: 'Limited seats',
  soon: 'Coming soon',
};

export const CTA_LABEL: Record<OfferingStatus, string> = {
  open: 'Enquire ▸',
  limited: 'Enquire ▸',
  soon: 'Join waitlist ▸',
};
