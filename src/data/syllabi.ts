/**
 * Course syllabi shown in the desktop's Syllabi folder.
 *
 * EACH SEMESTER (owner):
 *   1. Put the PDFs in public/documents/syllabi/, e.g.
 *        public/documents/syllabi/2027-spring/CIT-173.pdf
 *   2. Add one entry per syllabus below (newest semester first is fine — the
 *      folder sorts by `termOrder` anyway).
 *   3. Drop or keep older semesters as you like; set public: false to hide one
 *      without deleting it.
 *
 * PDFs open inside the desktop's Safari window, so visitors never leave the site.
 */
export interface Syllabus {
  /** Course code, e.g. 'CIT 173'. */
  course: string;
  /** Course title, e.g. 'Introduction to Linux'. */
  title: string;
  /** Display term, e.g. 'Spring 2027'. */
  term: string;
  /** Sort key: YYYY + season number (1 Spring, 2 Summer, 3 Fall), e.g. 20271. */
  termOrder: number;
  /** PDF path relative to the site root, e.g. 'documents/syllabi/2027-spring/CIT-173.pdf'. */
  file: string;
  public: boolean;
}

export const syllabi: Syllabus[] = [
  // Example — copy, fill in, and set public: true:
  // {
  //   course: 'CIT 173',
  //   title: 'Introduction to Linux',
  //   term: 'Spring 2027',
  //   termOrder: 20271,
  //   file: 'documents/syllabi/2027-spring/CIT-173.pdf',
  //   public: true,
  // },
];

/** Public syllabi grouped by term, newest term first. */
export function syllabiByTerm(list: Syllabus[] = syllabi): Array<{ term: string; items: Syllabus[] }> {
  const visible = list.filter((s) => s.public).sort((a, b) => b.termOrder - a.termOrder);
  const groups: Array<{ term: string; items: Syllabus[] }> = [];
  for (const s of visible) {
    const g = groups.find((x) => x.term === s.term);
    if (g) g.items.push(s);
    else groups.push({ term: s.term, items: [s] });
  }
  for (const g of groups) g.items.sort((a, b) => a.course.localeCompare(b.course));
  return groups;
}
