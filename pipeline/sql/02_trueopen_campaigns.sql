CREATE OR REPLACE TABLE workspace.northwind.trueopen_campaigns AS
SELECT CAMPAIGN_ID AS campaign_id, any_value(CAMPAIGN_NAME) AS campaign_name, count(*) AS sends,
  round(avg(CAST(IS_OPENED AS INT)),3) AS reported_open_rate,
  round(avg(CAST(IS_HUMAN_OPEN AS INT)),3) AS real_open_rate,
  round(avg(CAST(IS_HUMAN_CLICK AS INT)),4) AS real_click_rate,
  round(avg(CAST(IS_OPENED AS INT))/nullif(avg(CAST(IS_HUMAN_OPEN AS INT)),0),1) AS inflation_x,
  CAST(rank() OVER (ORDER BY avg(CAST(IS_OPENED AS INT)) DESC) AS INT) AS reported_rank,
  CAST(rank() OVER (ORDER BY avg(CAST(IS_HUMAN_OPEN AS INT)) DESC) AS INT) AS real_rank
FROM workspace.northwind.marketing_message_facts
WHERE CAMPAIGN_ID IS NOT NULL GROUP BY CAMPAIGN_ID HAVING count(*) > 800;
