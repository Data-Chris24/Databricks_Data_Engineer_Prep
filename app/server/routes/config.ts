import type { Application } from 'express';
import { z } from 'zod';

import { examById, meta } from '../../shared/content';
import { isGuideOf, isLatestGuide } from '../../shared/guides';
import type { AppConfig, Me } from '../../shared/types';
import type { Db } from '../lib/appkit';
import { currentUser, param, parseBody, wrap } from '../lib/http';

/** Databricks Apps sets DATABRICKS_HOST; make sure it carries a scheme. */
export function workspaceHost(env: NodeJS.ProcessEnv = process.env): string | null {
  const raw = env.DATABRICKS_HOST?.trim();
  if (!raw) return null;
  const withScheme = /^https?:\/\//.test(raw) ? raw : `https://${raw}`;
  return withScheme.replace(/\/+$/, '');
}

const LastArea = z.object({ area: z.enum(['learn', 'test']) });
const Guide = z.object({ guide: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable() });

export function registerConfigRoutes(app: Application, db: Db) {
  app.get(
    '/api/config',
    wrap((_req, res) => {
      const body: AppConfig = {
        workspaceHost: workspaceHost(),
        filesRoot: process.env.DE_PREP_FILES_ROOT?.trim() || null,
        contentVersion: meta.content_version,
      };
      res.json(body);
    }),
  );

  app.get(
    '/api/me',
    wrap(async (_req, res) => {
      const user = currentUser(res);
      const { rows } = await db.query(
        'SELECT display_name, last_area, guides FROM study.users WHERE user_id = $1',
        [user.userId],
      );
      const row = rows[0] ?? {};
      const body: Me = {
        userId: user.userId,
        displayName: (row.display_name as string | null) ?? user.displayName,
        lastArea: (row.last_area as Me['lastArea']) ?? null,
        guides: pinnedGuides(row.guides),
      };
      res.json(body);
    }),
  );

  app.put(
    '/api/me/last-area',
    wrap(async (req, res) => {
      const body = parseBody(LastArea, req, res);
      if (!body) return;
      const user = currentUser(res);
      await db.query('UPDATE study.users SET last_area = $2, last_seen = now() WHERE user_id = $1', [
        user.userId,
        body.area,
      ]);
      res.status(204).end();
    }),
  );

  // Pin an exam to a guide version, or (guide: null) follow the latest again.
  app.put(
    '/api/me/guide/:exam',
    wrap(async (req, res) => {
      const exam = examById(param(req, 'exam'));
      if (!exam) {
        res.status(404).json({ error: 'unknown_exam' });
        return;
      }
      const body = parseBody(Guide, req, res);
      if (!body) return;
      if (body.guide !== null && !isGuideOf(exam, body.guide)) {
        res.status(400).json({ error: 'unknown_guide', guide: body.guide });
        return;
      }
      const user = currentUser(res);
      // The latest guide is not pinned: a learner on it follows the next one.
      const pin = body.guide === null || isLatestGuide(exam, body.guide) ? null : body.guide;
      await db.query(
        pin === null
          ? 'UPDATE study.users SET guides = guides - $2, last_seen = now() WHERE user_id = $1'
          : 'UPDATE study.users SET guides = guides || jsonb_build_object($2::text, $3::text), last_seen = now() WHERE user_id = $1',
        pin === null ? [user.userId, exam.id] : [user.userId, exam.id, pin],
      );
      res.status(204).end();
    }),
  );
}

/** The stored guide pins, keeping only exams and versions this content still knows. */
export function pinnedGuides(raw: unknown): Me['guides'] {
  const out: Me['guides'] = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [examId, guide] of Object.entries(raw as Record<string, unknown>)) {
    const exam = examById(examId);
    if (exam && typeof guide === 'string' && isGuideOf(exam, guide)) out[exam.id] = guide;
  }
  return out;
}
