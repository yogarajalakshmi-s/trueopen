"""What makes a single email get read by a human? Usage: python3 -I email_level.py <data_dir>"""
import sys
import numpy as np, pandas as pd
D = sys.argv[1]
m = pd.read_parquet(f"{D}/MARKETING_MESSAGE_FACTS.parquet",
                    columns=["LEAD_ID", "SENT_AT", "CAMPAIGN_ID", "FLOW_NAME", "EMAIL_DOMAIN", "IS_HUMAN_OPEN", "IS_HUMAN_CLICK"])
dc = pd.read_parquet(f"{D}/DIM_MARKETING_CAMPAIGNS.parquet", columns=["CAMPAIGN_ID", "CAMPAIGN_NAME"])
m["real"] = (m.IS_HUMAN_OPEN | m.IS_HUMAN_CLICK).astype(int)
m["t"] = pd.to_datetime(m.SENT_AT)
m = m.sort_values(["LEAD_ID", "t"]).reset_index(drop=True)
base = m.real.mean()
print(f"emails {len(m)}  human-read rate {base:.3f}")

def show(col, min_n=2000, k=12):
    g = m.groupby(col).real.agg(["size", "mean"]).query("size >= @min_n").sort_values("mean", ascending=False)
    g["lift"] = g["mean"] / base
    print(f"\n== {col}"); print(g.head(k).round(3).to_string())

m["kind"] = np.where(m.FLOW_NAME.notna(), "flow: " + m.FLOW_NAME.fillna(""), "campaign")
show("kind", 1000)
# campaign theme from the (randomised) name is unreliable; type tag kept per README
nm = dc.set_index("CAMPAIGN_ID").CAMPAIGN_NAME.str.upper()
def theme(s):
    if pd.isna(s): return None
    for k in ["PROMO", "EDU", "TESTIMONIAL", "BFCM", "BLACK FRIDAY", "HOLIDAY", "LAUNCH", "SALE"]:
        if k in s: return k
    return "other"
m["theme"] = m.CAMPAIGN_ID.map(nm).map(theme)
show("theme", 1000)
m["hour_utc"] = m.t.dt.hour; show("hour_utc", 3000, 8)
m["weekday"] = m.t.dt.day_name(); show("weekday", 3000, 7)

# behaviour: emails received in prior 7 days (fatigue) and the person's previous real read
m["prev_t"] = m.groupby("LEAD_ID").t.shift()
m["n"] = m.groupby("LEAD_ID").cumcount()
roll = m.set_index("t").groupby("LEAD_ID").real.rolling("7D").count().reset_index(level=0, drop=True).values
m["sent_7d"] = roll - 1
m["sent_7d_band"] = pd.cut(m.sent_7d, [-1, 0, 2, 4, 100], labels=["0", "1-2", "3-4", "5+"]).astype(str)
show("sent_7d_band", 1000)
# last real read before this email
m["last_read_t"] = m.t.where(m.real == 1)
m["last_read_t"] = m.groupby("LEAD_ID").last_read_t.transform(lambda s: s.shift().ffill())
m["days_since_read"] = (m.t - m.last_read_t).dt.days
m["read_recency"] = pd.cut(m.days_since_read, [-1, 7, 30, 90, 1000], labels=["<7d", "7-30d", "30-90d", "90d+"]).astype(str).replace("nan", "never read before")
show("read_recency", 1000)
m["prior_reads"] = m.groupby("LEAD_ID").real.transform(lambda s: s.shift().fillna(0).cumsum())
m["prior_rate"] = m.prior_reads / m.n.replace(0, np.nan)
m["prior_rate_band"] = pd.cut(m.prior_rate, [-0.01, 0, 0.1, 0.25, 1.01], labels=["0%", "0-10%", "10-25%", "25%+"]).astype(str).replace("nan", "first email")
show("prior_rate_band", 1000)
m["seq"] = pd.cut(m.n, [-1, 0, 4, 19, 1000], labels=["1st email", "2-5", "6-20", "21+"]).astype(str)
show("seq", 1000)

# AUC of past behaviour alone
def auc(y, s):
    r = pd.Series(s).rank().values; n1 = y.sum(); n0 = len(y) - n1
    return (r[y == 1].sum() - n1 * (n1 + 1) / 2) / (n1 * n0)
ok = m.n >= 5
s = m.loc[ok, "prior_rate"].values + 0.5 * (m.loc[ok, "days_since_read"].fillna(999).values < 30)
print(f"\nAUC, past reading behaviour only (emails after the 5th): {auc(m.loc[ok,'real'].values, s):.3f}")
