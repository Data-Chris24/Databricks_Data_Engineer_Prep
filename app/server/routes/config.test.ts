import { describe, expect, it } from 'vitest';

import { pinnedGuides } from './config';

describe('pinnedGuides', () => {
  it('keeps pins to guide versions the content knows', () => {
    expect(pinnedGuides({ professional: '2026-07-03' })).toEqual({ professional: '2026-07-03' });
  });

  it('drops unknown exams and versions, and anything that is not a map', () => {
    expect(pinnedGuides({ professional: '1999-01-01', nonsense: '2026-07-03', associate: 7 })).toEqual({});
    expect(pinnedGuides(null)).toEqual({});
    expect(pinnedGuides('x')).toEqual({});
  });
});
