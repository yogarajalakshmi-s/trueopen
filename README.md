# TrueOpen

**See which emails real people actually read.**

Email dashboards count an "open" whenever an email's tracking image loads, and machines now load most of them (Apple Mail Privacy Protection, corporate link scanners). On the Northwind Naturals dataset from Minerva, the dashboard open rate is **57.7%**, but only **10.3%** of emails were opened by a person. TrueOpen separates people from machines, re-ranks campaigns by real readers, and tells marketers who to email next with the emails that get read.

Built on Databricks: Unity Catalog, Databricks SQL, Lakebase (Postgres) and Databricks Apps (AppKit).

## What the app shows

| Tab | Question it answers | Main finding |
|---|---|---|
| **Overview** | How much engagement is real? | 57.7% reported vs. 10.3% real opens. Apple domains (icloud.com, me.com) are the most inflated |
| **Campaigns** | Which emails actually worked? | The dashboard's #1 campaign (KC18709) ranks #90 of 117 by real readers |
| **Send next** | Who should we email now, and with what? | Emails triggered by a customer action are read up to 2× more (abandoned checkout 21% vs. broadcasts 10%). Lists reachable people per trigger, with a send list saved to Lakebase |
| **People** | Who only looks engaged? | People tagged as engaged with zero real reads, limited to those where this is under 5% likely to be luck. One-click pause, saved to Lakebase |

## Architecture

```
Minerva parquet files
  → pipeline/convert_timestamps.py         (ns → µs timestamps, drop all-null columns)
  → Unity Catalog volume  → pipeline/sql/01_load_tables.sql      (workspace.northwind.*)
  → pipeline/sql/02–05                     (TrueOpen gold tables)
  → Lakebase synced tables (snapshot)      (pipeline/lakebase_setup.sh)
  → Databricks App (this folder)           reads synced tables, writes trueopen_app.suppression / send_list
```

## Repository layout

| Path | Contents |
|---|---|
| `server/` | Express routes: read synced tables, write pauses and the send list |
| `client/src/pages/` | Overview, Campaigns, Send next and People pages |
| `pipeline/` | Timestamp conversion, table loads, gold-table SQL and Lakebase setup |
| `analysis/` | Reader-profile, model and email-level analyses that shaped the Send next feature |

## Run it

1. Convert and upload the data: `python3 -I pipeline/convert_timestamps.py <data_dir> <out_dir>`, then `databricks fs cp -r <out_dir> dbfs:/Volumes/workspace/northwind/raw/clean/`.
2. Run `pipeline/sql/01` to `05` in a SQL warehouse, in order.
3. `PROFILE=<profile> ./pipeline/lakebase_setup.sh`
4. Deploy the app first (so its service principal owns the `trueopen_app` schema): `databricks apps deploy --profile <profile>`.
5. Grant the app read access to the synced tables (see the end of `lakebase_setup.sh`).

## Findings and limits

- **Machine opens hide some real readers.** No email is flagged as both machine-opened and human-opened, and about half of human clicks have no human open. Real engagement is between 10.3% (human opens) and about 23% (counting repeat machine opens as possibly human).
- **Who reads cannot be predicted from this dataset.** Profile, interest and past-reading models score an AUC of about 0.5. Person-level read rates vary exactly as much as random draws would. Read rates do vary by campaign and email type, so the Send next feature targets email type and timing, not look-alike people.
- **Expected read rates are historical averages.** Triggered emails go to people who just showed interest, so part of the higher read rate reflects the person, not only the email. A holdout test is needed to measure the effect.
- The data is a ~2% synthetic sample with rescaled money. Use it under the dataset's terms: no re-identification and no combining with other data.
