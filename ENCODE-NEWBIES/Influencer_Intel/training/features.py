"""
Shared, strictly past-only feature engineering for Agent 2: Influencer Intel.

IMPORTANT:
- Every feature is computed strictly from posts with `post_date < as_of_date`
  plus allowed static/planned attributes of the target post.
- Target-post `likes`, `views`, or future posts are NEVER read by this module.
- This logic is mirrored 1-to-1 in TypeScript (`packages/agents/intel/src/features.ts`)
  and verified by parity & leakage tests.
"""

from __future__ import annotations

import math
from datetime import datetime, timezone
from typing import Iterable, Sequence

USUAL_WINDOW = 10
MIN_HISTORY_POSTS = 1

# Exact feature order shared between Python training, ONNX export, and Node.js inference.
BASE_FEATURE_NAMES: list[str] = [
    "log_usual_views",
    "log_followers",
    "log_usual_per_follower",
    "history_posts_log1p",
    "ratio_last_1",
    "ratio_last_3_mean",
    "ratio_last_5_mean",
    "ratio_last_10_std",
    "ratio_last_10_mad",
    "ratio_trend_3_vs_10",
    "short_share_last_10",
    "median_duration_log1p_last_10",
    "days_since_last_post_log1p",
    "posts_per_30d",
    "target_is_short",
    "target_duration_log1p",
    "target_weekday",
    "target_hour",
    "target_is_weekend",
    # Derived interaction/scale features (all strictly past-only + planned target attributes)
    "ratio_last_1_abs",
    "ratio_3_vs_1",
    "duration_ratio_log",
    "short_shift",
    "posts_per_30d_per_hist",
]

TITLE_STAT_FEATURE_NAMES: list[str] = [
    "title_len_chars",
    "title_len_words",
    "title_has_question",
    "title_has_exclaim",
    "title_has_number",
    "title_hashtag_count",
]

# Scale-normalized same-format history + lagged dynamics features.
# All are computed only from strictly earlier posts, and are normalized by the
# creator's own usual-views baseline (so they transfer to unseen creators).
HISTORY_DYNAMIC_FEATURE_NAMES: list[str] = [
    "ratio_last_20_mean",
    "usual_vs_history_mean",
    "short_median_vs_usual_log",
    "same_format_mean_vs_usual_log",
    "same_format_median_vs_usual_log",
    "same_format_median_smoothed_vs_usual_log",
    "same_format_median_last5_vs_usual_log",
    "same_format_median_last20_vs_usual_log",
    "same_format_last_vs_usual_log",
    "same_format_y_mean_5",
    "same_format_y_median_all",
    "y_lag_2",
    "y_trend_3_vs_10",
]

# Additional strictly past-only, scale-normalized format-history, dynamics,
# and posting-cadence features (all title-free and free of creator-absolute scale).
EXTRA_DYNAMIC_FEATURE_NAMES: list[str] = [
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
]

# Curated feature subset selected on training-only temporal CV / group (creator)
# CV validation for cross-creator generalization (kept title-free, no absolute
# creator-scale fields). All features are strictly past-only and scale-normalized.
MODEL_FEATURE_NAMES: list[str] = [
    "same_format_median_last20_vs_usual_log",
    "same_format_median_last5_vs_usual_log",
    "same_format_logmean_last10_vs_usual_log",
    "same_format_median_smoothed_vs_usual_log",
    "same_format_logmean_vs_usual_log",
    "same_format_median_vs_usual_log",
    "target_dur_vs_same_format_log",
    "same_format_mean_vs_usual_log",
    "ratio_last_5_mean",
    "same_format_median_last10_vs_usual_log",
    "views_slope_10",
    "duration_ratio_log",
    "same_format_y_median_all",
    "same_format_y_mean_5",
    "same_format_last_vs_usual_log",
    "same_format_y_mean_all",
    "gap_ratio_last_vs_med",
    "other_format_y_mean_5",
    "short_count_log1p",
    "ratio_last_30_mean",
    "hist_range_log",
    "ratio_last_10_min",
    "ratio_last_3_mean",
    "format_median_diff_log",
    "same_format_y_lag_1",
    "posts_last_365d",
]


def parse_iso_datetime(value: str) -> datetime:
    """Parse an ISO-8601 date or timestamp string into a timezone-aware UTC datetime."""
    text = str(value).strip()
    if text.endswith("Z"):
        text = text[:-1] + "+00:00"
    dt = datetime.fromisoformat(text)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def median(values: Sequence[float]) -> float:
    if not values:
        return 0.0
    s = sorted(values)
    n = len(s)
    mid = n // 2
    if n % 2 == 1:
        return float(s[mid])
    return 0.5 * (float(s[mid - 1]) + float(s[mid]))


def _mean_or_zero(values: Sequence[float]) -> float:
    return float(sum(values) / len(values)) if values else 0.0


def _slope_or_zero(values: Sequence[float]) -> float:
    n = len(values)
    if n < 2:
        return 0.0
    mx = (n - 1) / 2.0
    my = _mean_or_zero(values)
    den = sum((x - mx) * (x - mx) for x in range(n))
    if den == 0.0:
        return 0.0
    num = sum((x - mx) * (values[x] - my) for x in range(n))
    return num / den


def compute_dynamic_y_history(
    eligible: Sequence[tuple[datetime, float, float, float]], window: int = USUAL_WINDOW
) -> list[float | None]:
    """For each earlier post, compute its own past-only log-ratio to its prior usual-views.

    Posts sharing the exact same timestamp as a post are excluded from that post's
    baseline (strictly earlier timestamps only), which also makes the result
    invariant to ordering among same-timestamp ties. The first (or no-history)
    post has no baseline and yields ``None``.
    """
    n = len(eligible)
    out: list[float | None] = [None] * n
    prior_views: list[float] = []
    i = 0
    while i < n:
        j = i + 1
        while j < n and eligible[j][0] == eligible[i][0]:
            j += 1
        if prior_views:
            prior_usual = compute_usual_views(prior_views, window=window)
            for k in range(i, j):
                out[k] = compute_log_ratio(eligible[k][1], prior_usual)
        prior_views.extend(eligible[k][1] for k in range(i, j))
        i = j
    return out


def compute_usual_views(past_views: Sequence[float], window: int = USUAL_WINDOW) -> float:
    """Median of the creator's latest up to `window` eligible earlier posts."""
    if not past_views:
        return 0.0
    recent = past_views[-window:]
    return max(0.0, median(recent))


def compute_log_ratio(views: float, usual_views: float) -> float:
    """Target transformation: y = log((result + 1) / (usual + 1))."""
    return math.log((max(0.0, float(views)) + 1.0) / (max(0.0, float(usual_views)) + 1.0))


def invert_log_ratio(log_ratio: float, usual_views: float) -> float:
    """Back-conversion: views = (usual + 1) * exp(y) - 1, clamped to >= 0."""
    # Clamp exponent mildly to avoid numerical overflow on malformed inputs
    y = max(-20.0, min(20.0, float(log_ratio)))
    return max(0.0, (max(0.0, float(usual_views)) + 1.0) * math.exp(y) - 1.0)


def extract_title_stats(title: str | None) -> dict[str, float]:
    t = (title or "").strip()
    words = [w for w in t.split() if w]
    return {
        "title_len_chars": float(len(t)),
        "title_len_words": float(len(words)),
        "title_has_question": 1.0 if "?" in t else 0.0,
        "title_has_exclaim": 1.0 if "!" in t else 0.0,
        # Keep ASCII-only digit detection in exact parity with TypeScript (`[0-9]`)
        "title_has_number": 1.0 if any("0" <= ch <= "9" for ch in t) else 0.0,
        "title_hashtag_count": float(t.count("#")),
    }


def get_feature_names(include_title_stats: bool = True) -> list[str]:
    names = BASE_FEATURE_NAMES + HISTORY_DYNAMIC_FEATURE_NAMES + EXTRA_DYNAMIC_FEATURE_NAMES
    if include_title_stats:
        return names + TITLE_STAT_FEATURE_NAMES
    return names


def build_feature_dict(
    *,
    as_of_date: str | datetime,
    followers: float,
    past_posts: Iterable[dict],
    target_duration_s: float | None = None,
    target_is_short: int | bool | None = None,
    target_title: str | None = None,
    include_title_stats: bool = True,
    usual_window: int = USUAL_WINDOW,
) -> tuple[dict[str, float], float, int]:
    """
    Build strictly past-only feature dictionary for a single prediction request.

    Any post in `past_posts` with `post_date >= as_of_date` is strictly ignored.

    Returns:
        (feature_dict, usual_views, history_posts_count)
    """
    as_of_dt = parse_iso_datetime(as_of_date) if isinstance(as_of_date, str) else as_of_date.astimezone(timezone.utc)

    # STRICT NO-LEAKAGE GUARD: keep only posts strictly earlier than as_of_dt
    eligible: list[tuple[datetime, float, float, float]] = []
    for p in past_posts:
        raw_date = p.get("post_date") or p.get("date")
        if not raw_date:
            continue
        p_dt = parse_iso_datetime(raw_date) if isinstance(raw_date, str) else raw_date.astimezone(timezone.utc)
        if p_dt >= as_of_dt:
            continue
        views = max(0.0, float(p.get("views", 0.0)))
        dur_raw = p.get("duration_s", p.get("seconds", 0.0))
        duration_s = max(0.0, float(dur_raw if dur_raw is not None else 0.0))
        short_raw = p.get("is_short", 0)
        is_short = 1.0 if (short_raw is True or str(short_raw) == "1" or short_raw == 1) else 0.0
        eligible.append((p_dt, views, duration_s, is_short))

    # Sort oldest -> newest
    eligible.sort(key=lambda item: item[0])
    history_posts = len(eligible)
    views_all = [x[1] for x in eligible]
    usual_views = compute_usual_views(views_all, window=usual_window)

    recent = eligible[-usual_window:]
    recent_views = [x[1] for x in recent]
    recent_ratios = [compute_log_ratio(v, usual_views) for v in recent_views]

    if recent_ratios:
        ratio_last_1 = recent_ratios[-1]
        ratio_last_3_mean = sum(recent_ratios[-3:]) / len(recent_ratios[-3:])
        ratio_last_5_mean = sum(recent_ratios[-5:]) / len(recent_ratios[-5:])
        mean_r = sum(recent_ratios) / len(recent_ratios)
        var_r = sum((r - mean_r) ** 2 for r in recent_ratios) / len(recent_ratios)
        ratio_last_10_std = math.sqrt(var_r)
        med_r = median(recent_ratios)
        ratio_last_10_mad = median([abs(r - med_r) for r in recent_ratios])
        ratio_trend_3_vs_10 = ratio_last_3_mean - mean_r
    else:
        ratio_last_1 = 0.0
        ratio_last_3_mean = 0.0
        ratio_last_5_mean = 0.0
        ratio_last_10_std = 0.0
        ratio_last_10_mad = 0.0
        ratio_trend_3_vs_10 = 0.0

    if recent:
        short_share_last_10 = sum(x[3] for x in recent) / len(recent)
        median_duration_s = median([x[2] for x in recent])
        days_since_last = max(0.0, (as_of_dt - recent[-1][0]).total_seconds() / 86400.0)
    else:
        short_share_last_10 = 0.0
        median_duration_s = 0.0
        days_since_last = 30.0

    # Posting frequency over the 30 days strictly before as_of_dt
    window_start_ts = as_of_dt.timestamp() - 30.0 * 86400.0
    posts_in_30d = sum(1 for x in eligible if x[0].timestamp() >= window_start_ts)
    posts_per_30d = float(posts_in_30d)

    safe_followers = max(0.0, float(followers))
    log_usual_views = math.log1p(usual_views)
    log_followers = math.log1p(safe_followers)
    log_usual_per_follower = math.log((usual_views + 1.0) / (safe_followers + 1.0))

    # For a future post without explicit duration/format, fall back to creator's recent habits
    if target_is_short is None:
        t_short = 1.0 if short_share_last_10 >= 0.5 else 0.0
    else:
        t_short = 1.0 if (target_is_short is True or str(target_is_short) == "1" or target_is_short == 1) else 0.0

    if target_duration_s is None:
        t_dur = median_duration_s
    else:
        t_dur = max(0.0, float(target_duration_s))

    weekday = float(as_of_dt.weekday())  # Monday=0 .. Sunday=6
    hour = float(as_of_dt.hour)
    is_weekend = 1.0 if weekday >= 5.0 else 0.0

    log1p_median_duration = math.log1p(median_duration_s)
    log1p_target_duration = math.log1p(t_dur)

    # --- Scale-normalized same-format history + lagged dynamics (strictly past-only) ---
    is_short_all = [x[3] for x in eligible]
    durs_all = [x[2] for x in eligible]
    same_format_views = [views_all[k] for k in range(history_posts) if is_short_all[k] == t_short]
    same_format_durs = [durs_all[k] for k in range(history_posts) if is_short_all[k] == t_short]
    short_views = [views_all[k] for k in range(history_posts) if is_short_all[k] == 1.0]
    long_views = [views_all[k] for k in range(history_posts) if is_short_all[k] == 0.0]
    ratio_last_20_mean = (
        _mean_or_zero([compute_log_ratio(v, usual_views) for v in views_all[-20:]]) if views_all else 0.0
    )
    ratio_last_30_mean = (
        _mean_or_zero([compute_log_ratio(v, usual_views) for v in views_all[-30:]]) if views_all else 0.0
    )
    usual_vs_history_mean = (
        log_usual_views - _mean_or_zero([math.log1p(v) for v in views_all]) if views_all else 0.0
    )

    recent_10_views = views_all[-10:]
    recent_10_ratios = [compute_log_ratio(v, usual_views) for v in recent_10_views]
    ratio_last_10_min = min(recent_10_ratios) if recent_10_ratios else 0.0
    log_views_all = [math.log1p(v) for v in views_all]
    hist_range_log = (max(log_views_all) - min(log_views_all)) if log_views_all else 0.0
    views_slope_10 = (
        _slope_or_zero([math.log1p(v) for v in recent_10_views]) if len(recent_10_views) >= 3 else 0.0
    )

    gaps = [
        (eligible[k][0] - eligible[k - 1][0]).total_seconds() / 86400.0
        for k in range(1, history_posts)
    ]
    if gaps:
        med_gap = median(gaps[-9:])
        gap_ratio_last_vs_med = math.log1p(days_since_last) - math.log1p(med_gap)
    else:
        gap_ratio_last_vs_med = 0.0
    window_start_365_ts = as_of_dt.timestamp() - 365.0 * 86400.0
    posts_last_365d = float(sum(1 for x in eligible if x[0].timestamp() >= window_start_365_ts))

    if same_format_views:
        same_mean = _mean_or_zero(same_format_views)
        same_median = median(same_format_views)
        same_count = len(same_format_views)
        same_format_mean_vs_usual_log = math.log((same_mean + 1.0) / (usual_views + 1.0))
        same_format_median_vs_usual_log = compute_log_ratio(same_median, usual_views)
        same_format_median_smoothed_vs_usual_log = math.log(
            (((same_median * same_count) + 2.0 * usual_views) / (same_count + 2.0) + 1.0)
            / (usual_views + 1.0)
        )
        same_format_median_last5_vs_usual_log = compute_log_ratio(median(same_format_views[-5:]), usual_views)
        same_format_median_last10_vs_usual_log = compute_log_ratio(median(same_format_views[-10:]), usual_views)
        same_format_median_last20_vs_usual_log = compute_log_ratio(median(same_format_views[-20:]), usual_views)
        same_format_last_vs_usual_log = compute_log_ratio(same_format_views[-1], usual_views)
        same_format_logmean_vs_usual_log = _mean_or_zero(
            [compute_log_ratio(v, usual_views) for v in same_format_views]
        )
        same_format_logmean_last10_vs_usual_log = _mean_or_zero(
            [compute_log_ratio(v, usual_views) for v in same_format_views[-10:]]
        )
        target_dur_vs_same_format_log = log1p_target_duration - math.log1p(median(same_format_durs))
    else:
        same_format_mean_vs_usual_log = 0.0
        same_format_median_vs_usual_log = 0.0
        same_format_median_smoothed_vs_usual_log = 0.0
        same_format_median_last5_vs_usual_log = 0.0
        same_format_median_last10_vs_usual_log = 0.0
        same_format_median_last20_vs_usual_log = 0.0
        same_format_last_vs_usual_log = 0.0
        same_format_logmean_vs_usual_log = 0.0
        same_format_logmean_last10_vs_usual_log = 0.0
        target_dur_vs_same_format_log = 0.0

    short_median_vs_usual_log = (
        compute_log_ratio(median(short_views), usual_views) if short_views else 0.0
    )
    short_count_log1p = math.log1p(float(len(short_views)))
    format_median_diff_log = (
        (compute_log_ratio(median(short_views), usual_views) if short_views else 0.0)
        - (compute_log_ratio(median(long_views), usual_views) if long_views else 0.0)
        if (short_views and long_views)
        else 0.0
    )

    dyn_y_all = compute_dynamic_y_history(eligible, window=usual_window)
    past_dyn_y = [v for v in dyn_y_all if v is not None]
    same_format_dyn_y = [
        dyn_y_all[k]
        for k in range(history_posts)
        if dyn_y_all[k] is not None and is_short_all[k] == t_short
    ]
    other_format_dyn_y = [
        dyn_y_all[k]
        for k in range(history_posts)
        if dyn_y_all[k] is not None and is_short_all[k] != t_short
    ]
    same_format_y_mean_5 = _mean_or_zero(same_format_dyn_y[-5:])
    same_format_y_median_all = median(same_format_dyn_y)
    same_format_y_mean_all = _mean_or_zero(same_format_dyn_y)
    same_format_y_lag_1 = same_format_dyn_y[-1] if same_format_dyn_y else 0.0
    other_format_y_mean_5 = _mean_or_zero(other_format_dyn_y[-5:])
    y_lag_2 = past_dyn_y[-2] if len(past_dyn_y) >= 2 else 0.0
    y_trend_3_vs_10 = _mean_or_zero(past_dyn_y[-3:]) - _mean_or_zero(past_dyn_y[-10:])

    feats: dict[str, float] = {
        "log_usual_views": log_usual_views,
        "log_followers": log_followers,
        "log_usual_per_follower": log_usual_per_follower,
        "history_posts_log1p": math.log1p(float(history_posts)),
        "ratio_last_1": ratio_last_1,
        "ratio_last_3_mean": ratio_last_3_mean,
        "ratio_last_5_mean": ratio_last_5_mean,
        "ratio_last_10_std": ratio_last_10_std,
        "ratio_last_10_mad": ratio_last_10_mad,
        "ratio_trend_3_vs_10": ratio_trend_3_vs_10,
        "short_share_last_10": short_share_last_10,
        "median_duration_log1p_last_10": log1p_median_duration,
        "days_since_last_post_log1p": math.log1p(days_since_last),
        "posts_per_30d": posts_per_30d,
        "target_is_short": t_short,
        "target_duration_log1p": log1p_target_duration,
        "target_weekday": weekday,
        "target_hour": hour,
        "target_is_weekend": is_weekend,
        "ratio_last_1_abs": abs(ratio_last_1),
        "ratio_3_vs_1": ratio_last_3_mean - ratio_last_1,
        "duration_ratio_log": log1p_target_duration - log1p_median_duration,
        "short_shift": t_short - short_share_last_10,
        "posts_per_30d_per_hist": posts_per_30d / (float(history_posts) + 1.0),
        # Scale-normalized same-format history + lagged dynamics
        "ratio_last_20_mean": ratio_last_20_mean,
        "usual_vs_history_mean": usual_vs_history_mean,
        "short_median_vs_usual_log": short_median_vs_usual_log,
        "same_format_mean_vs_usual_log": same_format_mean_vs_usual_log,
        "same_format_median_vs_usual_log": same_format_median_vs_usual_log,
        "same_format_median_smoothed_vs_usual_log": same_format_median_smoothed_vs_usual_log,
        "same_format_median_last5_vs_usual_log": same_format_median_last5_vs_usual_log,
        "same_format_median_last20_vs_usual_log": same_format_median_last20_vs_usual_log,
        "same_format_last_vs_usual_log": same_format_last_vs_usual_log,
        "same_format_y_mean_5": same_format_y_mean_5,
        "same_format_y_median_all": same_format_y_median_all,
        "y_lag_2": y_lag_2,
        "y_trend_3_vs_10": y_trend_3_vs_10,
        # Additional scale-normalized format-history, dynamics, and cadence features
        "ratio_last_30_mean": ratio_last_30_mean,
        "ratio_last_10_min": ratio_last_10_min,
        "views_slope_10": views_slope_10,
        "gap_ratio_last_vs_med": gap_ratio_last_vs_med,
        "posts_last_365d": posts_last_365d,
        "short_count_log1p": short_count_log1p,
        "hist_range_log": hist_range_log,
        "format_median_diff_log": format_median_diff_log,
        "same_format_logmean_vs_usual_log": same_format_logmean_vs_usual_log,
        "same_format_logmean_last10_vs_usual_log": same_format_logmean_last10_vs_usual_log,
        "same_format_median_last10_vs_usual_log": same_format_median_last10_vs_usual_log,
        "target_dur_vs_same_format_log": target_dur_vs_same_format_log,
        "same_format_y_mean_all": same_format_y_mean_all,
        "same_format_y_lag_1": same_format_y_lag_1,
        "other_format_y_mean_5": other_format_y_mean_5,
    }

    if include_title_stats:
        feats.update(extract_title_stats(target_title))

    return feats, usual_views, history_posts


def feature_vector(feature_dict: dict[str, float], feature_names: Sequence[str]) -> list[float]:
    return [float(feature_dict[name]) for name in feature_names]
