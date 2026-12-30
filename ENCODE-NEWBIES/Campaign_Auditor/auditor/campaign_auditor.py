"""Campaign Auditor orchestrator (Agent 3)."""
from __future__ import annotations

from datetime import date
from typing import Any

import pandas as pd

from auditor.output_schema import AuditRequest, AuditResponse
from auditor.trust_score import TrustScorer
from models.anomaly_detector import ViewLikeAnomalyDetector
from models.posting_gap_detector import PostingGapDetector
from models.topic_switch_detector import TopicSwitchDetector
from models.content_classifier import ContentClassifier
from models.campaign_fit import compute_fit


class CampaignAuditor:
    def __init__(
        self,
        classifier: ContentClassifier | None = None,
        trust_penalties: dict[str, float] | None = None,
    ):
        self.classifier = classifier
        self.view_detector = ViewLikeAnomalyDetector()
        self.gap_detector = PostingGapDetector()
        self.topic_detector = TopicSwitchDetector()
        self.trust_scorer = TrustScorer(penalties=trust_penalties)

    def _to_frame(self, posts: list[dict[str, Any]]) -> pd.DataFrame:
        rows = []
        for p in posts:
            rows.append({
                "post_id": p["post_id"],
                "post_date": p["post_date"],
                "title": p.get("title", "") or "",
                "description": p.get("description", "") or "",
                "tags": p.get("tags", []) or [],
                "views": p.get("views", 0),
                "likes": p.get("likes", 0),
            })
        if not rows:
            return pd.DataFrame(columns=["post_id", "post_date", "title", "description", "tags", "views", "likes"])
        df = pd.DataFrame(rows)
        df["post_date"] = pd.to_datetime(df["post_date"], errors="coerce", utc=True)
        return df

    def audit(self, payload: dict[str, Any]) -> dict[str, Any]:
        req = AuditRequest(**payload)
        as_of = req.as_of_date

        # Filter future posts (never use posts on or after as_of_date).
        filtered = []
        seen_ids = set()
        for p in req.past_posts:
            pdate = p.post_date
            if pdate >= as_of:
                continue
            if p.post_id in seen_ids:
                continue
            seen_ids.add(p.post_id)
            filtered.append(p.model_dump())

        # Sort chronologically.
        filtered.sort(key=lambda x: (x["post_date"], x["post_id"]))

        df = self._to_frame(filtered)

        flags: list[dict[str, Any]] = []
        excluded: list[dict[str, Any]] = []
        trust_score = None
        fit_score = None
        status = "ok"

        if len(df) == 0:
            status = "insufficient_data"
        else:
            # Run detectors.
            v_flags, _ = self.view_detector.detect(df)
            g_flags, _ = self.gap_detector.detect(df, as_of_date=pd.Timestamp(as_of, tz="UTC"))
            t_flags, _ = self.topic_detector.detect(df)
            for fl in (v_flags + g_flags + t_flags):
                flags.append({
                    "type": fl.type,
                    "severity": fl.severity,
                    "detail": fl.detail,
                    "evidence_post_ids": fl.evidence_post_ids,
                })

            # Trust score.
            if len(df) >= 3:
                ts, _ = self.trust_scorer.score(flags)
                trust_score = ts
            else:
                trust_score = None

            # Campaign fit.
            fit_score, excluded, _ = compute_fit(df, req.brief.model_dump(), embedder=self.topic_detector._embedder(), classifier=self.classifier)
            if fit_score is None and len(df) == 0:
                status = "insufficient_data"

        # Build response.
        flag_outs = [f for f in flags]
        resp = AuditResponse(
            creator_id=req.creator_id,
            as_of_date=req.as_of_date.isoformat(),
            trust_score=trust_score,
            fit_score=fit_score,
            status=status,
            flags=flag_outs,
            excluded_content_found=excluded,
        )
        return resp.model_dump()
