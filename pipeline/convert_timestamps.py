"""Rewrite the Minerva parquet files so Databricks can read them.

Databricks rejects nanosecond timestamps (PARQUET_TYPE_ILLEGAL) and Delta cannot store all-null
(void) columns. This casts ns timestamps to microseconds and drops void columns.

Usage: python3 -I convert_timestamps.py <input_dir> <output_dir>
"""
import glob, os, sys
import pyarrow as pa, pyarrow.parquet as pq

src, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
for f in sorted(glob.glob(os.path.join(src, "*.parquet"))):
    t = pq.read_table(f)
    cols, names = [], []
    for name, col in zip(t.column_names, t.columns):
        if pa.types.is_null(col.type):
            continue
        if pa.types.is_timestamp(col.type) and col.type.unit == "ns":
            col = col.cast(pa.timestamp("us", tz=col.type.tz), safe=False)
        cols.append(col); names.append(name)
    pq.write_table(pa.table(cols, names=names), os.path.join(out, os.path.basename(f)))
    print("wrote", os.path.basename(f))
