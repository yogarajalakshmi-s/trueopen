-- Load the (timestamp-converted) Minerva parquet files into Unity Catalog.
-- Run pipeline/convert_timestamps.py first and upload its output to the volume path below.
CREATE OR REPLACE TABLE workspace.northwind.ad_performance AS SELECT * FROM read_files('/Volumes/workspace/northwind/raw/clean/AD_PERFORMANCE.parquet', format => 'parquet');
CREATE OR REPLACE TABLE workspace.northwind.attribution_facts AS SELECT * FROM read_files('/Volumes/workspace/northwind/raw/clean/ATTRIBUTION_FACTS.parquet', format => 'parquet');
CREATE OR REPLACE TABLE workspace.northwind.contact_permission_facts AS SELECT * FROM read_files('/Volumes/workspace/northwind/raw/clean/CONTACT_PERMISSION_FACTS.parquet', format => 'parquet');
CREATE OR REPLACE TABLE workspace.northwind.dim_marketing_campaigns AS SELECT * FROM read_files('/Volumes/workspace/northwind/raw/clean/DIM_MARKETING_CAMPAIGNS.parquet', format => 'parquet');
CREATE OR REPLACE TABLE workspace.northwind.dim_marketing_contacts AS SELECT * FROM read_files('/Volumes/workspace/northwind/raw/clean/DIM_MARKETING_CONTACTS.parquet', format => 'parquet');
CREATE OR REPLACE TABLE workspace.northwind.dim_orders AS SELECT * FROM read_files('/Volumes/workspace/northwind/raw/clean/DIM_ORDERS.parquet', format => 'parquet');
CREATE OR REPLACE TABLE workspace.northwind.dim_people AS SELECT * FROM read_files('/Volumes/workspace/northwind/raw/clean/DIM_PEOPLE.parquet', format => 'parquet');
CREATE OR REPLACE TABLE workspace.northwind.dim_products AS SELECT * FROM read_files('/Volumes/workspace/northwind/raw/clean/DIM_PRODUCTS.parquet', format => 'parquet');
CREATE OR REPLACE TABLE workspace.northwind.event_facts AS SELECT * FROM read_files('/Volumes/workspace/northwind/raw/clean/EVENT_FACTS.parquet', format => 'parquet');
CREATE OR REPLACE TABLE workspace.northwind.lead_affinity_signals AS SELECT * FROM read_files('/Volumes/workspace/northwind/raw/clean/LEAD_AFFINITY_SIGNALS.parquet', format => 'parquet');
CREATE OR REPLACE TABLE workspace.northwind.leads_enriched AS SELECT * FROM read_files('/Volumes/workspace/northwind/raw/clean/LEADS_ENRICHED.parquet', format => 'parquet');
CREATE OR REPLACE TABLE workspace.northwind.marketing_message_facts AS SELECT * FROM read_files('/Volumes/workspace/northwind/raw/clean/MARKETING_MESSAGE_FACTS.parquet', format => 'parquet');
CREATE OR REPLACE TABLE workspace.northwind.order_facts AS SELECT * FROM read_files('/Volumes/workspace/northwind/raw/clean/ORDER_FACTS.parquet', format => 'parquet');
CREATE OR REPLACE TABLE workspace.northwind.order_line_facts AS SELECT * FROM read_files('/Volumes/workspace/northwind/raw/clean/ORDER_LINE_FACTS.parquet', format => 'parquet');
CREATE OR REPLACE TABLE workspace.northwind.session_facts AS SELECT * FROM read_files('/Volumes/workspace/northwind/raw/clean/SESSION_FACTS.parquet', format => 'parquet');
