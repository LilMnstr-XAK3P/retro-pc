import { projects } from './projects';
import type { Project } from './types';

export type App = Pick<
  Project,
  'id' | 'title' | 'description' | 'technologies' | 'outcomes' | 'status'
> & {
  url: string;
  launch: 'safari' | 'external' | 'github';
};

const externalDemos = new Set([
  'mission-ai-ready',
  'cybertober-lied',
  'cybertober-csn',
  'linux-plus-exam',
]);

// Keep Apps-only links separate from the embedded Safari bookmarks.
export const apps: App[] = [
  {
    id: 'terminal-talk',
    title: 'Terminal Talk',
    description: 'Learn Linux with Shell and Bash through stories and hands-on command practice.',
    technologies: ['Linux', 'Command line'],
    status: 'active',
    url: 'https://terminaltalk.org/',
    launch: 'external',
  },
  {
    id: 'coursecraft',
    title: 'CourseCraft',
    description: 'Build a course shell with a syllabus, lessons, and assessments in CourseCraft.',
    technologies: ['Course design', 'Education'],
    status: 'active',
    url: 'https://coursecraft.build/',
    launch: 'external',
  },
  ...projects.flatMap<App>((project) => {
    if (!project.public) return [];
    if (
      project.id === 'scorm-blum-linux-plus' &&
      project.visibility === 'public' &&
      project.repoUrl
    ) {
      return [
        { ...project, title: 'SCORM-Blum-Linux-Plus', url: project.repoUrl, launch: 'github' },
      ];
    }
    if (!project.demoUrl) return [];
    return [
      {
        ...project,
        url: project.demoUrl,
        launch: externalDemos.has(project.id) ? 'external' : 'safari',
      },
    ];
  }),
];
