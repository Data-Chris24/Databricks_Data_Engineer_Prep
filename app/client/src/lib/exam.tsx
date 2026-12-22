import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { exams, isExamId } from '../../../shared/content';
import { examAsOf, isGuideOf, isLatestGuide } from '../../../shared/guides';
import type { Exam, ExamId, Me } from '../../../shared/types';
import { StoreContext } from './store';

const KEY = 'de-prep.exam';
const GUIDES_KEY = 'de-prep.guides';

interface ExamContextValue {
  examId: ExamId;
  /** The exam as the selected guide version printed it: sections, weights, item count. */
  exam: Exam;
  /** The exam as its latest guide prints it, whatever is selected. */
  latest: Exam;
  /** The selected guide version of this exam. */
  guide: string;
  isLatest: boolean;
  setExamId: (id: ExamId) => void;
  /** Study another guide version of the current exam; null (or the latest) follows the latest. */
  setGuide: (guide: string | null) => void;
}

const ExamContext = createContext<ExamContextValue | null>(null);

function readStored(): ExamId {
  try {
    const v = localStorage.getItem(KEY);
    if (v && isExamId(v)) return v;
  } catch {
    /* storage unavailable */
  }
  return 'associate';
}

// A cache of the server's pins so the first render already shows the right guide.
function readGuides(): Me['guides'] {
  try {
    const raw = JSON.parse(localStorage.getItem(GUIDES_KEY) ?? '{}') as Record<string, unknown>;
    return clean(raw);
  } catch {
    return {};
  }
}

function writeGuides(g: Me['guides']) {
  try {
    localStorage.setItem(GUIDES_KEY, JSON.stringify(g));
  } catch {
    /* fine */
  }
}

/** Keep only pins to versions this content knows, and never pin the latest. */
function clean(raw: Record<string, unknown>): Me['guides'] {
  const out: Me['guides'] = {};
  for (const e of exams) {
    const g = raw[e.id];
    if (typeof g === 'string' && isGuideOf(e, g) && !isLatestGuide(e, g)) out[e.id] = g;
  }
  return out;
}

export function ExamProvider({ children, initial }: { children: ReactNode; initial?: ExamId }) {
  const store = useContext(StoreContext);
  const [examId, setId] = useState<ExamId>(initial ?? readStored);
  const [guides, setGuides] = useState<Me['guides']>(readGuides);

  // The server holds the learner's pins; adopt them once it answers.
  useEffect(() => {
    if (!store) return;
    let alive = true;
    store
      .me()
      .then((me) => {
        if (!alive) return;
        const g = clean(me.guides ?? {});
        setGuides(g);
        writeGuides(g);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [store]);

  const setExamId = useCallback((id: ExamId) => {
    setId(id);
    try {
      localStorage.setItem(KEY, id);
    } catch {
      /* fine */
    }
  }, []);

  const setGuide = useCallback(
    (guide: string | null) => {
      setGuides((prev) => {
        const next = { ...prev };
        const latest = exams.find((e) => e.id === examId);
        if (guide === null || !latest || isLatestGuide(latest, guide)) delete next[examId];
        else next[examId] = guide;
        writeGuides(next);
        return next;
      });
      store?.setGuide(examId, guide).catch(() => {});
    },
    [examId, store],
  );

  const value = useMemo<ExamContextValue>(() => {
    const latest = exams.find((e) => e.id === examId) ?? exams[0];
    const exam = examAsOf(latest, guides[latest.id]);
    return {
      examId,
      exam,
      latest,
      guide: exam.guide,
      isLatest: exam.guide === latest.guide,
      setExamId,
      setGuide,
    };
  }, [examId, guides, setExamId, setGuide]);
  return <ExamContext.Provider value={value}>{children}</ExamContext.Provider>;
}

export function useExam(): ExamContextValue {
  const v = useContext(ExamContext);
  if (!v) throw new Error('ExamProvider missing');
  return v;
}
