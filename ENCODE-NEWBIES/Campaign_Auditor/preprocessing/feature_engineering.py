"""Feature engineering helpers for posts and campaigns."""
from __future__ import annotations

import numpy as np
import pandas as pd


def post_text(title: str, description: str = "", tags: list[str] | None = None) -> str:
    parts = [title or "", description or ""]
    if tags:
        parts.append(" ".join(tags))
    return " ".join(p for p in parts if p).strip()


def add_text_column(df: pd.DataFrame) -> pd.DataFrame:
    out = df.copy()
    out["text"] = out.apply(
        lambda r: post_text(r.get("title", ""), r.get("description", ""), r.get("tags", [])),
        axis=1,
    )
    return out


RISK_KEYWORDS = {
    "medical claims": [
        "cure", "treat", "diagnosis", "heal", "medicine", "therapy", "symptom",
        "disease", "prescription", "clinical",
    ],
    "misleading claims": [
        "guaranteed", "miracle", "secret", "instant", "100%", "no side effects",
        "detox", "scam", "get rich",
    ],
}


def heuristic_labels(title: str, description: str = "", tags: list[str] | None = None) -> list[str]:
    """Candidate labels only; not verified ground truth."""
    text = post_text(title, description, tags).lower()
    labels: list[str] = []
    # Coarse topic from keywords.
    topic_map = {
        "Beauty": ["makeup", "lipstick", "cosmetic", "beauty"],
        "Skincare": ["skincare", "skin", "sunscreen", "moisturizer", "acne"],
        "Fitness": ["workout", "gym", "fitness", "exercise", "training"],
        "Gaming": ["game", "gaming", "playstation", "xbox", "steam"],
        "Technology": ["tech", "gadget", "software", "ai", "phone", "laptop"],
        "Lifestyle": ["vlog", "daily", "routine", "travel", "food"],
        "Entertainment": ["movie", "review", "trailer", "netflix", "music"],
        "Education": ["tutorial", "learn", "course", "explained", "guide"],
        "Finance": ["stock", "crypto", "bitcoin", "invest", "trading", "finance"],
    }
    for label, kws in topic_map.items():
        if any(k in text for k in kws):
            labels.append(label)
    if not labels:
        labels.append("Other")
    # Risk labels.
    for risk, kws in RISK_KEYWORDS.items():
        if any(k in text for k in kws):
            labels.append(risk)
    # De-duplicate preserving order.
    seen = set()
    out = []
    for l in labels:
        if l not in seen:
            seen.add(l)
            out.append(l)
    return out
