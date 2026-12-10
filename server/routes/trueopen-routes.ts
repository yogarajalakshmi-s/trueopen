import { z } from 'zod';
import { Application } from 'express';

interface AppKitWithLakebase {
  lakebase: {
    query(text: string, params?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
  };
  server: {
    extend(fn: (app: Application) => void): void;
  };
}

// Synced (read-only) tables, managed by the Lakebase sync pipeline from Unity Catalog gold tables.
const CAMPAIGNS = 'northwind.trueopen_campaigns_synced';
const DOMAINS = 'northwind.trueopen_domains_synced';
const PEOPLE = 'northwind.trueopen_people_synced';
const TRIGGERS = 'northwind.trueopen_triggers_synced';
const EMAIL_TYPES = 'northwind.trueopen_email_types_synced';

// App-owned table (the app's service principal creates and owns this schema).
const SETUP_SQL = [
  'CREATE SCHEMA IF NOT EXISTS trueopen_app',
  `CREATE TABLE IF NOT EXISTS trueopen_app.suppression (
     lead_id     TEXT PRIMARY KEY,
     reason      TEXT NOT NULL,
     created_by  TEXT NOT NULL,
     created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
   )`,
  `CREATE TABLE IF NOT EXISTS trueopen_app.send_list (
     trigger_id         TEXT PRIMARY KEY,
     lead_id            TEXT NOT NULL,
     trigger            TEXT NOT NULL,
     recommended_email  TEXT NOT NULL,
     created_by         TEXT NOT NULL,
     created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
   )`,
];

const QueueBody = z.object({
  triggerIds: z.array(z.string().min(1)).min(1).max(1000),
});

const PauseBody = z.object({
  leadIds: z.array(z.string().min(1)).min(1).max(1000),
  reason: z.string().min(1).max(200).default('machine_only_opens'),
});

function actor(req: { header(name: string): string | undefined }): string {
  return req.header('x-forwarded-email') ?? req.header('x-forwarded-user') ?? 'local-dev';
}

export async function setupTrueOpenRoutes(appkit: AppKitWithLakebase) {
  try {
    for (const sql of SETUP_SQL) await appkit.lakebase.query(sql);
    console.log('[trueopen] app schema ready');
  } catch (err) {
    console.warn('[trueopen] schema setup failed:', (err as Error).message);
  }

  appkit.server.extend((app) => {
    // Headline numbers, computed from the per-person table (covers every send).
    app.get('/api/summary', async (_req, res) => {
      try {
        const { rows } = await appkit.lakebase.query(`
          SELECT
            SUM(emails_received)::bigint                                   AS sends,
            SUM(reported_opens)::float / NULLIF(SUM(emails_received), 0)   AS reported_open_rate,
            SUM(real_opens)::float / NULLIF(SUM(emails_received), 0)       AS real_open_rate,
            COUNT(*) FILTER (WHERE true_status = 'machine_only')::int       AS machine_only_people,
            COUNT(*) FILTER (WHERE true_status = 'machine_only' AND confident
                             AND current_tier IN ('active','highly_active','at_risk'))::int AS mislabeled_people,
            (SELECT COUNT(*) FROM trueopen_app.suppression)::int            AS paused_people
          FROM ${PEOPLE}`);
        res.json(rows[0] ?? null);
      } catch (err) {
        console.error('summary failed', err);
        res.status(500).json({ error: 'Could not load summary' });
      }
    });

    app.get('/api/domains', async (_req, res) => {
      try {
        const { rows } = await appkit.lakebase.query(`
          SELECT email_domain, sends, reported_open_rate, real_open_rate,
                 machine_open_rate, reported_click_rate, bot_click_rate
          FROM ${DOMAINS} ORDER BY sends DESC LIMIT 10`);
        res.json(rows);
      } catch (err) {
        console.error('domains failed', err);
        res.status(500).json({ error: 'Could not load domains' });
      }
    });

    app.get('/api/campaigns', async (_req, res) => {
      try {
        const { rows } = await appkit.lakebase.query(`
          SELECT campaign_id, campaign_name, sends, reported_open_rate, real_open_rate,
                 real_click_rate, inflation_x, reported_rank, real_rank
          FROM ${CAMPAIGNS} ORDER BY reported_rank ASC`);
        res.json(rows);
      } catch (err) {
        console.error('campaigns failed', err);
        res.status(500).json({ error: 'Could not load campaigns' });
      }
    });

    // People whose every "open" was a machine, but who are still tagged as engaged.
    app.get('/api/people', async (_req, res) => {
      try {
        const { rows } = await appkit.lakebase.query(`
          SELECT p.lead_id, p.emails_received, p.reported_opens, p.real_opens,
                 p.email_domain, p.current_tier, p.chance_zero_by_luck,
                 (s.lead_id IS NOT NULL) AS paused
          FROM ${PEOPLE} p
          LEFT JOIN trueopen_app.suppression s ON s.lead_id = p.lead_id
          WHERE p.true_status = 'machine_only' AND p.confident
            AND p.current_tier IN ('active','highly_active','at_risk')
          ORDER BY p.chance_zero_by_luck ASC, p.lead_id
          LIMIT 500`);
        res.json(rows);
      } catch (err) {
        console.error('people failed', err);
        res.status(500).json({ error: 'Could not load people' });
      }
    });

    app.get('/api/email-types', async (_req, res) => {
      try {
        const { rows } = await appkit.lakebase.query(`
          SELECT email_type, kind, sends, real_read_rate, reported_open_rate, lift_vs_average
          FROM ${EMAIL_TYPES} ORDER BY real_read_rate DESC`);
        res.json(rows);
      } catch (err) {
        console.error('email types failed', err);
        res.status(500).json({ error: 'Could not load email types' });
      }
    });

    // People who just did something that triggers a well-read email, and who can be emailed.
    app.get('/api/triggers', async (_req, res) => {
      try {
        const { rows } = await appkit.lakebase.query(`
          SELECT t.trigger_id, t.lead_id, t.trigger, t.recommended_email, t.days_ago,
                 t.expected_read_rate, t.lift_vs_average, t.already_sent,
                 (q.trigger_id IS NOT NULL) AS queued,
                 (s.lead_id IS NOT NULL) AS paused
          FROM ${TRIGGERS} t
          LEFT JOIN trueopen_app.send_list q ON q.trigger_id = t.trigger_id
          LEFT JOIN trueopen_app.suppression s ON s.lead_id = t.lead_id
          WHERE t.can_email AND NOT t.already_sent
          ORDER BY t.expected_read_rate DESC, t.days_ago ASC, t.lead_id`);
        res.json(rows);
      } catch (err) {
        console.error('triggers failed', err);
        res.status(500).json({ error: 'Could not load triggers' });
      }
    });

    app.post('/api/send-list', async (req, res) => {
      const parsed = QueueBody.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'triggerIds (1–1000) is required' });
        return;
      }
      try {
        const { rows } = await appkit.lakebase.query(
          `INSERT INTO trueopen_app.send_list (trigger_id, lead_id, trigger, recommended_email, created_by)
           SELECT t.trigger_id, t.lead_id, t.trigger, t.recommended_email, $2
           FROM ${TRIGGERS} t
           WHERE t.trigger_id = ANY($1::text[]) AND t.can_email
             AND t.lead_id NOT IN (SELECT lead_id FROM trueopen_app.suppression)
           ON CONFLICT (trigger_id) DO NOTHING
           RETURNING trigger_id`,
          [parsed.data.triggerIds, actor(req)],
        );
        res.status(201).json({ queued: rows.map((r) => r.trigger_id) });
      } catch (err) {
        console.error('send-list failed', err);
        res.status(500).json({ error: 'Could not save' });
      }
    });

    app.delete('/api/send-list/:triggerId', async (req, res) => {
      try {
        await appkit.lakebase.query('DELETE FROM trueopen_app.send_list WHERE trigger_id = $1', [req.params.triggerId]);
        res.status(204).send();
      } catch (err) {
        console.error('send-list delete failed', err);
        res.status(500).json({ error: 'Could not save' });
      }
    });

    app.post('/api/pause', async (req, res) => {
      const parsed = PauseBody.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'leadIds (1–1000) is required' });
        return;
      }
      try {
        const { rows } = await appkit.lakebase.query(
          `INSERT INTO trueopen_app.suppression (lead_id, reason, created_by)
           SELECT unnest($1::text[]), $2, $3
           ON CONFLICT (lead_id) DO NOTHING
           RETURNING lead_id`,
          [parsed.data.leadIds, parsed.data.reason, actor(req)],
        );
        res.status(201).json({ paused: rows.length });
      } catch (err) {
        console.error('pause failed', err);
        res.status(500).json({ error: 'Could not save' });
      }
    });

    app.delete('/api/pause/:leadId', async (req, res) => {
      try {
        await appkit.lakebase.query('DELETE FROM trueopen_app.suppression WHERE lead_id = $1', [req.params.leadId]);
        res.status(204).send();
      } catch (err) {
        console.error('unpause failed', err);
        res.status(500).json({ error: 'Could not save' });
      }
    });
  });
}
