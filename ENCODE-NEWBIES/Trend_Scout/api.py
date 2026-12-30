import math
import re
from datetime import datetime, timedelta
from typing import List, Optional
from fastapi import FastAPI
from pydantic import BaseModel

from tag_data import TOPICS

app = FastAPI(title="Trend Scout API", version="1.0.0")


class PostItem(BaseModel):
    creator_id: str
    post_date: str
    title: str = ""
    tags: List[str] = []


class TrendRequest(BaseModel):
    schema_version: Optional[str] = "1.0"
    as_of_date: str
    posts: List[PostItem]


COMPILED = {k: re.compile(v, re.IGNORECASE) for k, v in TOPICS.items()}


@app.get("/health")
def health():
    return {"status": "ok", "topics_count": len(TOPICS)}


@app.post("/trend-scout/run")
def run_trend_scout(req: TrendRequest):
    as_of = datetime.fromisoformat(req.as_of_date[:10])
    cutoff = as_of - timedelta(days=56)

    stats = {
        k: {"recent": 0, "older": 0, "words": set([k.replace("_", " ")])}
        for k in TOPICS
    }

    for p in req.posts:
        try:
            pdate = datetime.fromisoformat(p.post_date[:10])
        except ValueError:
            continue
        if pdate >= as_of:
            continue
        is_recent = pdate >= cutoff
        text = f"{p.title} {' '.join(p.tags)}"
        for topic, pattern in COMPILED.items():
            if pattern.search(text):
                if is_recent:
                    stats[topic]["recent"] += 1
                else:
                    stats[topic]["older"] += 1
                for tag in p.tags[:3]:
                    clean = tag.strip().lower()
                    if clean:
                        stats[topic]["words"].add(clean)

    ranked = []
    for topic, s in stats.items():
        if s["recent"] == 0 and s["older"] == 0:
            continue
        growth = math.log((s["recent"] + 1) / (s["older"] + 1))
        score = s["recent"] * (1.0 + max(0.0, growth))
        ranked.append((score, topic, s, growth))

    ranked.sort(key=lambda x: x[0], reverse=True)
    top_topics = []
    for idx, (_score, topic, s, growth) in enumerate(ranked[:8], start=1):
        top_topics.append(
            {
                "rank": idx,
                "topic_id": f"topic_{topic}",
                "label": topic.replace("_", " ").title(),
                "keywords": sorted(s["words"])[:6],
                "growth_log_ratio": round(growth, 3),
                "recent_posts_8w": s["recent"],
            }
        )

    return {
        "model_version": "trend-scout-v2-30topics",
        "top_topics": top_topics,
    }
