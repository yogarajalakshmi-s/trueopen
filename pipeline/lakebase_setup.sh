#!/usr/bin/env bash
# Create the Lakebase project and sync the TrueOpen gold tables into it.
# Usage: PROFILE=<databricks-profile> ./pipeline/lakebase_setup.sh
set -euo pipefail
P=${PROFILE:?set PROFILE}
databricks postgres create-project trueopen --json '{"spec": {"display_name": "TrueOpen"}}' --profile "$P"
for spec in trueopen_campaigns:campaign_id trueopen_domains:email_domain trueopen_people:lead_id \
            trueopen_triggers:trigger_id trueopen_email_types:email_type; do
  t=${spec%%:*}; pk=${spec##*:}
  databricks postgres create-synced-table "workspace.northwind.${t}_synced" --no-wait --profile "$P" --json "{\"spec\": {
    \"source_table_full_name\": \"workspace.northwind.$t\", \"primary_key_columns\": [\"$pk\"],
    \"scheduling_policy\": \"SNAPSHOT\", \"branch\": \"projects/trueopen/branches/production\",
    \"postgres_database\": \"databricks_postgres\", \"create_database_objects_if_missing\": true}}"
done
# After the app is deployed, grant its service principal read access to the synced tables:
#   SP=$(databricks apps get trueopen --profile "$P" -o json | python3 -c "import json,sys;print(json.load(sys.stdin)['service_principal_client_id'])")
#   databricks psql --project trueopen --profile "$P" -- -c "GRANT USAGE ON SCHEMA northwind TO \"$SP\"; GRANT SELECT ON ALL TABLES IN SCHEMA northwind TO \"$SP\";"
