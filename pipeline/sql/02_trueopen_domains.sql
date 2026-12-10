CREATE OR REPLACE TABLE workspace.northwind.trueopen_domains AS
SELECT EMAIL_DOMAIN AS email_domain, count(*) AS sends,
  round(avg(CAST(IS_OPENED AS INT)),3) AS reported_open_rate,
  round(avg(CAST(IS_HUMAN_OPEN AS INT)),3) AS real_open_rate,
  round(avg(CAST(HAS_MACHINE_OPEN AS INT)),3) AS machine_open_rate,
  round(avg(CAST(IS_CLICKED AS INT)),4) AS reported_click_rate,
  round(avg(CAST(HAS_BOT_CLICK AS INT)),4) AS bot_click_rate
FROM workspace.northwind.marketing_message_facts
GROUP BY EMAIL_DOMAIN HAVING count(*) > 1000;
