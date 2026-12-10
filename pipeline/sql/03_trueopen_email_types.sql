CREATE OR REPLACE TABLE workspace.northwind.trueopen_email_types AS
WITH base AS (SELECT avg(CAST((IS_HUMAN_OPEN OR IS_HUMAN_CLICK) AS INT)) r FROM workspace.northwind.marketing_message_facts),
t AS (
  SELECT CASE WHEN FLOW_NAME IS NOT NULL THEN FLOW_NAME ELSE 'Broadcast campaign' END AS email_type,
         CASE WHEN FLOW_NAME IS NOT NULL THEN 'triggered' ELSE 'broadcast' END AS kind,
         count(*) AS sends,
         avg(CAST((IS_HUMAN_OPEN OR IS_HUMAN_CLICK) AS INT)) AS real_read_rate,
         avg(CAST(IS_OPENED AS INT)) AS reported_open_rate
  FROM workspace.northwind.marketing_message_facts GROUP BY 1, 2 HAVING count(*) >= 1000)
SELECT email_type, kind, sends, round(real_read_rate, 4) AS real_read_rate, round(reported_open_rate, 4) AS reported_open_rate,
       round(real_read_rate / base.r, 2) AS lift_vs_average
FROM t CROSS JOIN base;
