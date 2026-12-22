/**
 * Schema migrations, applied in order at startup by migrate.ts.
 *
 * Every statement is idempotent (IF NOT EXISTS) so a restart is a no-op, and
 * the applied version is recorded so a future migration that is not idempotent
 * can rely on running once. The app's service principal creates the schema on
 * the first deploy and therefore owns it - never run this locally before the
 * first deploy (see app/README.md).
 */

export interface Migration {
  version: number;
  name: string;
  sql: string;
}

export const migrations: Migration[] = [
  {
    version: 1,
    name: 'init',
    sql: `
      CREATE SCHEMA IF NOT EXISTS study;

      CREATE TABLE IF NOT EXISTS study.schema_migrations (
        version     INT PRIMARY KEY,
        name        TEXT NOT NULL,
        applied_at  TIMESTAMPTZ NOT NULL DEFAULT now()
      );

      CREATE TABLE IF NOT EXISTS study.users (
        user_id       TEXT PRIMARY KEY,
        display_name  TEXT,
        last_area     TEXT CHECK (last_area IN ('learn', 'test')),
        first_seen    TIMESTAMPTZ NOT NULL DEFAULT now(),
        last_seen     TIMESTAMPTZ NOT NULL DEFAULT now()
      );

      CREATE TABLE IF NOT EXISTS study.training_progress (
        user_id       TEXT NOT NULL REFERENCES study.users(user_id),
        exam          TEXT NOT NULL CHECK (exam IN ('associate', 'professional')),
        section_id    TEXT NOT NULL,
        visited       BOOLEAN NOT NULL DEFAULT true,
        completed     BOOLEAN NOT NULL DEFAULT false,
        completed_at  TIMESTAMPTZ,
        last_anchor   TEXT,
        scroll_pct    SMALLINT CHECK (scroll_pct BETWEEN 0 AND 100),
        last_seen     TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (user_id, section_id)
      );
      CREATE INDEX IF NOT EXISTS ix_training_last_seen
        ON study.training_progress (user_id, exam, last_seen DESC);

      CREATE TABLE IF NOT EXISTS study.review_state (
        user_id        TEXT NOT NULL REFERENCES study.users(user_id),
        question_id    TEXT NOT NULL,
        n              INT NOT NULL DEFAULT 0,
        ease           REAL NOT NULL DEFAULT 2.5,
        due_at         TIMESTAMPTZ,
        last_rated_at  TIMESTAMPTZ,
        last_quality   SMALLINT CHECK (last_quality BETWEEN 0 AND 3),
        right_count    INT NOT NULL DEFAULT 0,
        wrong_count    INT NOT NULL DEFAULT 0,
        PRIMARY KEY (user_id, question_id)
      );

      CREATE TABLE IF NOT EXISTS study.test_attempts (
        attempt_id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id             TEXT NOT NULL REFERENCES study.users(user_id),
        exam                TEXT NOT NULL CHECK (exam IN ('associate', 'professional')),
        started_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
        time_limit_seconds  INT NOT NULL,
        deadline_at         TIMESTAMPTZ NOT NULL,
        submitted_at        TIMESTAMPTZ,
        auto_submitted      BOOLEAN NOT NULL DEFAULT false,
        question_ids        JSONB NOT NULL,
        answers             JSONB NOT NULL DEFAULT '{}'::jsonb,
        score_correct       INT,
        score_total         INT NOT NULL,
        content_version     TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS ix_attempts_user
        ON study.test_attempts (user_id, exam, started_at DESC);
      CREATE UNIQUE INDEX IF NOT EXISTS ux_one_active_attempt
        ON study.test_attempts (user_id, exam) WHERE submitted_at IS NULL;
    `,
  },
  {
    version: 2,
    name: 'grading_runs',
    sql: `
      CREATE TABLE IF NOT EXISTS study.grading_runs (
        id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id      TEXT NOT NULL REFERENCES study.users(user_id),
        section_id   TEXT NOT NULL,
        run_id       BIGINT,
        status       TEXT NOT NULL CHECK (status IN ('queued', 'running', 'passed', 'failed', 'error')),
        started_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
        finished_at  TIMESTAMPTZ,
        result       JSONB,
        error        TEXT
      );
      CREATE INDEX IF NOT EXISTS ix_grading_user_section
        ON study.grading_runs (user_id, section_id, started_at DESC);
    `,
  },
  {
    version: 3,
    name: 'visits_and_assignment_copies',
    sql: `
      CREATE TABLE IF NOT EXISTS study.notebook_visits (
        user_id   TEXT NOT NULL REFERENCES study.users(user_id),
        path      TEXT NOT NULL,
        first_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
        last_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (user_id, path)
      );

      CREATE TABLE IF NOT EXISTS study.assignment_copies (
        user_id        TEXT NOT NULL REFERENCES study.users(user_id),
        section_id     TEXT NOT NULL,
        folder         TEXT NOT NULL,
        notebook       TEXT NOT NULL,
        created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
        reset_count    INT NOT NULL DEFAULT 0,
        last_reset_at  TIMESTAMPTZ,
        PRIMARY KEY (user_id, section_id)
      );
    `,
  },
  {
    version: 4,
    name: 'assignment_reset_runs',
    sql: `
      ALTER TABLE study.assignment_copies ADD COLUMN IF NOT EXISTS reset_run_id BIGINT;
    `,
  },
  {
    version: 5,
    name: 'dataset_runs',
    sql: `
      -- Workspace-wide, not per user: a section's data is shared by every learner.
      CREATE TABLE IF NOT EXISTS study.dataset_runs (
        section_id  TEXT PRIMARY KEY,
        run_id      BIGINT NOT NULL,
        status      TEXT NOT NULL CHECK (status IN ('queued', 'running', 'succeeded', 'failed')),
        started_by  TEXT,
        started_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
        finished_at TIMESTAMPTZ,
        error       TEXT
      );
    `,
  },
  {
    version: 6,
    name: 'test_attempt_level',
    sql: `
      -- How tricky the wrong options were (shared/optionOrder.ts). Attempts from
      -- before levels existed were all standard.
      ALTER TABLE study.test_attempts
        ADD COLUMN IF NOT EXISTS level TEXT NOT NULL DEFAULT 'standard'
        CHECK (level IN ('standard', 'medium', 'hard'));
    `,
  },
  {
    version: 7,
    name: 'unit_resources',
    sql: `
      -- Workspace-wide, like dataset_runs: the resources are shared by everyone.
      -- The app's latest set-up, clean-up or removal per unit ('_strays' for tables
      -- no unit declares), and when the unit was last set up and cleaned.
      CREATE TABLE IF NOT EXISTS study.unit_runs (
        unit_id     TEXT PRIMARY KEY,
        action      TEXT NOT NULL CHECK (action IN ('setup', 'cleanup', 'remove')),
        phase       TEXT NOT NULL CHECK (phase IN ('cleaning_others', 'setting_up', 'cleaning', 'removing', 'done', 'failed')),
        run_id      BIGINT,
        targets     TEXT NOT NULL DEFAULT '',
        started_by  TEXT,
        started_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
        finished_at TIMESTAMPTZ,
        error       TEXT,
        set_up_at   TIMESTAMPTZ,
        cleaned_at  TIMESTAMPTZ
      );

      -- When each declared resource was first seen and last seen gone. Written from
      -- Unity Catalog snapshots, never trusted over one: a dot is green only if the
      -- object exists at page load.
      CREATE TABLE IF NOT EXISTS study.unit_resources (
        unit_id    TEXT NOT NULL,
        kind       TEXT NOT NULL,
        name       TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        removed_at TIMESTAMPTZ,
        PRIMARY KEY (unit_id, kind, name)
      );
    `,
  },
  {
    version: 8,
    name: 'guide_versions',
    sql: `
      -- The exam guide version each learner studies, per exam ({"professional":
      -- "2026-07-03"}). An exam missing from the map follows the latest guide.
      ALTER TABLE study.users
        ADD COLUMN IF NOT EXISTS guides JSONB NOT NULL DEFAULT '{}'::jsonb;

      -- The guide version a test was drawn against. Every attempt before this
      -- migration used the only guide each exam had then.
      ALTER TABLE study.test_attempts ADD COLUMN IF NOT EXISTS guide_version TEXT;
      UPDATE study.test_attempts
         SET guide_version = CASE exam WHEN 'professional' THEN '2026-07-03' ELSE '2026-05-04' END
       WHERE guide_version IS NULL;
      ALTER TABLE study.test_attempts ALTER COLUMN guide_version SET NOT NULL;
    `,
  },
];
