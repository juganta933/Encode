"""Campaign fit evaluation (Component E)."""
from __future__ import annotations

from typing import Any

import numpy as np
import pandas as pd
from sklearn.metrics.pairwise import cosine_similarity

from preprocessing.feature_engineering import post_text


def _recency_weights(n: int) -> np.ndarray:
    if n == 0:
        return np.array([])
    # Newer posts (end of chronological list) get higher weight.
    positions = np.arange(n, dtype=float)
    w = np.exp(positions / max(1.0, n - 1))  # increasing
    w = w / w.sum()
    return w


def compute_fit(
    posts: pd.DataFrame,
    brief: dict[str, Any],
    embedder=None,
    classifier=None,
    recent_n: int = 10,
) -> tuple[float | None, list[dict[str, Any]], dict[str, Any]]:
    """Return (fit_score, excluded_findings, measurements)."""
    if posts is None or len(posts) == 0:
        return None, [], {"insufficient_history": True}

    df = posts.sort_values("post_date").reset_index(drop=True)
    if embedder is None:
        from models.topic_switch_detector import get_embedder
        embedder = get_embedder()

    topics = brief.get("topics", []) or []
    avoid = [a.lower() for a in (brief.get("avoid", []) or [])]
    if not topics:
        return None, [], {"error": "no_topics"}

    # Use recent posts.
    rdf = df.tail(min(recent_n, len(df))).copy()
    texts = [post_text(r.get("title", ""), r.get("description", ""), r.get("tags", [])) for _, r in rdf.iterrows()]

    topic_emb = embedder.encode(topics, show_progress_bar=False, convert_to_numpy=True)
    post_emb = embedder.encode(texts, show_progress_bar=False, convert_to_numpy=True)

    # Per-post max similarity to any topic.
    sim_matrix = cosine_similarity(post_emb, topic_emb)  # (posts, topics)
    per_post_max = sim_matrix.max(axis=1) if sim_matrix.shape[1] > 0 else np.zeros(len(texts))
    per_post_max = np.clip(per_post_max, 0.0, 1.0)

    weights = _recency_weights(len(texts))
    base = float(np.dot(weights, per_post_max)) if len(weights) == len(texts) else float(per_post_max.mean())

    # Excluded content detection.
    excluded_findings: list[dict[str, Any]] = []
    penalty = 0.0
    if classifier is not None:
        try:
            preds = classifier.predict(texts)
        except Exception:
            preds = [[] for _ in texts]
        for i, labs in enumerate(preds):
            excluded_labels = [l for l in labs if l.lower() in avoid or l.lower() in {"medical claims", "misleading claims"} and l.lower() in avoid]
            # If avoid lists specific labels, match; also treat risk labels as excluded when in avoid.
            excluded_labels = [l for l in labs if l.lower() in avoid]
            if excluded_labels:
                excluded_findings.append({
                    "post_id": str(rdf.iloc[i]["post_id"]),
                    "labels": excluded_labels,
                })
        if excluded_findings:
            # Calibrated penalty: 0.2 per excluded post, capped at 0.5.
            penalty = min(0.5, 0.2 * len(excluded_findings))

    fit = base - penalty
    fit = float(np.clip(fit, 0.0, 1.0))

    measurements = {
        "base_similarity": base,
        "penalty": penalty,
        "n_recent_posts": len(texts),
        "excluded_count": len(excluded_findings),
    }
    return fit, excluded_findings, measurements
