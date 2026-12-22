import { describe, expect, it } from 'vitest';

import { migrations } from './migrations';

describe('migrations', () => {
  it('are numbered 1..n with no gaps, so every database applies the same steps', () => {
    expect(migrations.map((m) => m.version)).toEqual(migrations.map((_, i) => i + 1));
  });

  it('backfills existing attempts with their guide before requiring one', () => {
    const m = migrations.find((x) => x.name === 'guide_versions');
    expect(m).toBeDefined();
    const sql = m!.sql;
    const add = sql.indexOf('ADD COLUMN IF NOT EXISTS guide_version TEXT;');
    const fill = sql.indexOf('SET guide_version');
    const require = sql.indexOf('ALTER COLUMN guide_version SET NOT NULL');
    expect(add).toBeGreaterThan(-1);
    expect(fill).toBeGreaterThan(add);
    expect(require).toBeGreaterThan(fill);
    // Every attempt before this migration was drawn from the only guide each exam had.
    expect(sql).toContain("WHEN 'professional' THEN '2026-07-03' ELSE '2026-05-04'");
  });
});
