import { describe, expect, it } from 'vitest';
import { syllabiByTerm, type Syllabus } from '../data/syllabi';
import { keyForPath } from '../retro/windows.config';

const s = (course: string, term: string, termOrder: number, pub = true): Syllabus => ({
  course,
  title: course,
  term,
  termOrder,
  file: `documents/syllabi/${termOrder}/${course}.pdf`,
  public: pub,
});

describe('Syllabi folder', () => {
  it('groups by term, newest term first, courses A→Z, hiding non-public', () => {
    const groups = syllabiByTerm([
      s('CIT 173', 'Fall 2026', 20263),
      s('CSEC 110', 'Spring 2027', 20271),
      s('CIT 112', 'Spring 2027', 20271),
      s('CIT 999', 'Spring 2027', 20271, false),
    ]);
    expect(groups.map((g) => g.term)).toEqual(['Spring 2027', 'Fall 2026']);
    expect(groups[0].items.map((x) => x.course)).toEqual(['CIT 112', 'CSEC 110']);
  });

  it('has its own window route', () => {
    expect(keyForPath('/syllabi')).toBe('syllabi');
  });
});
