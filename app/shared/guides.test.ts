import { describe, expect, it } from 'vitest';

import { exams } from './content';
import {
  compareGuides,
  examAsOf,
  guideLabel,
  isGuideOf,
  isLatestGuide,
  markdownForGuide,
  sectionCode,
  weightLabel,
} from './guides';
import type { Exam } from './types';

const professional = exams.find((e) => e.id === 'professional') as Exam;
const JULY = '2026-07-03';
const OCT = '2026-10-09';

describe('examAsOf', () => {
  it('is the latest guide by default and for an unknown version', () => {
    expect(examAsOf(professional)).toBe(professional);
    expect(examAsOf(professional, '1999-01-01')).toBe(professional);
    expect(professional.guide).toBe(OCT);
  });

  it('shows an earlier guide with its own sections, numbering and item count', () => {
    const july = examAsOf(professional, JULY);
    expect(july.guide).toBe(JULY);
    expect(july.items).toBe(59);
    expect(july.sections.map((s) => s.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(july.sections.find((s) => s.id === 'PRO-S5')?.number).toBe(5);
    expect(professional.sections.find((s) => s.id === 'PRO-S5')?.number).toBe(4);
    expect(july.sections.find((s) => s.id === 'PRO-S3')?.title).toBe('Data Transformation, Cleansing, and Quality');
    expect(professional.sections.find((s) => s.id === 'PRO-S3')?.title).toBe('Data Manipulation');
  });

  it('knows which versions exist and which is latest', () => {
    expect(isGuideOf(professional, JULY)).toBe(true);
    expect(isGuideOf(professional, '2026-01-01')).toBe(false);
    expect(isLatestGuide(professional, OCT)).toBe(true);
    expect(isLatestGuide(professional, JULY)).toBe(false);
  });
});

describe('labels', () => {
  it('names a guide by month', () => {
    expect(guideLabel(OCT)).toBe('October 2026');
    expect(guideLabel('not-a-date')).toBe('not-a-date');
  });

  it('codes the parts of a merged section', () => {
    const [s2, s4] = professional.sections.filter((s) => s.number === 2);
    expect([sectionCode(s2), sectionCode(s4)]).toEqual(['S2a', 'S2b']);
    expect(sectionCode(professional.sections[0])).toBe('S1');
    expect(weightLabel(professional.sections[0])).toBe('23% of the exam');
    expect(weightLabel(s2)).toBe('part of §2, 12% of the exam');
  });
});

describe('compareGuides', () => {
  const changes = compareGuides(professional, JULY, OCT);
  const ids = (kind: string) => changes.filter((c) => c.kind === kind).map((c) => c.id);

  it('lists added, reworded and dropped objectives', () => {
    expect(ids('added')).toEqual(
      expect.arrayContaining(['PRO-S1-O12', 'PRO-S2-O3', 'PRO-S2-O4', 'PRO-S3-O3', 'PRO-S3-O4', 'PRO-S6-O6', 'PRO-S6-O7']),
    );
    expect(ids('dropped').sort()).toEqual(
      ['PRO-S10-O2', 'PRO-S10-O3', 'PRO-S2-O2', 'PRO-S4-O3', 'PRO-S5-O2', 'PRO-S6-O3', 'PRO-S9-O3'].sort(),
    );
    expect(ids('reworded')).toContain('PRO-S7-O2');
    // Unchanged wording is not a change.
    expect(changes.map((c) => c.id)).not.toContain('PRO-S9-O1');
  });

  it('gives every dropped objective a reason', () => {
    for (const id of ids('dropped')) expect(professional.retiredNotes[id], id).toBeTruthy();
  });

  it('is empty for an unknown version', () => {
    expect(compareGuides(professional, '1999-01-01', OCT)).toEqual([]);
  });
});

// The same cases run against filter_guide in tools/tests/test_guide_versions.py.
export const FENCE_CASES: [string, string, string][] = [
  ['no fences', JULY, 'no fences'],
  ['a<!-- guide: to=2026-10-09 -->old<!-- /guide -->b', JULY, 'aoldb'],
  ['a<!-- guide: to=2026-10-09 -->old<!-- /guide -->b', OCT, 'ab'],
  ['a<!-- guide: from=2026-10-09 -->new<!-- /guide -->b', JULY, 'ab'],
  ['a<!-- guide: from=2026-10-09 -->new<!-- /guide -->b', OCT, 'anewb'],
  ['<!-- guide: from=2026-07-03 to=2026-10-09 -->x<!-- /guide -->y', JULY, 'xy'],
  ['<!-- guide: from=2026-07-03 to=2026-10-09 -->x<!-- /guide -->y', OCT, 'y'],
  ['1<!-- guide: to=2026-10-09 -->A<!-- /guide -->2<!-- guide: from=2026-10-09 -->B<!-- /guide -->3', OCT, '12B3'],
];

describe('markdownForGuide', () => {
  it.each(FENCE_CASES)('%s as of %s', (markdown, guide, expected) => {
    expect(markdownForGuide(markdown, guide)).toBe(expected);
  });
});
