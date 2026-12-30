"""Trust score calculation (Component F)."""
from __future__ import annotations

from typing import Any

import numpy as np

DEFAULT_PENALTIES = {
    "view_spike": 0.15,
    "like_ratio_drop": 0.15,
    "isolation_forest_anomaly": 0.10,
    "engagement_pattern": 0.05,
    "posting_gap": 0.20,
    "recent_posting_gap": 0.15,
    "topic_switch": 0.10,
}


class TrustScorer:
    def __init__(self, penalties: dict[str, float] | None = None, overlap_threshold: float = 0.5):
        self.penalties = dict(DEFAULT_PENALTIES if penalties is None else penalties)
        self.overlap_threshold = overlap_threshold

    def score(self, flags: list[dict[str, Any]]) -> tuple[float | None, list[dict[str, Any]]]:
        """Return (trust_score, penalty_records). flags is list of dicts with type/evidence_post_ids."""
        if flags is None:
            flags = []
        # Insufficient data handling is done by caller; here assume flags available.
        applied: list[dict[str, Any]] = []
        penalized_ids: list[set[str]] = []
        total_penalty = 0.0
        # Sort by penalty desc to apply larger first.
        ordered = sorted(flags, key=lambda f: self.penalties.get(f.get("type", ""), 0.0), reverse=True)
        for f in ordered:
            ftype = f.get("type", "")
            base = self.penalties.get(ftype, 0.0)
            if base <= 0:
                continue
            ids = set(f.get("evidence_post_ids") or [])
            # Avoid double-counting correlated anomalies: skip if high overlap with already penalized.
            skip = False
            for prev_ids in penalized_ids:
                if ids and prev_ids:
                    inter = len(ids & prev_ids)
                    union = len(ids | prev_ids)
                    jaccard = inter / union if union else 0.0
                    if jaccard >= self.overlap_threshold:
                        skip = True
                        break
            if skip:
                continue
            amount = base
            # Scale by severity.
            sev = f.get("severity", "low")
            if sev == "medium":
                amount *= 1.0
            elif sev == "low":
                amount *= 0.6
            elif sev == "high":
                amount *= 1.3
            amount = min(amount, 0.4)
            total_penalty += amount
            penalized_ids.append(ids)
            applied.append({
                "type": ftype,
                "amount": round(float(amount), 4),
                "severity": sev,
                "evidence_post_ids": list(ids),
            })

        score = 1.0 - total_penalty
        score = float(np.clip(score, 0.0, 1.0))
        return score, applied
