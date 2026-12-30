"""Topic-switch detection using sentence embeddings (Component C)."""
from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import numpy as np
import pandas as pd
from sklearn.metrics.pairwise import cosine_similarity

from models.anomaly_detector import Flag


_EMBEDDER = None


def get_embedder(model_name: str = "all-MiniLM-L6-v2"):
    global _EMBEDDER
    if _EMBEDDER is None:
        from sentence_transformers import SentenceTransformer
        _EMBEDDER = SentenceTransformer(
            model_name,
            device="cpu",
            model_kwargs={"low_cpu_mem_usage": False},
        )
    return _EMBEDDER


class TopicSwitchDetector:
    def __init__(
        self,
        embedder=None,
        model_name: str = "all-MiniLM-L6-v2",
        recent_n: int = 5,
        similarity_threshold: float = 0.5,
        min_total_posts: int = 8,
    ):
        self.embedder = embedder
        self.model_name = model_name
        self.recent_n = recent_n
        self.similarity_threshold = similarity_threshold
        self.min_total_posts = min_total_posts

    def _embedder(self):
        if self.embedder is not None:
            return self.embedder
        return get_embedder(self.model_name)

    def _text(self, row) -> str:
        title = row.get("title", "") if isinstance(row, dict) else getattr(row, "title", "")
        desc = row.get("description", "") if isinstance(row, dict) else getattr(row, "description", "")
        tags = row.get("tags", []) if isinstance(row, dict) else getattr(row, "tags", [])
        from preprocessing.feature_engineering import post_text
        return post_text(str(title), str(desc), list(tags) if isinstance(tags, (list, tuple)) else [])

    def detect(self, posts: pd.DataFrame) -> tuple[list[Flag], dict[str, Any]]:
        flags: list[Flag] = []
        measurements: dict[str, Any] = {}
        if posts is None or len(posts) < self.min_total_posts:
            measurements["insufficient_history"] = True
            measurements["n_posts"] = 0 if posts is None else len(posts)
            return flags, measurements

        df = posts.sort_values("post_date").reset_index(drop=True)
        n = len(df)
        recent_n = min(self.recent_n, n // 2)
        if recent_n < 2 or n - recent_n < 2:
            measurements["insufficient_history"] = True
            return flags, measurements

        recent_df = df.tail(recent_n)
        earlier_df = df.iloc[:-recent_n]

        texts_recent = [self._text(r) for _, r in recent_df.iterrows()]
        texts_earlier = [self._text(r) for _, r in earlier_df.iterrows()]

        emb = self._embedder()
        er = emb.encode(texts_recent, show_progress_bar=False, convert_to_numpy=True)
        ee = emb.encode(texts_earlier, show_progress_bar=False, convert_to_numpy=True)
        cr = er.mean(axis=0, keepdims=True)
        ce = ee.mean(axis=0, keepdims=True)
        sim = float(cosine_similarity(cr, ce)[0, 0])
        measurements["recent_vs_earlier_similarity"] = sim
        measurements["recent_n"] = recent_n
        measurements["earlier_n"] = len(earlier_df)

        if sim < self.similarity_threshold:
            sev = "high" if sim < 0.3 else "medium"
            flags.append(Flag(
                type="topic_switch",
                severity=sev,
                detail=f"Recent content differs from earlier history (cosine similarity {sim:.2f})",
                evidence_post_ids=recent_df["post_id"].astype(str).tolist(),
                measurements={"similarity": sim},
            ))
        return flags, measurements
