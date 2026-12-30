import pandas as pd

from models.campaign_fit import compute_fit


def test_fit_score_range():
    rows = [
        {"post_id": "P1", "post_date": "2020-01-01", "title": "skincare routine", "description": "beauty", "tags": ["skincare"], "views": 1000, "likes": 100},
        {"post_id": "P2", "post_date": "2020-01-05", "title": "beauty tips", "description": "skincare", "tags": ["beauty"], "views": 1000, "likes": 100},
    ]
    df = pd.DataFrame(rows)
    df["post_date"] = pd.to_datetime(df["post_date"])
    score, excluded, meas = compute_fit(df, {"topics": ["skincare", "beauty"], "avoid": ["medical claims"]})
    assert score is not None
    assert 0.0 <= score <= 1.0
