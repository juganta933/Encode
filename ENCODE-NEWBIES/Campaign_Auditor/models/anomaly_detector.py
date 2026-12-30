"""View/like engagement anomaly detection (Component A)."""
from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Any

import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest


@dataclass
class Flag:
    type: str
    severity: str
    detail: str
    evidence_post_ids: list[str]
    measurements: dict[str, Any] = field(default_factory=dict)


def _robust_z(values: np.ndarray) -> np.ndarray:
    """Robust Z-score using median and MAD. Handles MAD=0."""
    med = np.median(values)
    mad = np.median(np.abs(values - med))
    if mad == 0:
        # Avoid division by zero; only extreme exact deviations get a large score.
        out = np.zeros_like(values, dtype=float)
        out[values != med] = 10.0
        return out
    return 0.6745 * (values - med) / mad


class ViewLikeAnomalyDetector:
    def __init__(
        self,
        view_z_threshold: float = 3.5,
        ratio_z_threshold: float = -3.0,
        iso_contamination: float = 0.05,
        min_posts_for_iso: int = 10,
    ):
        self.view_z_threshold = view_z_threshold
        self.ratio_z_threshold = ratio_z_threshold
        self.iso_contamination = iso_contamination
        self.min_posts_for_iso = min_posts_for_iso

    def detect(self, posts: pd.DataFrame) -> tuple[list[Flag], dict[str, Any]]:
        """Return flags and internal measurements."""
        flags: list[Flag] = []
        measurements: dict[str, Any] = {}
        if posts is None or len(posts) == 0:
            return flags, measurements

        df = posts.sort_values("post_date").reset_index(drop=True).copy()
        n = len(df)
        post_ids = df["post_id"].astype(str).tolist()
        views = df["views"].astype(float).to_numpy()
        likes = df["likes"].astype(float).to_numpy()

        log_views = np.log1p(views)
        # Expanding (past-only) rolling median and MAD for each post.
        rolling_medians = np.array([np.median(log_views[:i]) if i > 0 else log_views[0]
                                   for i in range(n)])
        # Use past values only (shift): median of previous posts.
        past_medians = np.array([np.median(log_views[:i]) if i > 0 else np.nan for i in range(n)])
        past_mads = np.array([
            np.median(np.abs(log_views[:i] - np.median(log_views[:i]))) if i > 1 else np.nan
            for i in range(n)
        ])

        # Robust z per post using past baseline.
        view_z = np.zeros(n)
        for i in range(n):
            if i == 0 or np.isnan(past_mads[i]) or past_mads[i] == 0:
                if past_mads[i] == 0 and i > 0:
                    view_z[i] = 10.0 if log_views[i] != past_medians[i] else 0.0
                else:
                    view_z[i] = 0.0
            else:
                view_z[i] = 0.6745 * (log_views[i] - past_medians[i]) / past_mads[i]

        # Like-to-view ratio analysis.
        ratios = np.where(views > 0, likes / np.where(views == 0, 1.0, views), 0.0)
        ratio_z = np.zeros(n)
        past_ratio_medians = np.array([np.median(ratios[:i]) if i > 0 else np.nan for i in range(n)])
        past_ratio_mads = np.array([
            np.median(np.abs(ratios[:i] - np.median(ratios[:i]))) if i > 1 else np.nan
            for i in range(n)
        ])
        for i in range(n):
            if i == 0 or np.isnan(past_ratio_mads[i]) or past_ratio_mads[i] == 0:
                if past_ratio_mads[i] == 0 and i > 0:
                    ratio_z[i] = -10.0 if ratios[i] != past_ratio_medians[i] else 0.0
                else:
                    ratio_z[i] = 0.0
            else:
                ratio_z[i] = 0.6745 * (ratios[i] - past_ratio_medians[i]) / past_ratio_mads[i]

        measurements["view_z"] = {post_ids[i]: float(view_z[i]) for i in range(n)}
        measurements["ratio_z"] = {post_ids[i]: float(ratio_z[i]) for i in range(n)}

        # View spike flag.
        spike_idx = [i for i in range(n) if i > 0 and view_z[i] > self.view_z_threshold]
        if spike_idx:
            sev = "high" if len(spike_idx) >= 5 or any(view_z[i] >= 6 for i in spike_idx) else ("medium" if len(spike_idx) >= 3 else "low")
            flags.append(Flag(
                type="view_spike",
                severity=sev,
                detail=f"{len(spike_idx)} posts far above usual engagement",
                evidence_post_ids=[post_ids[i] for i in spike_idx],
                measurements={"max_z": float(np.max(view_z[spike_idx])) if spike_idx else 0.0},
            ))

        # Like ratio drop flag.
        drop_idx = [i for i in range(n) if i > 0 and ratio_z[i] < self.ratio_z_threshold]
        if drop_idx:
            sev = "high" if len(drop_idx) >= 5 else ("medium" if len(drop_idx) >= 3 else "low")
            flags.append(Flag(
                type="like_ratio_drop",
                severity=sev,
                detail=f"{len(drop_idx)} posts with abnormally low like-to-view ratio",
                evidence_post_ids=[post_ids[i] for i in drop_idx],
                measurements={"min_z": float(np.min(ratio_z[drop_idx])) if drop_idx else 0.0},
            ))

        # Isolation Forest on creator-window features.
        if n >= self.min_posts_for_iso:
            try:
                # Features: log_views, like_ratio, view_z, consecutive interval.
                dates = pd.to_datetime(df["post_date"])
                intervals = dates.diff().dt.total_seconds().fillna(0).to_numpy() / 86400.0
                X = np.column_stack([log_views, ratios, view_z, intervals])
                iso = IsolationForest(contamination=self.iso_contamination, random_state=42)
                pred = iso.fit_predict(X)
                iso_idx = [i for i in range(n) if pred[i] == -1]
                # Avoid flagging everything; require at least 1 and not all.
                if 0 < len(iso_idx) < n:
                    sev = "medium" if len(iso_idx) >= 3 else "low"
                    flags.append(Flag(
                        type="isolation_forest_anomaly",
                        severity=sev,
                        detail=f"{len(iso_idx)} posts flagged by isolation forest",
                        evidence_post_ids=[post_ids[i] for i in iso_idx],
                        measurements={"count": len(iso_idx)},
                    ))
            except Exception:
                pass

        # Rolling historical engagement comparison: sudden consecutive increases.
        consec_idx = []
        for i in range(1, n):
            if past_medians[i] is not None and not np.isnan(past_medians[i]):
                if log_views[i] > past_medians[i] + 2 * (past_mads[i] if not np.isnan(past_mads[i]) and past_mads[i] > 0 else 1.0):
                    # ensure not already in spike
                    if i not in spike_idx:
                        consec_idx.append(i)
        if consec_idx:
            flags.append(Flag(
                type="engagement_pattern",
                severity="low",
                detail=f"{len(consec_idx)} posts with unusual consecutive engagement",
                evidence_post_ids=[post_ids[i] for i in consec_idx],
                measurements={"count": len(consec_idx)},
            ))

        measurements["rolling_median_log_views"] = {post_ids[i]: float(past_medians[i]) if not np.isnan(past_medians[i]) else None for i in range(n)}
        return flags, measurements
