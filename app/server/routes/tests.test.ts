import { describe, expect, it } from 'vitest';

import { INSERT_ATTEMPT, toSummary } from './tests';

describe('INSERT_ATTEMPT', () => {
  it('casts the reused time-limit parameter the same way at every use', () => {
    // Postgres deduces one type per parameter; integer column vs make_interval's
    // double precision without a shared cast fails every timed-test start.
    const uses = INSERT_ATTEMPT.match(/\$3(::\w+)?/g) ?? [];
    expect(uses.length).toBe(2);
    expect(new Set(uses)).toEqual(new Set(['$3::int']));
  });
});

describe('guide versions on attempts', () => {
  it('stores the guide version with every new attempt', () => {
    expect(INSERT_ATTEMPT).toMatch(/level, guide_version\)/);
    expect(INSERT_ATTEMPT).toMatch(/\$7, \$8\)/);
  });

  it('reads the guide version back into the summary', () => {
    const row = {
      attempt_id: 'a',
      exam: 'professional',
      started_at: new Date(0),
      deadline_at: new Date(0),
      submitted_at: null,
      auto_submitted: false,
      time_limit_seconds: 7200,
      score_correct: null,
      score_total: 59,
      content_version: 'x',
      level: 'standard',
      guide_version: '2026-07-03',
    };
    expect(toSummary(row).guide).toBe('2026-07-03');
  });
});
