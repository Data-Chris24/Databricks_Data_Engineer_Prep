import { useMemo, useState } from 'react';
import { Link } from 'react-router';

import { compareGuides, guideLabel, sectionCode, type ChangeKind } from '../../../../shared/guides';
import type { SectionSummary } from '../../../../shared/types';
import { useExam } from '../../lib/exam';

/** Guide sections, not units: the parts of a merged section count once. */
const sectionCount = (sections: SectionSummary[]) => new Set(sections.map((s) => s.number)).size;

const KIND_TITLE: Record<ChangeKind, string> = {
  added: 'New in this guide',
  reworded: 'Reworded',
  dropped: 'No longer on the exam',
};

const KIND_LEDE: Record<ChangeKind, string> = {
  added: 'Objectives the newer guide adds. Some are still being written up; they are marked.',
  reworded: 'Same objective, same ID, new wording. Your progress and questions carry over; read the new wording for what shifted.',
  dropped: 'Still here: pick the older guide in the header to study them.',
};

/**
 * What changed between two guide versions of the current exam: where each
 * section went, then objective by objective. For a learner who prepared for
 * one exam and is now studying for the next.
 */
export function GuideCompare() {
  const { examId, latest, guide, setGuide } = useExam();
  const versions = latest.versions;
  const [from, setFrom] = useState(() => (guide !== latest.guide ? guide : versions[Math.max(0, versions.length - 2)].guide));
  const [to, setTo] = useState(latest.guide);

  const older = versions.find((v) => v.guide === from);
  const newer = versions.find((v) => v.guide === to);
  const changes = useMemo(() => compareGuides(latest, from, to), [latest, from, to]);

  if (versions.length < 2 || !older || !newer) {
    return (
      <div className="page page-narrow">
        <div className="kicker">{latest.short} · exam guides</div>
        <h1 className="display">One guide so far</h1>
        <p className="lede">This exam has only one tracked guide version, {guideLabel(latest.guide)}.</p>
      </div>
    );
  }

  // Where each unit sits in each version: the section-level picture.
  const placeOf = (sections: SectionSummary[], id: string) => sections.find((s) => s.id === id);
  const units = [...new Set([...newer.sections, ...older.sections].map((s) => s.id))];

  const picker = (value: string, onChange: (g: string) => void, label: string) => (
    <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={label}>
      {[...versions].reverse().map((v) => (
        <option key={v.guide} value={v.guide}>
          {guideLabel(v.guide)}
          {v.guide === latest.guide ? ' (current)' : ''}
        </option>
      ))}
    </select>
  );

  return (
    <div className="page page-narrow guide-compare">
      <div className="kicker">{latest.short} · exam guides</div>
      <h1 className="display">What changed</h1>
      <p className="lede">
        Compare two versions of the official exam guide. Use it to see how the exam you prepared for differs from the
        one you are studying for now.
      </p>

      <div className="guide-compare-pickers">
        {picker(from, setFrom, 'Older guide')}
        <span aria-hidden="true">→</span>
        {picker(to, setTo, 'Newer guide')}
      </div>

      <p className="muted">
        {guideLabel(from)}: {older.items} questions in {sectionCount(older.sections)} sections. {guideLabel(to)}:{' '}
        {newer.items} questions in {sectionCount(newer.sections)} sections.
      </p>

      <h2>Sections</h2>
      <table className="guide-compare-table">
        <thead>
          <tr>
            <th>{guideLabel(from)}</th>
            <th>{guideLabel(to)}</th>
          </tr>
        </thead>
        <tbody>
          {units.map((id) => {
            const a = placeOf(older.sections, id);
            const b = placeOf(newer.sections, id);
            const cell = (s: SectionSummary | undefined) =>
              s ? (
                <>
                  <span className="section-code">{sectionCode(s)}</span>{' '}
                  {s.part && s.title !== s.guideTitle ? `${s.guideTitle}: ${s.title}` : s.title}{' '}
                  <span className="muted">· {s.part ? `${s.guideWeight}% together` : `${s.weight}%`}</span>
                </>
              ) : (
                <span className="muted">not in this guide</span>
              );
            return (
              <tr key={id}>
                <td>{cell(a)}</td>
                <td>{cell(b)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      {(['added', 'reworded', 'dropped'] as ChangeKind[]).map((kind) => {
        const items = changes.filter((c) => c.kind === kind);
        if (!items.length) return null;
        return (
          <section key={kind}>
            <h2>
              {KIND_TITLE[kind]} <span className="muted">({items.length})</span>
            </h2>
            <p className="muted">{KIND_LEDE[kind]}</p>
            <ul className="guide-changes">
              {items.map((c) => (
                <li key={c.id}>
                  <div>
                    <span className="chip obj">{c.id}</span>{' '}
                    <span className="muted">
                      {sectionCode(c.section)} · {c.section.title}
                    </span>
                    {c.after?.pending ? <span className="chip"> write-up in progress</span> : null}
                  </div>
                  {kind === 'reworded' ? (
                    <>
                      <p className="guide-was">
                        <b>{guideLabel(from)}:</b> {c.before?.text}
                      </p>
                      <p>
                        <b>{guideLabel(to)}:</b> {c.after?.text}
                      </p>
                    </>
                  ) : (
                    <p>{(c.after ?? c.before)?.text}</p>
                  )}
                  {kind === 'dropped' && latest.retiredNotes[c.id] ? (
                    <p className="muted">{latest.retiredNotes[c.id]}</p>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        );
      })}

      <p>
        {guide === from ? (
          <button type="button" className="btn" onClick={() => setGuide(to)}>
            Study the {guideLabel(to)} guide
          </button>
        ) : (
          <button type="button" className="btn" onClick={() => setGuide(from)}>
            Study the {guideLabel(from)} guide
          </button>
        )}{' '}
        <Link to={`/train/${examId}`}>Back to the sections</Link>
      </p>
    </div>
  );
}
