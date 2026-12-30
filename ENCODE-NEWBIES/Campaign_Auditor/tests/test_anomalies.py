import pandas as pd

from models.anomaly_detector import ViewLikeAnomalyDetector
from models.posting_gap_detector import PostingGapDetector


def make_posts(rows):
    df = pd.DataFrame(rows)
    df["post_date"] = pd.to_datetime(df["post_date"])
    return df


def test_view_spike_detected():
    rows = []
    base = pd.Timestamp("2020-01-01")
    for i in range(8):
        rows.append({"post_id": f"P{i}", "post_date": (base + pd.Timedelta(days=i*3)).date().isoformat(),
                     "title": "t", "description": "d", "tags": [], "views": 1000 + i*10, "likes": 100})
    # inject spike
    rows.append({"post_id": "Pspike", "post_date": (base + pd.Timedelta(days=30)).date().isoformat(),
                 "title": "t", "description": "d", "tags": [], "views": 50000, "likes": 100})
    df = make_posts(rows)
    det = ViewLikeAnomalyDetector(view_z_threshold=2.0)
    flags, _ = det.detect(df)
    types = [f.type for f in flags]
    assert "view_spike" in types or "like_ratio_drop" in types


def test_posting_gap_detected():
    rows = []
    base = pd.Timestamp("2020-01-01")
    for i in range(6):
        rows.append({"post_id": f"P{i}", "post_date": (base + pd.Timedelta(days=i*3)).date().isoformat(),
                     "title": "t", "description": "d", "tags": [], "views": 1000, "likes": 100})
    # big gap
    rows.append({"post_id": "Pgap", "post_date": (base + pd.Timedelta(days=60)).date().isoformat(),
                 "title": "t", "description": "d", "tags": [], "views": 1000, "likes": 100})
    df = make_posts(rows)
    det = PostingGapDetector(gap_ratio_threshold=3.0, min_posts=4)
    flags, _ = det.detect(df)
    types = [f.type for f in flags]
    assert "posting_gap" in types or "recent_posting_gap" in types
