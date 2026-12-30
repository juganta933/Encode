"""Build a cleaned, creator-sorted parquet dataset from the raw CSV."""
from __future__ import annotations

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import pandas as pd

from preprocessing.dataset_loader import iter_posts_chunks
from preprocessing.cleaning import clean_posts, build_creator_history
from preprocessing.feature_engineering import add_text_column

RAW = os.environ.get("RAW_POSTS", "posts.csv")
OUT = os.environ.get("PROCESSED_OUT", "data/processed/creator_posts.parquet")


def main():
    chunks = []
    for chunk in iter_posts_chunks(RAW, chunksize=50000):
        cleaned = clean_posts(chunk)
        chunks.append(cleaned)
    df = pd.concat(chunks, ignore_index=True) if chunks else pd.DataFrame()
    df = build_creator_history(df)
    df = add_text_column(df)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    df.to_parquet(OUT, index=False)
    print(f"Wrote {len(df)} rows to {OUT}")
    print("Creators:", df['creator_id'].nunique())


if __name__ == "__main__":
    main()