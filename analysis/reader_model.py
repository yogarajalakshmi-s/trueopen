"""Logistic regression (numpy) for strong-reader propensity; reports holdout AUC and coefficients.
Usage: python3 -I model.py <readers_out_dir>
"""
import sys, json
import numpy as np, pandas as pd

OUT = sys.argv[1]
train = pd.read_parquet(f"{OUT}/train.parquet")
feats = pd.read_parquet(f"{OUT}/features.parquet")

CAT = ["domain_group", "age_band", "income", "gender", "homeowner", "order_band", "recency_band", "tenure_band"]
BOOL = ["is_subscriber", "tiktok_buyer", "bought_herbal", "bought_beauty", "bought_device", "sms_subscribed",
        "has_kids", "retired", "remote_worker"] + [c for c in train.columns if c.startswith("aff_")]

def design(df, cols=None):
    X = pd.get_dummies(df[CAT].astype(str), prefix=CAT, dtype=float)
    X = pd.concat([X, df[BOOL].astype(float)], axis=1)
    if cols is not None:
        X = X.reindex(columns=cols, fill_value=0.0)
    return X

def fit(X, y, l2=1.0, iters=3000, lr=0.1):
    mu, sd = X.mean(0), X.std(0) + 1e-9
    Z = (X - mu) / sd
    w, b = np.zeros(Z.shape[1]), np.log(y.mean() / (1 - y.mean()))
    for _ in range(iters):
        p = 1 / (1 + np.exp(-(Z @ w + b)))
        g = Z.T @ (p - y) / len(y) + l2 * w / len(y)
        w -= lr * g; b -= lr * (p - y).mean()
    return w, b, mu, sd

def predict(model, X):
    w, b, mu, sd = model
    return 1 / (1 + np.exp(-(((X - mu) / sd) @ w + b)))

def auc(y, s):
    r = pd.Series(s).rank().values
    n1 = y.sum(); n0 = len(y) - n1
    return (r[y == 1].sum() - n1 * (n1 + 1) / 2) / (n1 * n0)

rng = np.random.default_rng(7)
y = train.strong_reader.values.astype(float)
X = design(train)
cols = X.columns
idx = rng.permutation(len(train)); cut = int(0.75 * len(idx))
tr, te = idx[:cut], idx[cut:]
model = fit(X.values[tr], y[tr], l2=5.0)
s = predict(model, X.values[te])
print(f"holdout AUC: {auc(y[te], s):.3f}  (0.5 = chance)")
# top decile capture
q = pd.DataFrame({"y": y[te], "s": s}).sort_values("s", ascending=False)
top = q.head(len(q) // 10)
print(f"strong-reader rate: top 10% scored {top.y.mean():.3f} vs base {y[te].mean():.3f} (lift {top.y.mean()/y[te].mean():.2f})")
q["decile"] = pd.qcut(q.s.rank(method='first'), 5, labels=[5, 4, 3, 2, 1])
print(q.groupby("decile", observed=True).y.mean().round(3).to_dict())

# simple model: just tenure + recency
simple = ["tenure_band", "recency_band"]
Xs = pd.get_dummies(train[simple].astype(str), dtype=float)
ms = fit(Xs.values[tr], y[tr], l2=5.0)
print(f"tenure+recency only AUC: {auc(y[te], predict(ms, Xs.values[te])):.3f}")

# refit on all, coefficients
full = fit(X.values, y, l2=5.0)
coef = pd.Series(full[0], index=cols).sort_values()
print("most positive:", coef.tail(10).round(3).to_dict())
print("most negative:", coef.head(8).round(3).to_dict())
json.dump({"cols": list(cols), "w": full[0].tolist(), "b": float(full[1]), "mu": full[2].tolist(), "sd": full[3].tolist()},
          open(f"{OUT}/model.json", "w"))
