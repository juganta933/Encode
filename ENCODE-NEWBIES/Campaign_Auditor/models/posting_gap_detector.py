"""Missing posting period detection (Component B)."""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

import numpy as np
import pandas as pd

from models.anomaly_detector import Flag


class PostingGapDetector:
    def __init__(self, gap_ratio_threshold: float = 3.0, min_posts: int = 4):
        self.gap_ratio_threshold = gap_ratio_threshold
        self.min_posts = min_posts

    def detect(self, posts: pd.DataFrame, as_of_date: pd.Timestamp | None = None) -> tuple[list[Flag], dict[str, Any]]:
        flags: list[Flag] = []
        measurements: dict[str, Any] = {}
        if posts is None or len(posts) < 2:
            measurements["insufficient_history"] = True
            return flags, measurements

        df = posts.sort_values("post_date").reset_index(drop=True)
        dates = pd.to_datetime(df["post_date"])
        post_ids = df["post_id"].astype(str).tolist()
        intervals = dates.diff().dt.total_seconds().dropna().to_numpy() / 86400.0
        if len(intervals) == 0:
            measurements["insufficient_history"] = True
            return flags, measurements

        median_interval = float(np.median(intervals))
        max_gap = float(np.max(intervals))
        max_gap_idx = int(np.argmax(intervals)) + 1  # index of post after gap

        # Recent gap: from last post to as_of_date (if provided) or last interval.
        if as_of_date is not None:
            recent_gap = max(0.0, (pd.Timestamp(as_of_date) - dates.iloc[-1]).total_seconds() / 86400.0)
        else:
            recent_gap = float(intervals[-1])

        # Typical gap: median; guard against zero.
        typical = median_interval if median_interval > 0 else 1.0
        gap_score = max_gap / typical
        recent_ratio = recent_gap / typical if typical > 0 else 0.0

        measurements.update({
            "median_interval_days": median_interval,
            "max_gap_days": max_gap,
            "recent_gap_days": recent_gap,
            "gap_score": gap_score,
            "recent_gap_ratio": recent_ratio,
            "n_posts": len(df),
        })

        # Insufficient history: avoid strong conclusions.
        if len(df) < self.min_posts:
            measurements["insufficient_history"] = True
            return flags, measurements

        if gap_score > self.gap_ratio_threshold:
            sev = "high" if gap_score > self.gap_ratio_threshold * 2 else "medium"
            ev = []
            if max_gap_idx < len(post_ids):
                ev = [post_ids[max_gap_idx - 1], post_ids[max_gap_idx]]
            flags.append(Flag(
                type="posting_gap",
                severity=sev,
                detail=f"Longest posting gap {max_gap:.1f} days is {gap_score:.1f}x the typical {median_interval:.1f} days",
                evidence_post_ids=ev,
                measurements={"gap_score": gap_score, "max_gap_days": max_gap, "median_interval_days": median_interval},
            ))

        if recent_ratio > self.gap_ratio_threshold:
            sev = "high" if recent_ratio > self.gap_ratio_threshold * 2 else "medium"
            flags.append(Flag(
                type="recent_posting_gap",
                severity=sev,
                detail=f"Recent gap of {recent_gap:.1f} days is {recent_ratio:.1f}x the typical {median_interval:.1f} days",
                evidence_post_ids=[post_ids[-1]],
                measurements={"recent_gap_ratio": recent_ratio, "recent_gap_days": recent_gap},
            ))

        return flags, measurements
