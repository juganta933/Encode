"""Calibrate anomaly thresholds and penalties on a tuning set."""
from __future__ import annotations

import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import numpy as np
import pandas as pd

from auditor.campaign_auditor import CampaignAuditor
from models.content_classifier import ContentClassifier

PROCESSED = "data/processed/creator_posts.parquet"
OUT = "data/processed/score_config.json"


def main():
    df = pd.read_parquet(PROCESSED)
    creators = list(df["creator_id"].unique())[:15]

    clf = None
    if os.path.exists("models/content_classifier.joblib"):
        clf = ContentClassifier.load("models/content_classifier.joblib")

    # Candidate thresholds.
    best = {"view_z_threshold": 3.5, "gap_ratio_threshold": 3.0, "f1": 0.0}
    for vzt in [2.5, 3.0, 3.5, 4.0]:
        for grt in [2.0, 3.0, 4.0]:
            auditor = CampaignAuditor(classifier=clf)
            auditor.view_detector.view_z_threshold = vzt
            auditor.gap_detector.gap_ratio_threshold = grt
            tp = fp = fn = 0
            for cid in creators:
                cdf = df[df["creator_id"] == cid].copy().sort_values("post_date")
                as_of = cdf["post_date"].max()
                # faulted variant
                fdf = cdf.copy()
                cutoff = fdf["post_date"].max() - pd.Timedelta(days=14)
                fdf.loc[fdf["post_date"] >= cutoff, "views"] = fdf.loc[fdf["post_date"] >= cutoff, "views"] * 5
                for variant, is_fault in [(cdf, False), (fdf, True)]:
                    posts = []
                    for _, r in variant.iterrows():
                        tags = r.get("tags", [])
                        if not isinstance(tags, list):
                            tags = []
                        posts.append({
                            "post_id": str(r["post_id"]),
                            "post_date": pd.Timestamp(r["post_date"]).date().isoformat(),
                            "title": str(r.get("title", "")),
                            "description": str(r.get("description", "")),
                            "tags": tags,
                            "views": int(r.get("views", 0)),
                            "likes": int(r.get("likes", 0)),
                        })
                    payload = {
                        "as_of_date": (as_of + pd.Timedelta(days=1)).date().isoformat(),
                        "creator_id": cid,
                        "past_posts": posts,
                        "brief": {"topics": ["skincare", "beauty"], "avoid": ["medical claims"]},
                    }
                    res = auditor.audit(payload)
                    detected = len(res.get("flags", [])) > 0
                    if is_fault and detected:
                        tp += 1
                    if (not is_fault) and detected:
                        fp += 1
                    if is_fault and (not detected):
                        fn += 1
            precision = tp / (tp + fp) if (tp + fp) else 0.0
            recall = tp / (tp + fn) if (tp + fn) else 0.0
            f1 = 2 * precision * recall / (precision + recall) if (precision + recall) else 0.0
            if f1 > best["f1"]:
                best = {"view_z_threshold": vzt, "gap_ratio_threshold": grt, "f1": f1}

    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w") as f:
        json.dump(best, f, indent=2)
    print(json.dumps(best, indent=2))


if __name__ == "__main__":
    main()
