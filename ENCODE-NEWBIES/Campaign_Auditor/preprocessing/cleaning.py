"""Cleaning and standardisation helpers for the YouNiverse posts dataset."""
from __future__ import annotations

import pandas as pd
import numpy as np


STANDARD_COLUMNS = [
    "creator_id", "creator_name", "post_id", "post_date", "title",
    "description", "tags", "views", "likes", "category_id",
    "followers", "duration", "seconds", "is_short", "collected_at",
]


def _split_tags(value) -> list[str]:
    if pd.isna(value):
        return []
    text = str(value).strip()
    if not text:
        return []
    # YouNiverse stores tags as pipe-separated strings.
    return [t.strip() for t in text.split("|") if t.strip()]


def standardize_posts(df: pd.DataFrame) -> pd.DataFrame:
    """Rename raw columns to the internal standard schema."""
    rename = {
        "creator_id": "creator_id",
        "creator_name": "creator_name",
        "video_id": "post_id",
        "date": "post_date",
        "title": "title",
        "description": "description",
        "tags": "tags",
        "views": "views",
        "likes": "likes",
        "category_id": "category_id",
        "followers": "followers",
        "duration": "duration",
        "seconds": "seconds",
        "is_short": "is_short",
        "collected_at": "collected_at",
    }
    out = df.rename(columns=rename).copy()
    # Ensure all standard columns exist.
    for col in STANDARD_COLUMNS:
        if col not in out.columns:
            out[col] = pd.NA
    # Convert tags to lists.
    out["tags"] = out["tags"].apply(_split_tags)
    # Text fields.
    out["title"] = out["title"].fillna("").astype(str)
    out["description"] = out["description"].fillna("").astype(str)
    out["creator_name"] = out["creator_name"].fillna("").astype(str)
    # Numeric coercion.
    out["views"] = pd.to_numeric(out["views"], errors="coerce")
    out["likes"] = pd.to_numeric(out["likes"], errors="coerce")
    out["followers"] = pd.to_numeric(out["followers"], errors="coerce")
    out["category_id"] = pd.to_numeric(out["category_id"], errors="coerce")
    out["seconds"] = pd.to_numeric(out["seconds"], errors="coerce")
    out["is_short"] = pd.to_numeric(out["is_short"], errors="coerce").fillna(0).astype(int)
    # Dates.
    out["post_date"] = pd.to_datetime(out["post_date"], errors="coerce", utc=True)
    out["collected_at"] = pd.to_datetime(out["collected_at"], errors="coerce", utc=True)
    return out[STANDARD_COLUMNS]


def clean_posts(df: pd.DataFrame) -> pd.DataFrame:
    """Remove invalid records, handle missing values, dedupe."""
    df = standardize_posts(df)
    # Drop rows missing critical ids/date/title.
    df = df.dropna(subset=["creator_id", "post_id", "post_date"])
    df = df[df["title"].str.strip() != ""]
    # Reject negative engagement.
    df = df[(df["views"].isna()) | (df["views"] >= 0)]
    df = df[(df["likes"].isna()) | (df["likes"] >= 0)]
    # Fill missing engagement with 0 where absent.
    df["views"] = df["views"].fillna(0).astype("int64")
    df["likes"] = df["likes"].fillna(0).astype("int64")
    df["followers"] = df["followers"].fillna(0).astype("int64")
    df["category_id"] = df["category_id"].fillna(-1).astype("int64")
    # Drop duplicate posts (same creator + post id).
    df = df.drop_duplicates(subset=["creator_id", "post_id"], keep="first")
    # Drop exact duplicate rows (excluding unhashable list columns).
    subset = [c for c in df.columns if c != "tags"]
    df = df.drop_duplicates(subset=subset)
    return df.reset_index(drop=True)


def build_creator_history(df: pd.DataFrame) -> pd.DataFrame:
    """Sort posts chronologically per creator."""
    df = df.sort_values(["creator_id", "post_date", "post_id"]).reset_index(drop=True)
    return df
