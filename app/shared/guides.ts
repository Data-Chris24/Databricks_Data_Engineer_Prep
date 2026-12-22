/**
 * Exam guide versions.
 *
 * Databricks republishes an exam guide when the exam changes. exams.json keeps
 * every version the repo has tracked (Exam.versions, oldest first), so a
 * learner can study - or look back at - the exam as any of them printed it.
 * The Exam's own fields are always the latest version.
 */

import type { Exam, GuideVersionSnapshot, ObjectiveSummary, SectionSummary } from './types';

/** The exam as one guide version printed it; the latest when `guide` is unset or unknown. */
export function examAsOf(exam: Exam, guide?: string | null): Exam {
  const v = exam.versions.find((x) => x.guide === guide);
  if (!v || v.guide === exam.guide) return exam;
  return { ...exam, guide: v.guide, items: v.items, sections: v.sections };
}

export function isGuideOf(exam: Exam, guide: string): boolean {
  return exam.versions.some((v) => v.guide === guide);
}

export function isLatestGuide(exam: Exam, guide: string): boolean {
  return exam.versions[exam.versions.length - 1]?.guide === guide;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "2026-10-09" -> "October 2026", the way people name an exam version. */
export function guideLabel(guide: string): string {
  const m = /^(\d{4})-(\d{2})-\d{2}$/.exec(guide);
  if (!m) return guide;
  return `${MONTHS[Number(m[2]) - 1] ?? m[2]} ${m[1]}`;
}

/** "S2", or "S2a" / "S2b" for the parts of a guide section made of several units. */
export function sectionCode(s: Pick<SectionSummary, 'number' | 'part'>): string {
  return s.part ? `S${s.number}${String.fromCharCode(96 + s.part)}` : `S${s.number}`;
}

/**
 * A section's share of the exam as a learner reads it: "23% of the exam", or for
 * a part of a merged section "part of §2, 12% of the exam" - the guide weights
 * the section, not its parts.
 */
export function weightLabel(s: Pick<SectionSummary, 'weight' | 'part' | 'number' | 'guideWeight'>): string {
  if (!s.part) return `${s.weight}% of the exam`;
  return `part of §${s.number}, ${s.guideWeight}% of the exam`;
}

const GUIDE_FENCE_RE = /<!--\s*(\/?)guide\b(.*?)-->/g;
const FENCE_ATTR_RE = /(from|to)=(\d{4}-\d{2}-\d{2})/g;

/**
 * A note as one guide version reads it. Authors fence version-specific passages
 * with `<!-- guide: from=YYYY-MM-DD to=YYYY-MM-DD -->` ... `<!-- /guide -->`
 * (either bound; `to` is exclusive); passages outside the version are removed.
 * Mirrors filter_guide in tools/build_app_content.py - keep the two in step.
 */
export function markdownForGuide(markdown: string, guide: string): string {
  let out = '';
  let pos = 0;
  let keep = true;
  for (const m of markdown.matchAll(GUIDE_FENCE_RE)) {
    const at = m.index ?? 0;
    if (keep) out += markdown.slice(pos, at);
    if (m[1]) {
      keep = true;
    } else {
      const attrs = Object.fromEntries([...m[2].matchAll(FENCE_ATTR_RE)].map((a) => [a[1], a[2]]));
      keep = (attrs.from ?? guide) <= guide && (attrs.to === undefined || guide < attrs.to);
    }
    pos = at + m[0].length;
  }
  if (keep) out += markdown.slice(pos);
  return out;
}

export type ChangeKind = 'added' | 'reworded' | 'dropped';

export interface ObjectiveChange {
  kind: ChangeKind;
  id: string;
  /** The section it sits in: the newer version's, or the older one's when dropped. */
  section: SectionSummary;
  before: ObjectiveSummary | null;
  after: ObjectiveSummary | null;
}

function objectivesOf(v: GuideVersionSnapshot): Map<string, { o: ObjectiveSummary; s: SectionSummary }> {
  return new Map(v.sections.flatMap((s) => s.objectives.map((o) => [o.id, { o, s }] as const)));
}

/** What changed between two guide versions, objective by objective, in the newer guide's order. */
export function compareGuides(exam: Exam, from: string, to: string): ObjectiveChange[] {
  const a = exam.versions.find((v) => v.guide === from);
  const b = exam.versions.find((v) => v.guide === to);
  if (!a || !b) return [];
  const before = objectivesOf(a);
  const after = objectivesOf(b);
  const changes: ObjectiveChange[] = [];
  for (const [id, { o, s }] of after) {
    const old = before.get(id);
    if (!old) changes.push({ kind: 'added', id, section: s, before: null, after: o });
    else if (old.o.text !== o.text) changes.push({ kind: 'reworded', id, section: s, before: old.o, after: o });
  }
  for (const [id, { o, s }] of before) {
    if (!after.has(id)) changes.push({ kind: 'dropped', id, section: s, before: o, after: null });
  }
  return changes;
}
