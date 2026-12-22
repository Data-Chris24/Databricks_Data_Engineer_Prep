import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';

import { lessonPaths, notebooks, notes, questionsFor, sectionById } from '../../../../shared/content';
import { completedIn, lessonDestination } from '../../../../shared/lessonFlow';
import { markdownForGuide, sectionCode, weightLabel } from '../../../../shared/guides';
import type { AppConfig, GradingRun, ProgressRow } from '../../../../shared/types';
import { AssignmentBand } from '../../components/AssignmentBand';
import { UnitResources } from '../../components/UnitResources';
import { GradingPanel } from '../../components/GradingPanel';
import { Icon } from '../../components/Icon';
import { useExam } from '../../lib/exam';
import { workspaceUrl } from '../../lib/links';
import { Markdown } from '../../lib/markdown';
import { useStore } from '../../lib/store';

const TOUCH_DELAY_MS = 1500;

export function SectionPage() {
  const store = useStore();
  const navigate = useNavigate();
  const { examId, exam } = useExam();
  const { sectionId = '' } = useParams();
  // As the selected guide presents it; a unit that guide lacks falls back to the latest.
  const section = exam.sections.find((s) => s.id === sectionId) ?? sectionById(sectionId);
  const note = notes[sectionId];
  const nbs = notebooks[sectionId];

  const [config, setConfig] = useState<AppConfig | null>(null);
  const [visited, setVisited] = useState<Set<string>>(() => new Set());
  const [visitError, setVisitError] = useState<string | null>(null);
  const [progress, setProgress] = useState<ProgressRow | null>(null);
  // Until the unit's set-up resources exist, its notebooks would only fail.
  const [unitReady, setUnitReady] = useState(false);
  /** Completed sections of this exam, for the "what next" step at the end. */
  const [completedSections, setCompletedSections] = useState<Set<string>>(() => new Set());
  const [activeAnchor, setActiveAnchor] = useState<string | null>(null);
  const [scrollPct, setScrollPct] = useState(0);
  const pending = useRef<{ anchor?: string; scrollPct?: number }>({});
  const timer = useRef<number | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);

  const toc = useMemo(() => {
    if (!note) return [];
    const main = (note.tocByGuide?.[exam.guide] ?? note.toc).map((e) => ({ ...e, sub: false }));
    const subs = note.subpages.flatMap((p) => [
      { level: 2 as const, text: p.title, anchor: `${p.slug}--title`, objective_ids: p.objective_ids, sub: true },
      ...(p.tocByGuide?.[exam.guide] ?? p.toc).filter((e) => e.level === 2).map((e) => ({ ...e, level: 3 as const, sub: true })),
    ]);
    return [...main, ...subs];
  }, [note, exam.guide]);

  const nextStep = useMemo(
    () =>
      lessonDestination(
        exam.sections.map((s) => ({ id: s.id, number: s.number, part: s.part, title: s.title })),
        sectionId,
        completedSections,
      ),
    [exam, sectionId, completedSections],
  );

  useEffect(() => {
    store.config().then(setConfig).catch(() => {});
  }, [store]);

  useEffect(() => {
    // Merge, never replace: a click that beat this response must not be undone.
    store
      .training(examId)
      .then((t) => {
        setVisited((prev) => new Set([...prev, ...t.visited]));
        setCompletedSections(completedIn(t));
      })
      .catch(() => {});
  }, [store, examId]);

  const markVisited = (path: string) => {
    if (visited.has(path)) return;
    setVisited((prev) => new Set(prev).add(path));
    setVisitError(null);
    // The mark is optimistic; the gate is decided server-side. If the record
    // fails (an app restart mid-click, a dropped connection), retry once, then
    // take the mark back and say so rather than showing an "opened" that the
    // server never heard about.
    const record = () => store.visitNotebook(path);
    record().catch(() =>
      new Promise((r) => setTimeout(r, 1500))
        .then(record)
        .catch(() => {
          setVisited((prev) => {
            const next = new Set(prev);
            next.delete(path);
            return next;
          });
          setVisitError('The app could not record that you opened this notebook. Click it again.');
        }),
    );
  };

  // Mark the section visited on arrival and restore the last position.
  useEffect(() => {
    if (!section) return;
    let alive = true;
    store
      .touchSection(examId, section.id, {})
      .then((p) => {
        if (!alive) return;
        setProgress(p);
        const hash = window.location.hash.slice(1);
        const target = hash || p.lastAnchor;
        if (target) {
          requestAnimationFrame(() => document.getElementById(target)?.scrollIntoView({ block: 'start' }));
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [store, examId, section]);

  const flush = () => {
    if (!section) return;
    const patch = pending.current;
    pending.current = {};
    if (patch.anchor === undefined && patch.scrollPct === undefined) return;
    store.touchSection(examId, section.id, patch).then(setProgress).catch(() => {});
  };
  const queue = (patch: { anchor?: string; scrollPct?: number }) => {
    pending.current = { ...pending.current, ...patch };
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(flush, TOUCH_DELAY_MS);
  };
  useEffect(
    () => () => {
      if (timer.current) window.clearTimeout(timer.current);
      flush();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [section?.id],
  );

  // Track which heading is in view and how far down the page the reader is.
  useEffect(() => {
    const root = contentRef.current;
    if (!root || !note) return;
    const headings = Array.from(root.querySelectorAll<HTMLElement>('h2[id], h3[id], h1[id]'));
    const io = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) {
          const id = (visible[0].target as HTMLElement).id;
          setActiveAnchor(id);
          queue({ anchor: id });
        }
      },
      { rootMargin: '-80px 0px -70% 0px', threshold: 0 },
    );
    headings.forEach((h) => io.observe(h));

    const onScroll = () => {
      const rect = root.getBoundingClientRect();
      const total = rect.height - window.innerHeight;
      const pct = total <= 0 ? 100 : Math.round(Math.min(100, Math.max(0, (-rect.top / total) * 100)));
      setScrollPct(pct);
      queue({ scrollPct: pct });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => {
      io.disconnect();
      window.removeEventListener('scroll', onScroll);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [note]);

  // Reaching the end of the page (for a second) marks the notes as read. It
  // does not complete the section: only a passing grade on the assignment does.
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !section || progress?.read) return;
    let seenAt: number | null = null;
    const io = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        seenAt = Date.now();
        window.setTimeout(() => {
          if (seenAt && Date.now() - seenAt >= 1000) {
            store.touchSection(examId, section.id, { read: true }).then(setProgress).catch(() => {});
            io.disconnect();
          }
        }, 1050);
      } else {
        seenAt = null;
      }
    });
    io.observe(el);
    return () => io.disconnect();
  }, [store, examId, section, progress?.read]);

  // A pass reported by the grading panel completes the section; re-read the
  // server's view rather than guessing. Declared before the early return
  // below because hooks must run in the same order on every render.
  const onGraded = useCallback(
    (run: GradingRun) => {
      if (run.status !== 'passed' || !sectionId) return;
      setProgress((prev) => {
        if (prev?.completed) return prev;
        store
          .training(examId)
          .then((t) => {
            setProgress(t.sections[sectionId] ?? null);
            setCompletedSections(completedIn(t));
          })
          .catch(() => {});
        return prev;
      });
    },
    [store, examId, sectionId],
  );

  if (!section || !exam.sections.some((s) => s.id === section.id)) {
    return (
      <div className="page">
        <div className="card empty">
          <strong>No such section</strong>
          <Link to={`/train/${examId}`}>Back to Learn</Link>
        </div>
      </div>
    );
  }

  const questionCount = questionsFor(examId, section.id).length;
  return (
    <div className="page">
      <div className="row-between" style={{ marginBottom: 22 }}>
        <div className="muted" style={{ fontSize: 13.5 }}>
          <Link to={`/train/${examId}`} style={{ color: 'inherit', textDecoration: 'none' }}>
            Learn
          </Link>{' '}
          / {exam.short} /{' '}
          <span style={{ color: 'var(--ink)', fontWeight: 500 }}>
            {sectionCode(section)} · {section.title}
          </span>
        </div>
        <div className="read-progress">
          <div className="bar">
            <div style={{ width: `${scrollPct}%` }} />
          </div>
          <span>
            {scrollPct}% read · {progress ? 'saved' : 'saving'}
          </span>
        </div>
      </div>

      <div className="section-grid">
        <aside className="toc sticky">
          <div className="toc-title">On this page</div>
          {toc.map((e, i) => (
            <a
              key={e.anchor}
              href={`#${e.anchor}`}
              className={[e.level === 3 ? 'l3' : '', activeAnchor === e.anchor ? 'active' : '', e.sub && (i === 0 || !toc[i - 1].sub) ? 'toc-sep' : '']
                .filter(Boolean)
                .join(' ')}
              onClick={(ev) => {
                ev.preventDefault();
                document.getElementById(e.anchor)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
              }}
            >
              {e.text}
            </a>
          ))}
          <a href="#hands-on" className={toc.length ? 'toc-sep' : ''}>
            Hands-on and assignment
          </a>
        </aside>

        <article>
          <div className="kicker">
            Section {section.number}{section.part ? ` · ${section.guideTitle}` : ''} · {weightLabel(section)}
          </div>
          <h1 className="display">{section.title}</h1>

          {note ? (
            <div ref={contentRef}>
              <div className="note">
                <Markdown source={markdownForGuide(note.markdown, exam.guide)} />
              </div>
              {note.subpages.map((p) => (
                <div key={p.slug} className="note subpage">
                  <div className="subpage-kicker">Also in this section</div>
                  <h1 className="sub-title" id={`${p.slug}--title`}>
                    {p.title}
                  </h1>
                  <Markdown
                    source={markdownForGuide(p.markdown, exam.guide).replace(/^# .*\n/, '')}
                    anchorPrefix={`${p.slug}--`}
                  />
                </div>
              ))}
            </div>
          ) : (
            <div className="card empty" ref={contentRef}>
              <strong>Notes for this section are coming soon</strong>
              The hands-on notebooks below are ready; the written notes land in a later update.
            </div>
          )}

          <div className="end-block" id="hands-on">
            <div className="rail-title">Hands-on · in your workspace</div>
            <UnitResources key={section.id} unitId={section.id} onReady={setUnitReady} />
            <div className={unitReady ? 'unit-work' : 'unit-work locked'} aria-disabled={!unitReady}>
            {!unitReady ? <div className="notice">The lessons and the assignment open once this unit is set up.</div> : null}
            {config && !workspaceUrl(config, 'x') ? (
              <div className="notice">
                Notebook links open once the app is deployed with the bundle. Locally, open the paths below in your workspace.
              </div>
            ) : null}
            <div className="nb-grid">
              {(nbs?.lessons ?? []).map((nb, i) => {
                const url = workspaceUrl(config, nb.path);
                const inner = (
                  <>
                    <span className="nb-num">{String(i + 1).padStart(2, '0')}</span>
                    <span className="nb-title">
                      {nb.title}
                      {nb.optional ? <span className="nb-optional">Optional</span> : null}
                    </span>
                    <span className="nb-open">
                      {url ? 'Open notebook' : nb.path} {url ? <Icon name="external" size={12} stroke={2} /> : null}
                    </span>
                  </>
                );
                const seen = visited.has(nb.path);
                return url ? (
                  <a key={nb.path} className={`nb-card${seen ? ' seen' : ''}`} href={url} target="_blank" rel="noopener noreferrer" onClick={() => markVisited(nb.path)}>
                    {inner}
                    {seen ? <span className="nb-seen"><Icon name="check" size={12} stroke={2.5} /> opened</span> : null}
                  </a>
                ) : (
                  <div key={nb.path} className="nb-card" role="button" tabIndex={0} onClick={() => markVisited(nb.path)} onKeyDown={(e) => e.key === 'Enter' && markVisited(nb.path)}>
                    {inner}
                    {seen ? <span className="nb-seen"><Icon name="check" size={12} stroke={2.5} /> opened</span> : null}
                  </div>
                );
              })}
            </div>

            {visitError ? (
              <div className="error-banner" style={{ marginTop: 12 }}>
                {visitError}
              </div>
            ) : null}

            {nbs ? (
              <AssignmentBand
                sectionId={section.id}
                gate={lessonPaths(section.id)}
                readme={nbs.assignment.readme}
                config={config}
                visited={visited}
              />
            ) : null}

            {nbs?.assignment ? <GradingPanel sectionId={section.id} gradeJob={nbs.assignment.grade_job} onResult={onGraded} /> : null}

            {/* Optional extras: graded the same way, never part of completing the section. */}
            {(nbs?.extras ?? []).map((x) => (
              <div key={x.id} className="extra-assignment">
                <div className="rail-title">
                  Optional assignment <span className="nb-optional">Optional</span>
                </div>
                <AssignmentBand
                  sectionId={x.id}
                  gate={x.gate}
                  readme={x.readme}
                  title={x.title}
                  config={config}
                  visited={visited}
                />
                <GradingPanel sectionId={x.id} gradeJob={x.grade_job} label="Grade the optional assignment" />
              </div>
            ))}
            </div>

            <div className="end-actions">
              {progress?.completed && nextStep.kind === 'section' && nextStep.why === 'next' ? (
                <Link className="btn primary" to={`/train/${examId}/${nextStep.section.id}`}>
                  Next · {sectionCode({ number: nextStep.section.number, part: nextStep.section.part ?? null })} {nextStep.section.title}
                  <Icon name="arrow-right" size={18} stroke={2} />
                </Link>
              ) : null}
              {progress?.completed && nextStep.kind === 'home' ? (
                <Link className="btn good" to={`/test/${examId}`}>
                  <Icon name="check" size={16} stroke={2.5} /> Every section complete · go test yourself
                </Link>
              ) : null}
              <button
                type="button"
                className={`btn ${progress?.completed ? 'ghost' : 'primary'}`}
                onClick={() => void navigate(`/test/${examId}/practice?section=${section.id}`)}
                disabled={questionCount === 0}
              >
                Practice this section · {questionCount} question{questionCount === 1 ? '' : 's'}
              </button>
              <Link className="btn ghost" to={`/train/${examId}`}>
                All sections
              </Link>
            </div>
            <div className="end-next">
              {progress?.completed ? (
                <span className="section-done">
                  <Icon name="check" size={16} stroke={2.5} /> Section complete · assignment passed
                </span>
              ) : (
                <span className="muted">
                  Pass this section&apos;s assignment to complete it. The next section appears here when you do, and
                  every section is always reachable from <Link to={`/train/${examId}`}>All sections</Link>.
                </span>
              )}
            </div>
            <div ref={sentinelRef} style={{ height: 1 }} aria-hidden="true" />
          </div>
        </article>
      </div>
    </div>
  );
}
