import { Link } from 'react-router';

import { guideLabel } from '../../../shared/guides';
import { useExam } from '../lib/exam';

/**
 * Which exam guide version to study. Only shown once an exam has more than one:
 * a learner who sat an earlier exam can look back at it, and compare it with
 * the current one.
 */
export function GuideSwitch() {
  const { examId, latest, guide, isLatest, setGuide } = useExam();
  if (latest.versions.length < 2) return null;
  const newestFirst = [...latest.versions].reverse();
  return (
    <div className={`guide-switch${isLatest ? '' : ' pinned'}`}>
      <label>
        <span className="guide-switch-label">Exam guide</span>
        <select value={guide} onChange={(e) => setGuide(e.target.value)} aria-label="Exam guide version">
          {newestFirst.map((v) => (
            <option key={v.guide} value={v.guide}>
              {guideLabel(v.guide)}
              {v.guide === latest.guide ? ' (current)' : ''}
            </option>
          ))}
        </select>
      </label>
      <Link to={`/train/${examId}/guides`} className="guide-switch-link">
        What changed
      </Link>
    </div>
  );
}
