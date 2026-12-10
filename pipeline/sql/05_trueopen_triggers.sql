CREATE OR REPLACE TABLE workspace.northwind.trueopen_triggers AS
WITH asof AS (SELECT max(CAST(EVENT_TIMESTAMP AS TIMESTAMP)) AS t FROM workspace.northwind.event_facts),
orders AS (SELECT LEAD_ID, min(CAST(ORDER_CREATED_AT AS TIMESTAMP)) AS first_o, max(CAST(ORDER_CREATED_AT AS TIMESTAMP)) AS last_o
           FROM workspace.northwind.order_facts GROUP BY LEAD_ID),
ev AS (SELECT e.LEAD_ID, e.EVENT_ACTION, max(CAST(e.EVENT_TIMESTAMP AS TIMESTAMP)) AS t
       FROM workspace.northwind.event_facts e CROSS JOIN asof
       WHERE e.EVENT_ACTION IN ('started_checkout', 'viewed_product')
         AND CAST(e.EVENT_TIMESTAMP AS TIMESTAMP) >= asof.t - INTERVAL 30 DAYS
       GROUP BY e.LEAD_ID, e.EVENT_ACTION),
abandoned AS (SELECT ev.LEAD_ID, ev.t FROM ev LEFT JOIN orders o USING (LEAD_ID)
              WHERE ev.EVENT_ACTION = 'started_checkout' AND (o.last_o IS NULL OR ev.t > o.last_o)),
browse AS (SELECT ev.LEAD_ID, ev.t FROM ev LEFT JOIN orders o USING (LEAD_ID)
           WHERE ev.EVENT_ACTION = 'viewed_product' AND (o.last_o IS NULL OR ev.t > o.last_o)
             AND ev.LEAD_ID NOT IN (SELECT LEAD_ID FROM abandoned)),
trig AS (
  SELECT LEAD_ID, 'abandoned_checkout' AS trigger, 'Abandoned Checkout' AS flow, t AS trigger_at FROM abandoned
  UNION ALL SELECT LEAD_ID, 'browse_abandonment', 'Browse Abandonment', t FROM browse
  UNION ALL SELECT o.LEAD_ID, 'first_purchase', 'Focus+ Guide (First Purchase)', o.first_o FROM orders o CROSS JOIN asof
            WHERE o.first_o >= asof.t - INTERVAL 30 DAYS
  UNION ALL SELECT p.LEAD_ID, 'new_signup', 'Welcome Flow', CAST(p.LEAD_CREATED_AT AS TIMESTAMP)
            FROM workspace.northwind.dim_people p CROSS JOIN asof
            WHERE CAST(p.LEAD_CREATED_AT AS TIMESTAMP) >= asof.t - INTERVAL 30 DAYS
              AND p.LEAD_ID NOT IN (SELECT LEAD_ID FROM orders)),
contacts AS (SELECT LEAD_ID, max(CAST(EMAIL_CAN_RECEIVE AS INT)) = 1 AS can_email, any_value(EMAIL_CONSENT_STATUS) AS email_consent
             FROM workspace.northwind.dim_marketing_contacts GROUP BY LEAD_ID),
sent AS (SELECT LEAD_ID, FLOW_NAME, max(CAST(SENT_AT AS TIMESTAMP)) AS last_sent
         FROM workspace.northwind.marketing_message_facts WHERE FLOW_NAME IS NOT NULL GROUP BY LEAD_ID, FLOW_NAME),
rates AS (SELECT email_type, real_read_rate, lift_vs_average FROM workspace.northwind.trueopen_email_types)
SELECT concat(trig.LEAD_ID, ':', trig.trigger) AS trigger_id,
       trig.LEAD_ID AS lead_id, trig.trigger, trig.flow AS recommended_email, trig.trigger_at,
       datediff(asof.t, trig.trigger_at) AS days_ago,
       rates.real_read_rate AS expected_read_rate, rates.lift_vs_average,
       coalesce(c.can_email, false) AS can_email, c.email_consent,
       (sent.last_sent IS NOT NULL AND sent.last_sent >= trig.trigger_at) AS already_sent
FROM trig CROSS JOIN asof
LEFT JOIN contacts c ON c.LEAD_ID = trig.LEAD_ID
LEFT JOIN sent ON sent.LEAD_ID = trig.LEAD_ID AND sent.FLOW_NAME = trig.flow
LEFT JOIN rates ON rates.email_type = trig.flow;
