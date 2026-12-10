"""Profile strong real readers vs others, and build a no-leakage feature table per lead.
Usage: python3 -I readers.py <data_dir> <out_dir>
"""
import sys, os
import numpy as np, pandas as pd

D, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
r = lambda t, **k: pd.read_parquet(f"{D}/{t}.parquet", **k)

AS_OF = pd.Timestamp("2026-12-08")

# ---------- label ----------
m = r("MARKETING_MESSAGE_FACTS", columns=["LEAD_ID", "IS_HUMAN_OPEN", "IS_HUMAN_CLICK", "EMAIL_DOMAIN"])
m["real"] = m.IS_HUMAN_OPEN | m.IS_HUMAN_CLICK
lab = m.groupby("LEAD_ID").agg(sends=("real", "size"), reads=("real", "sum"), email_domain=("EMAIL_DOMAIN", "first"))
lab["read_rate"] = lab.reads / lab.sends

# ---------- features (things known about a person, not their email engagement) ----------
pe = r("DIM_PEOPLE", columns=["LEAD_ID", "EMAIL", "LEAD_CREATED_AT", "IS_CUSTOMER", "STATE"])
ct = r("DIM_MARKETING_CONTACTS", columns=["LEAD_ID", "EMAIL_CAN_RECEIVE", "EMAIL_CONSENT_STATUS", "SMS_CONSENT_STATUS"])
le = r("LEADS_ENRICHED", columns=["LEAD_ID", "AGE", "GENDER", "ESTIMATED_INCOME_RANGE", "HOME_OWNERSHIP_STATUS",
                                  "MARITAL_STATUS", "NUMBER_OF_CHILDREN", "IS_RETIRED", "IS_LIKELY_REMOTE_WORKER"])
o = r("ORDER_FACTS", columns=["LEAD_ID", "ORDER_ID", "ORDER_CREATED_AT", "GROSS_SALES"])
do = r("DIM_ORDERS", columns=["ORDER_ID", "IS_SUBSCRIPTION", "CHANNEL_NAME"])
ol = r("ORDER_LINE_FACTS", columns=["LEAD_ID", "CATEGORY"])
af = r("LEAD_AFFINITY_SIGNALS", columns=["LEAD_ID", "SIGNAL_KEY"])

f = pe.merge(ct, on="LEAD_ID", how="left").merge(le, on="LEAD_ID", how="left")

# email domain (from the send table, else from the profile email)
dom = f.EMAIL.str.split("@").str[-1].str.lower()
f["email_domain"] = f.LEAD_ID.map(lab.email_domain).fillna(dom)
def dgroup(d):
    if pd.isna(d): return "unknown"
    if d in ("icloud.com", "me.com", "mac.com"): return "apple"
    if d in ("outlook.com", "hotmail.com", "live.com", "msn.com"): return "microsoft"
    if d in ("gmail.com", "yahoo.com", "aol.com"): return d.split(".")[0]
    return "other"
f["domain_group"] = f.email_domain.map(dgroup)

# orders
o = o.merge(do, on="ORDER_ID", how="left")
o["t"] = pd.to_datetime(o.ORDER_CREATED_AT)
og = o.groupby("LEAD_ID").agg(n_orders=("ORDER_ID", "size"), revenue=("GROSS_SALES", "sum"),
                              sub_share=("IS_SUBSCRIPTION", "mean"), last_order=("t", "max"), first_order=("t", "min"),
                              tiktok_share=("CHANNEL_NAME", lambda s: (s == "TikTok").mean()))
f = f.merge(og, on="LEAD_ID", how="left")
f["n_orders"] = f.n_orders.fillna(0)
f["revenue"] = f.revenue.fillna(0)
f["is_buyer"] = f.n_orders > 0
f["is_repeat"] = f.n_orders >= 2
f["is_subscriber"] = f.sub_share.fillna(0) > 0
f["tiktok_buyer"] = f.tiktok_share.fillna(0) > 0.5
f["days_since_order"] = (AS_OF - f.last_order).dt.days
f["tenure_years"] = (AS_OF - pd.to_datetime(f.LEAD_CREATED_AT)).dt.days / 365.25

cats = ol.groupby(["LEAD_ID", "CATEGORY"]).size().unstack(fill_value=0)
for c, name in [("Vitamins & Supplements", "bought_vitamins"), ("Herbal Supplements", "bought_herbal"),
                ("Health & Beauty", "bought_beauty")]:
    f[name] = f.LEAD_ID.map(cats[c] > 0 if c in cats else pd.Series(dtype=bool)).fillna(False)
dev = ol[ol.CATEGORY.str.contains("Light Therapy", na=False)].LEAD_ID.unique()
f["bought_device"] = f.LEAD_ID.isin(dev)

f["sms_subscribed"] = f.SMS_CONSENT_STATUS.eq("SUBSCRIBED")
f["is_enriched"] = f.AGE.notna()
f["age_band"] = pd.cut(f.AGE, [0, 35, 45, 55, 65, 120], labels=["<35", "35-44", "45-54", "55-64", "65+"]).astype(str).replace("nan", "unknown")
f["income"] = f.ESTIMATED_INCOME_RANGE.fillna("unknown")
f["gender"] = f.GENDER.fillna("unknown")
f["homeowner"] = f.HOME_OWNERSHIP_STATUS.fillna("unknown")
f["married"] = f.MARITAL_STATUS.fillna("unknown")
f["has_kids"] = f.NUMBER_OF_CHILDREN.fillna(0) > 0
f["retired"] = f.IS_RETIRED.fillna(False).astype(bool)
f["remote_worker"] = f.IS_LIKELY_REMOTE_WORKER.fillna(False).astype(bool)
f["order_band"] = pd.cut(f.n_orders, [-1, 0, 1, 3, 1000], labels=["0", "1", "2-3", "4+"]).astype(str)
f["recency_band"] = pd.cut(f.days_since_order, [-1, 90, 180, 365, 10000],
                           labels=["<90d", "90-180d", "180-365d", "365d+"]).astype(str).replace("nan", "never")
f["tenure_band"] = pd.cut(f.tenure_years, [-1, 0.5, 1, 2, 100], labels=["<6m", "6-12m", "1-2y", "2y+"]).astype(str)

top_sig = af.SIGNAL_KEY.value_counts().head(40).index
sig = af[af.SIGNAL_KEY.isin(top_sig)].assign(v=1).pivot_table(index="LEAD_ID", columns="SIGNAL_KEY", values="v", fill_value=0)
sig.columns = ["aff_" + c for c in sig.columns]
f = f.merge(sig, left_on="LEAD_ID", right_index=True, how="left")
for c in sig.columns: f[c] = f[c].fillna(0).astype(bool)

# ---------- training population: people with >= 10 sends ----------
f = f.merge(lab[["sends", "reads", "read_rate"]], left_on="LEAD_ID", right_index=True, how="left")
train = f[f.sends >= 10].copy()
THRESH = 1 / 7
train["strong_reader"] = train.read_rate >= THRESH
base = train.strong_reader.mean()
print(f"training people: {len(train)}  strong readers: {int(train.strong_reader.sum())}  base rate: {base:.3f}")

# ---------- lift table ----------
cat_cols = ["domain_group", "age_band", "income", "gender", "homeowner", "married", "order_band", "recency_band", "tenure_band"]
bool_cols = ["is_buyer", "is_repeat", "is_subscriber", "tiktok_buyer", "bought_vitamins", "bought_herbal", "bought_beauty",
             "bought_device", "sms_subscribed", "is_enriched", "has_kids", "retired", "remote_worker"] + list(sig.columns)
rows = []
for c in cat_cols:
    for v, g in train.groupby(c):
        rows.append((c, str(v), len(g), g.strong_reader.mean()))
for c in bool_cols:
    g = train[train[c]]
    rows.append((c, "yes", len(g), g.strong_reader.mean() if len(g) else np.nan))
lift = pd.DataFrame(rows, columns=["feature", "value", "people", "reader_rate"])
lift["lift"] = lift.reader_rate / base
lift = lift[lift.people >= 100]
lift.to_csv(f"{OUT}/lift.csv", index=False)
pd.set_option("display.width", 200)
print(lift.sort_values("lift", ascending=False).head(25).round(3).to_string(index=False))
print("--- lowest")
print(lift.sort_values("lift").head(12).round(3).to_string(index=False))
f.to_parquet(f"{OUT}/features.parquet")
train.to_parquet(f"{OUT}/train.parquet")
