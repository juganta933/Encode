"""
Automated leakage & mathematical invariant tests for Agent 2: Influencer Intel.

Run with:
  .venv/Scripts/python.exe -m pytest tests/test_leakage.py -v
"""

from __future__ import annotations

import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "training"))

from features import build_feature_dict, compute_log_ratio, extract_title_stats, get_feature_names, invert_log_ratio  # noqa: E402


def test_strict_no_future_leakage() -> None:
    """Adding or mutating posts dated ON or AFTER as_of_date must not change any feature."""
    base_posts = [
        {"post_date": "2026-08-01T12:00:00Z", "views": 10000, "duration_s": 300, "is_short": 0},
        {"post_date": "2026-08-10T12:00:00Z", "views": 12000, "duration_s": 420, "is_short": 0},
        {"post_date": "2026-08-20T12:00:00Z", "views": 11000, "duration_s": 360, "is_short": 0},
    ]
    polluted_posts = base_posts + [
        # Exactly on as_of_date (must be excluded)
        {"post_date": "2026-09-01T00:00:00Z", "views": 99_999_999, "duration_s": 9999, "is_short": 1},
        # Strictly after as_of_date (must be excluded)
        {"post_date": "2026-09-05T12:00:00Z", "views": 50_000_000, "duration_s": 10, "is_short": 1},
    ]

    f_clean, u_clean, n_clean = build_feature_dict(
        as_of_date="2026-09-01T00:00:00Z",
        followers=50000,
        past_posts=base_posts,
        target_duration_s=360,
        target_is_short=0,
        target_title="Upcoming post",
    )
    f_polluted, u_polluted, n_polluted = build_feature_dict(
        as_of_date="2026-09-01T00:00:00Z",
        followers=50000,
        past_posts=polluted_posts,
        target_duration_s=360,
        target_is_short=0,
        target_title="Upcoming post",
    )

    assert n_clean == 3
    assert n_polluted == 3
    assert u_clean == u_polluted
    assert f_clean == f_polluted


def test_target_likes_never_used() -> None:
    """Changing likes on past posts must not affect features."""
    p1 = [{"post_date": "2026-08-01T12:00:00Z", "views": 10000, "likes": 1, "duration_s": 60, "is_short": 1}]
    p2 = [{"post_date": "2026-08-01T12:00:00Z", "views": 10000, "likes": 999999, "duration_s": 60, "is_short": 1}]
    f1, _, _ = build_feature_dict(as_of_date="2026-08-10T00:00:00Z", followers=10000, past_posts=p1)
    f2, _, _ = build_feature_dict(as_of_date="2026-08-10T00:00:00Z", followers=10000, past_posts=p2)
    assert f1 == f2


def test_log_ratio_round_trip() -> None:
    usual = 20000.0
    views = 37179.0
    y = compute_log_ratio(views, usual)
    reconstructed = invert_log_ratio(y, usual)
    assert math.isclose(views, reconstructed, rel_tol=1e-9, abs_tol=1e-9)


def test_title_stats_count_unicode_code_points_and_ascii_digits() -> None:
    """Emoji must count as single code points, matching JS Array.from(title).length."""
    stats = extract_title_stats("🚀 Launch Day! Part #2 😀 Why?")
    assert stats["title_len_chars"] == float(len("🚀 Launch Day! Part #2 😀 Why?"))
    assert stats["title_has_number"] == 1.0
    assert stats["title_has_question"] == 1.0
    assert stats["title_has_exclaim"] == 1.0
    assert stats["title_hashtag_count"] == 1.0
    # Arabic-Indic digit must not count as an ASCII digit in either implementation
    assert extract_title_stats("post ٣")["title_has_number"] == 0.0


def test_new_derived_features_present_and_leakage_free() -> None:
    base = [
        {"post_date": "2026-08-01T12:00:00Z", "views": 10000, "duration_s": 300, "is_short": 0},
        {"post_date": "2026-08-10T12:00:00Z", "views": 14000, "duration_s": 420, "is_short": 1},
    ]
    polluted = base + [
        {"post_date": "2026-09-01T00:00:00Z", "views": 99999999, "duration_s": 10, "is_short": 1}
    ]
    f1, u1, n1 = build_feature_dict(
        as_of_date="2026-09-01T00:00:00Z", followers=50000, past_posts=base,
        target_duration_s=360, target_is_short=0, target_title="Plan",
    )
    f2, u2, n2 = build_feature_dict(
        as_of_date="2026-09-01T00:00:00Z", followers=50000, past_posts=polluted,
        target_duration_s=360, target_is_short=0, target_title="Plan",
    )
    assert n1 == n2 == 2 and u1 == u2 and f1 == f2
    names = get_feature_names(include_title_stats=False)
    assert len(names) == len(set(names))
    assert len(names) == 52
    for key in [
        "ratio_last_1_abs",
        "ratio_3_vs_1",
        "duration_ratio_log",
        "short_shift",
        "posts_per_30d_per_hist",
        "same_format_mean_vs_usual_log",
        "same_format_median_smoothed_vs_usual_log",
        "same_format_y_mean_5",
        "ratio_last_20_mean",
        "y_lag_2",
        "y_trend_3_vs_10",
        "usual_vs_history_mean",
        "short_median_vs_usual_log",
        "ratio_last_30_mean",
        "ratio_last_10_min",
        "views_slope_10",
        "gap_ratio_last_vs_med",
        "posts_last_365d",
        "short_count_log1p",
        "hist_range_log",
        "format_median_diff_log",
        "same_format_logmean_vs_usual_log",
        "same_format_logmean_last10_vs_usual_log",
        "same_format_median_last10_vs_usual_log",
        "target_dur_vs_same_format_log",
        "same_format_y_mean_all",
        "same_format_y_lag_1",
        "other_format_y_mean_5",
    ]:
        assert key in f1


def test_cqr_adjustment_finite_sample_quantile() -> None:
    import numpy as np

    from intel import compute_cqr_adjustment

    y = np.array([0.0, 1.0, -2.0, 0.5, 3.0, -0.5, 0.25, 1.5, -1.0, 0.1])
    q10 = np.full_like(y, -0.5)
    q90 = np.full_like(y, 0.5)
    scores = np.maximum(q10 - y, y - q90)
    expected_sorted = np.sort(scores)
    n = len(y)
    level = min(1.0, math.ceil((n + 1) * 0.80) / n)
    idx = min(n - 1, max(0, int(math.ceil(level * n)) - 1))
    assert compute_cqr_adjustment(y, q10, q90, 0.80) == float(expected_sorted[idx])


def test_submitted_histories_have_no_sensitive_creator_terms() -> None:
    root = Path(__file__).resolve().parent.parent
    hist_path = root / "data" / "processed" / "anon_histories.json"
    posts_path = root / "data" / "raw" / "posts.csv"
    unseen_path = root / "data" / "raw" / "unseen_creators.csv"
    if not (hist_path.exists() and posts_path.exists()):
        return
    import csv as _csv
    import json as _json

    terms: set[str] = set()
    for path in [posts_path, unseen_path]:
        if not path.exists():
            continue
        with path.open(encoding="utf-8-sig", newline="") as f:
            for row in _csv.DictReader(f):
                for key in ("creator_name", "creator_id"):
                    val = (row.get(key) or "").strip()
                    if len(val) >= 3:
                        terms.add(val)
    blob = hist_path.read_text(encoding="utf-8").lower()
    leaked = [t for t in terms if t.lower() in blob]
    assert not leaked, f"Creator names/IDs leaked in anon_histories.json: {leaked[:3]}"
