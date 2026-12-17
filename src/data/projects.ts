import type { Project } from './types';

/**
 * Project cards shown on the AI Leadership page (tag 'ai') and anywhere
 * featured projects appear.
 *
 * An entry with a `demoUrl` also appears in the retro desktop's Apps window,
 * where it runs as a live page inside Safari.
 *
 * TODO (owner): review the short descriptions below — they are written
 * from repository names and should be refined with real project details,
 * outcomes, and screenshots (add images under public/images/projects/).
 */
export const projects: Project[] = [
  {
    id: 'scorm-linux-labs',
    title: 'SCORM Linux Labs',
    status: 'active',
    description:
      'Autograded SCORM Linux practice labs for CIT 173, built to support students who lack access to dedicated computing resources and to give instructors a consistent, automated grading process.',
    technologies: ['SCORM', 'JavaScript', 'HTML', 'Instructional design'],
    outcomes: ['Reusable lab modules deployed in CSN Linux courses'],
    repoUrl: 'https://github.com/LilMnstr-XAK3P/SCORM-Linux-Labs',
    visibility: 'public',
    tags: ['ai', 'linux', 'scorm', 'simulation'],
    featured: true,
    public: true,
  },
  {
    id: 'scorm-blum-linux-plus',
    title: "SCORM Blum's Linux+ Prep Practice Labs",
    status: 'active',
    description:
      "Autograded SCORM practice labs following Blum's Linux+ preparation material, extending the CIT 173 lab series with CompTIA Linux+ certification-focused practice.",
    technologies: ['SCORM', 'JavaScript', 'Instructional design'],
    repoUrl: 'https://github.com/LilMnstr-XAK3P/SCORM-Blum-Linux-Plus',
    visibility: 'public',
    tags: ['ai', 'linux', 'scorm', 'certification'],
    public: true,
  },
  {
    id: 'scorm-linux-final-assessment',
    title: 'SCORM Linux Final Assessment Labs',
    status: 'active',
    description: 'Autograded SCORM final-assessment labs completing the CIT 173 Linux lab series.',
    technologies: ['SCORM', 'JavaScript', 'Instructional design'],
    // No public repository link on the CV — add repoUrl when available.
    visibility: 'private',
    tags: ['ai', 'linux', 'scorm'],
    public: true,
  },
  {
    id: 'cit173-linux-map',
    title: 'CIT 173 Linux Curriculum Map',
    status: 'active',
    description:
      'Course map app for CIT 173: Introduction to Linux, aligned with UNLV curriculum and focused on CompTIA Linux+ certification preparation.',
    technologies: ['TypeScript', 'Curriculum mapping'],
    repoUrl: 'https://github.com/LilMnstr-XAK3P/cit173-linux-map',
    visibility: 'public',
    tags: ['ai', 'linux', 'curriculum'],
    public: true,
  },
  {
    id: 'degree-advisor',
    title: 'Degree Advisor',
    status: 'in-development',
    description:
      'Degree Advisor web and mobile app helping students navigate cybersecurity degree pathways, course sequencing, and specialization options.',
    technologies: ['TypeScript', 'AI', 'Retrieval-Augmented Generation'],
    repoUrl: 'https://github.com/LilMnstr-XAK3P/degree-advisor',
    demoUrl: 'https://lilmnstr-xak3p.github.io/degree-advisor/',
    visibility: 'public',
    tags: ['ai', 'curriculum', 'advising'],
    featured: true,
    public: true,
  },
  {
    id: 'mission-ai-ready',
    title: 'Mission: AI Ready',
    status: 'active',
    description:
      'A free, gamified course for educators on the safe, ethical, and effective use of generative AI in higher education. Five lessons with games, Mission Checks, optional labs, and a certificate. It runs in any browser, or in any LMS as a SCORM 1.2 package.',
    technologies: ['JavaScript', 'SCORM 1.2', 'Gamification', 'WCAG 2.2'],
    outcomes: [
      'Five lessons: understanding, safe use, ethical use, effective use, and AI leadership',
      'Games such as Hallucination Hunt, Citation Detective, and an ELIZA-style chat',
      'Learners who pass the Module 1 Checkpoint earn the title AI Champion',
    ],
    repoUrl: 'https://github.com/LilMnstR-XAK3P/ai-ready-ecourseware',
    demoUrl: 'https://lilmnstr-xak3p.github.io/ai-ready-ecourseware/courseware/index.html',
    visibility: 'public',
    tags: ['ai', 'teaching', 'ai-fluency', 'gamification'],
    featured: true,
    public: true,
  },
  {
    id: 'ai-assessment-workflows',
    title: 'AI Assessment Workflows',
    status: 'planned',
    description:
      'Assessment workflows combining model-based graders with deterministic checks for reliable, transparent AI-assisted grading.',
    technologies: ['AI evaluation', 'Model-based graders', 'Deterministic checks'],
    visibility: 'private',
    tags: ['ai', 'assessment'],
    public: true,
  },
  {
    id: 'grounded-course-assistants',
    title: 'Grounded Course Assistants',
    status: 'planned',
    description:
      'Course assistants grounded in syllabus and lab content through Retrieval-Augmented Generation, designed to answer only from verified course materials.',
    technologies: ['Retrieval-Augmented Generation', 'Vector stores', 'File Search'],
    visibility: 'private',
    tags: ['ai', 'rag', 'teaching'],
    public: true,
  },
  {
    id: 'ai-fluency-assignments',
    title: 'AI Fluency Assignments',
    status: 'planned',
    description:
      'Course assignments that build student AI fluency — delegation, description, discernment, and diligence — inside cybersecurity coursework.',
    technologies: ['AI fluency', 'Instructional design'],
    visibility: 'private',
    tags: ['ai', 'teaching', 'ai-fluency'],
    public: true,
  },
  {
    id: 'linux-plus-exam',
    title: 'Linux+ XK0-006 Practice Exam',
    status: 'active',
    // TODO (owner): refine this description.
    description: 'Practice exam simulation for the CompTIA Linux+ (XK0-006) certification.',
    technologies: ['HTML', 'JavaScript'],
    repoUrl: 'https://github.com/LilMnstR-XAK3P/Linux-Plus-Exam-SImulation',
    demoUrl: 'https://lilmnstr-xak3p.github.io/Linux-Plus-Exam-SImulation/',
    visibility: 'public',
    tags: ['linux', 'certification'],
    public: true,
  },
  {
    id: 'syllabus-scavenger-hunt',
    title: 'Syllabus Scavenger Hunt',
    status: 'active',
    description:
      'Turns course syllabi into customizable CTF-style orientation games, helping students explore essential policies, deadlines, resources, and expectations through interactive challenges.',
    technologies: ['TypeScript', 'Gamification'],
    repoUrl: 'https://github.com/LilMnstR-XAK3P/syllabi-ctf',
    demoUrl: 'https://lilmnstr-xak3p.github.io/syllabi-ctf/',
    visibility: 'public',
    tags: ['teaching', 'ctf', 'gamification'],
    public: true,
  },
  {
    id: 'cybertober-csn',
    title: 'Cybertober 2026',
    status: 'active',
    // TODO (owner): refine this description.
    description: 'The Cybertober 2026 event site for College of Southern Nevada students.',
    technologies: ['JavaScript'],
    repoUrl: 'https://github.com/LilMnstR-XAK3P/cybertober-csn',
    demoUrl: 'https://lilmnstr-xak3p.github.io/cybertober-csn/',
    visibility: 'public',
    tags: ['events', 'cybersecurity'],
    public: true,
  },
  {
    id: 'cybertober-lied',
    title: 'LIED Cybertober 2026',
    status: 'active',
    // TODO (owner): refine this description.
    description: 'The LIED Cybertober 2026 event site.',
    technologies: ['JavaScript'],
    repoUrl: 'https://github.com/LilMnstR-XAK3P/cybertober-lied-your-way',
    demoUrl: 'https://lilmnstr-xak3p.github.io/cybertober-lied-your-way/',
    visibility: 'public',
    tags: ['events', 'cybersecurity'],
    public: true,
  },
];
