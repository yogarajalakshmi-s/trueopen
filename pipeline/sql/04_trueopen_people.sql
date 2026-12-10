CREATE OR REPLACE TABLE workspace.northwind.trueopen_people AS
WITH s AS (
  SELECT m.LEAD_ID AS lead_id, count(*) AS emails_received,
    sum(CAST(m.IS_OPENED AS INT)) AS reported_opens,
    sum(CAST(m.IS_HUMAN_OPEN AS INT)) AS real_opens,
    sum(CAST(m.IS_HUMAN_CLICK AS INT)) AS real_clicks,
    sum(CAST((m.IS_HUMAN_OPEN OR m.IS_HUMAN_CLICK) AS INT)) AS real_reads,
    any_value(m.EMAIL_DOMAIN) AS email_domain
  FROM workspace.northwind.marketing_message_facts m GROUP BY m.LEAD_ID),
avg_rate AS (SELECT avg(CAST((IS_HUMAN_OPEN OR IS_HUMAN_CLICK) AS INT)) r FROM workspace.northwind.marketing_message_facts),
tier AS (SELECT LEAD_ID, any_value(ENGAGEMENT_TIER) AS current_tier FROM workspace.northwind.dim_marketing_contacts GROUP BY LEAD_ID)
SELECT s.*, tier.current_tier,
  CASE WHEN s.real_reads = 0 AND s.reported_opens > 0 THEN 'machine_only'
       WHEN s.real_reads = 0 THEN 'never_opened' ELSE 'real_reader' END AS true_status,
  -- chance a typical reader would show zero real reads in this many emails purely by luck
  round(pow(1 - avg_rate.r, s.emails_received), 4) AS chance_zero_by_luck,
  pow(1 - avg_rate.r, s.emails_received) <= 0.05 AS confident
FROM s CROSS JOIN avg_rate LEFT JOIN tier ON tier.LEAD_ID = s.lead_id;
