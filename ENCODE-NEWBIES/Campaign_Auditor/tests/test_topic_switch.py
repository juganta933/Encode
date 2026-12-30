import pandas as pd

from models.topic_switch_detector import TopicSwitchDetector


def test_topic_switch_detected():
    rows = []
    base = pd.Timestamp("2020-01-01")
    for i in range(6):
        rows.append({"post_id": f"F{i}", "post_date": (base + pd.Timedelta(days=i*3)).date().isoformat(),
                     "title": "Fitness workout gym exercise routine", "description": "gym training", "tags": ["fitness"], "views": 1000, "likes": 100})
    for i in range(5):
        rows.append({"post_id": f"C{i}", "post_date": (base + pd.Timedelta(days=30 + i*3)).date().isoformat(),
                     "title": "Bitcoin crypto trading blockchain", "description": "stock trading", "tags": ["crypto"], "views": 1000, "likes": 100})
    df = pd.DataFrame(rows)
    df["post_date"] = pd.to_datetime(df["post_date"])
    det = TopicSwitchDetector(similarity_threshold=0.6, min_total_posts=8)
    flags, meas = det.detect(df)
    assert any(f.type == "topic_switch" for f in flags)
