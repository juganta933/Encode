"""Create a candidate (unverified) labeled dataset using heuristic labels."""
from __future__ import annotations

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import pandas as pd

from preprocessing.feature_engineering import heuristic_labels, post_text

PROCESSED = "data/processed/creator_posts.parquet"
OUT = "data/labeled/posts_labeled.csv"
N = 600


def main():
    df = pd.read_parquet(PROCESSED)
    # Sample diverse posts.
    sample = df.sample(n=min(N, len(df)), random_state=42).reset_index(drop=True)
    rows = []
    for _, r in sample.iterrows():
        tags = r.get("tags", [])
        if not isinstance(tags, list):
            tags = []
        labs = heuristic_labels(r.get("title", ""), r.get("description", ""), tags)
        rows.append({
            "post_id": r["post_id"],
            "creator_id": r["creator_id"],
            "title": r.get("title", ""),
            "description": r.get("description", ""),
            "tags": "|".join(tags),
            "text": post_text(r.get("title", ""), r.get("description", ""), tags),
            "labels": ";".join(labs),
        })
    out = pd.DataFrame(rows)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    out.to_csv(OUT, index=False)
    print(f"Wrote {len(out)} labeled rows to {OUT}")


if __name__ == "__main__":
    main()
