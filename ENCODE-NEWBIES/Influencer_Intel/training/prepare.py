"""
Data preparation for Agent 2: Influencer Intel.

Reads raw creator/video CSVs (`data/raw/posts.csv` and optional `data/raw/unseen_creators.csv`),
anonymizes creator identities to C001, C002, ... (keeping the mapping local & gitignored),
sorts chronologically per creator, computes strictly past-only features and target ratio `y`,
and saves clean processed splits in `data/processed/`.

Note: Uses pure Python stdlib `csv` + `json` so it runs cleanly even without extra deps.
"""

from __future__ import annotations

import argparse
import csv
import json
import random
import re
from collections import defaultdict
from pathlib import Path

from features import (
    MIN_HISTORY_POSTS,
    USUAL_WINDOW,
    build_feature_dict,
    compute_log_ratio,
    parse_iso_datetime,
)


def parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser(description="Prepare anonymized temporal splits for Influencer Intel.")
    p.add_argument("--posts", type=Path, default=Path("data/raw/posts.csv"))
    p.add_argument("--unseen", type=Path, default=Path("data/raw/unseen_creators.csv"))
    p.add_argument("--out-dir", type=Path, default=Path("data/processed"))
    p.add_argument("--seed", type=int, default=42)
    p.add_argument("--unseen-frac", type=float, default=0.10, help="Fallback holdout fraction if unseen CSV missing")
    p.add_argument("--train-cutoff", type=str, default="2026-07-01T00:00:00+00:00")
    p.add_argument("--tune-cutoff", type=str, default="2026-09-15T00:00:00+00:00")
    p.add_argument("--min-history", type=int, default=MIN_HISTORY_POSTS)
    return p.parse_args()


def load_unseen_ids(
    unseen_path: Path, all_creator_ids: list[str], seed: int, frac: float
) -> tuple[set[str], str, set[str]]:
    names: set[str] = set()
    if unseen_path.exists():
        with unseen_path.open("r", encoding="utf-8-sig", newline="") as f:
            reader = csv.DictReader(f)
            listed = set()
            for row in reader:
                cid = (row.get("creator_id") or "").strip()
                name = (row.get("creator_name") or "").strip()
                if name:
                    names.add(name)
                if cid:
                    listed.add(cid)
        overlap = listed & set(all_creator_ids)
        if overlap:
            return overlap, "unseen_creators_csv", names
    rng = random.Random(seed)
    ids = sorted(all_creator_ids)
    rng.shuffle(ids)
    n_holdout = max(1, round(len(ids) * frac))
    return set(ids[:n_holdout]), f"random_holdout_seed_{seed}", names


def mask_sensitive(text: str, sensitive_terms: list[str]) -> str:
    """Redact creator names / raw IDs so submitted history titles contain no PII."""
    if not text:
        return text
    out = text
    for term in sensitive_terms:
        out = re.sub(re.escape(term), "[redacted]", out, flags=re.IGNORECASE)
    return out


def main() -> None:
    args = parse_args()
    args.out_dir.mkdir(parents=True, exist_ok=True)

    train_cutoff = parse_iso_datetime(args.train_cutoff)
    tune_cutoff = parse_iso_datetime(args.tune_cutoff)

    if not args.posts.exists():
        raise FileNotFoundError(f"Posts CSV not found: {args.posts}")

    by_creator: dict[str, list[dict]] = defaultdict(list)
    collected_dates: list[str] = []
    post_creator_names: set[str] = set()
    seen_videos: set[tuple[str, str]] = set()
    skipped_invalid = 0
    skipped_dupes = 0

    with args.posts.open("r", encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        for row in reader:
            cid = (row.get("creator_id") or "").strip()
            vid = (row.get("video_id") or "").strip()
            creator_name = (row.get("creator_name") or "").strip()
            if creator_name:
                post_creator_names.add(creator_name)
            raw_date = (row.get("date") or "").strip()
            raw_views = (row.get("views") or "").strip()
            raw_followers = (row.get("followers") or "").strip()
            if not cid or not raw_date or raw_views == "" or raw_followers == "":
                skipped_invalid += 1
                continue

            if vid:
                key = (cid, vid)
                if key in seen_videos:
                    skipped_dupes += 1
                    continue
                seen_videos.add(key)

            try:
                dt = parse_iso_datetime(raw_date)
                views = max(0.0, float(raw_views))
                followers = max(0.0, float(raw_followers))
                duration_s = max(0.0, float(row.get("seconds") or 0.0))
                is_short = 1 if str(row.get("is_short") or "0").strip() in ("1", "True", "true") else 0
            except ValueError:
                skipped_invalid += 1
                continue

            collected_at = (row.get("collected_at") or "").strip()
            if collected_at:
                collected_dates.append(collected_at)

            # Intentionally DO NOT carry target-post `likes` into feature records
            by_creator[cid].append(
                {
                    "video_id": vid,
                    "post_date": dt.isoformat(),
                    "title": (row.get("title") or "").strip(),
                    "views": views,
                    "followers": followers,
                    "duration_s": duration_s,
                    "is_short": is_short,
                }
            )

    all_raw_ids = sorted(by_creator.keys())
    anon_map = {raw_id: f"C{idx:03d}" for idx, raw_id in enumerate(all_raw_ids, start=1)}
    unseen_raw_ids, unseen_source, unseen_names = load_unseen_ids(args.unseen, all_raw_ids, args.seed, args.unseen_frac)
    # Terms to redact from any submitted free-text output (titles in anon_histories.json)
    sensitive_terms = sorted(
        {t for t in (post_creator_names | unseen_names | set(all_raw_ids)) if t and len(t) >= 3},
        key=len,
        reverse=True,
    )

    # Save local gitignored mapping (never expose creator names in submitted reports/artifacts)
    map_path = args.out_dir / "creator_id_map.json"
    map_path.write_text(
        json.dumps(
            {
                "note": "LOCAL ONLY - gitignored. Do not submit creator IDs/names.",
                "raw_to_anon": anon_map,
                "unseen_anon_ids": sorted(anon_map[rid] for rid in unseen_raw_ids),
            },
            indent=2,
        ),
        encoding="utf-8",
    )

    records: list[dict] = []
    split_counts: dict[str, int] = defaultdict(int)
    creator_histories: dict[str, list[dict]] = {}

    for raw_id in all_raw_ids:
        anon_id = anon_map[raw_id]
        is_unseen = raw_id in unseen_raw_ids
        posts = sorted(by_creator[raw_id], key=lambda p: parse_iso_datetime(p["post_date"]))
        creator_histories[anon_id] = [
            {
                "post_date": p["post_date"],
                "title": mask_sensitive(p["title"], sensitive_terms),
                "views": p["views"],
                "duration_s": p["duration_s"],
                "is_short": p["is_short"],
                "followers": p["followers"],
            }
            for p in posts
        ]

        past_so_far: list[dict] = []
        for idx, post in enumerate(posts):
            if len(past_so_far) >= args.min_history:
                feats, usual_views, history_count = build_feature_dict(
                    as_of_date=post["post_date"],
                    followers=post["followers"],
                    past_posts=past_so_far,
                    target_duration_s=post["duration_s"],
                    target_is_short=post["is_short"],
                    target_title=post["title"],
                    include_title_stats=True,
                    usual_window=USUAL_WINDOW,
                )
                post_dt = parse_iso_datetime(post["post_date"])
                if is_unseen:
                    split = "unseen_test" if post_dt >= tune_cutoff else "unseen_all_earlier"
                elif post_dt < train_cutoff:
                    split = "train"
                elif post_dt < tune_cutoff:
                    split = "tune"
                else:
                    split = "test"

                last_3_views = [p["views"] for p in past_so_far[-3:]]
                baseline_last3_mean_views = sum(last_3_views) / len(last_3_views)
                target_y = compute_log_ratio(post["views"], usual_views)

                rec = {
                    "row_id": f"{anon_id}_{idx:04d}",
                    "creator_id": anon_id,
                    "is_unseen": is_unseen,
                    "split": split,
                    "as_of_date": post["post_date"],
                    "followers": post["followers"],
                    "views": post["views"],
                    "usual_views": usual_views,
                    "baseline_last3_mean_views": baseline_last3_mean_views,
                    "history_posts": history_count,
                    "y": target_y,
                }
                rec.update(feats)
                records.append(rec)
                split_counts[split] += 1

            # Append AFTER computing features for the current post
            past_so_far.append(
                {
                    "post_date": post["post_date"],
                    "title": post["title"],
                    "views": post["views"],
                    "duration_s": post["duration_s"],
                    "is_short": post["is_short"],
                }
            )

    dataset_path = args.out_dir / "dataset.jsonl"
    with dataset_path.open("w", encoding="utf-8") as f:
        for rec in records:
            f.write(json.dumps(rec) + "\n")

    # Save anonymized creator histories for demos / parity tests
    histories_path = args.out_dir / "anon_histories.json"
    histories_path.write_text(json.dumps(creator_histories), encoding="utf-8")

    # Build compact Python -> TypeScript feature parity fixture (titles already sanitized)
    parity_cases: list[dict] = []

    def add_parity_case(name: str, request: dict) -> None:
        feats, usual, hist = build_feature_dict(
            as_of_date=request["as_of_date"],
            followers=request["followers"],
            past_posts=request["past_posts"],
            target_duration_s=request.get("target_duration_s"),
            target_is_short=request.get("target_is_short"),
            target_title=request.get("target_title"),
            include_title_stats=True,
            usual_window=request.get("usual_window", USUAL_WINDOW),
        )
        parity_cases.append(
            {
                "name": name,
                "request": request,
                "expected": {"features": feats, "usual_views": usual, "history_posts": hist},
            }
        )

    def parity_request_from_history(posts: list[dict], idx: int) -> dict:
        past = posts[max(0, idx - 12):idx]
        target = posts[idx]
        return {
            "as_of_date": target["post_date"],
            "followers": target["followers"],
            "past_posts": [
                {
                    "post_date": p["post_date"],
                    "title": p["title"],
                    "views": p["views"],
                    "duration_s": p["duration_s"],
                    "is_short": p["is_short"],
                }
                for p in past
            ],
            "target_duration_s": target["duration_s"],
            "target_is_short": target["is_short"],
            "target_title": target["title"],
            "usual_window": USUAL_WINDOW,
        }

    # One mid-history case per creator (compact slice) plus a late-history case for the first few creators
    for cid in sorted(creator_histories):
        posts = creator_histories[cid]
        if len(posts) >= 2:
            add_parity_case(f"{cid}_mid", parity_request_from_history(posts, max(1, len(posts) // 2)))
    for cid in sorted(creator_histories)[:5]:
        posts = creator_histories[cid]
        if len(posts) >= 2:
            add_parity_case(f"{cid}_late", parity_request_from_history(posts, len(posts) - 1))

    # Ensure a case with non-BMP emoji in target title exercises UTF-16 vs code-point length parity
    for cid in sorted(creator_histories):
        posts = creator_histories[cid]
        found = False
        for pidx in range(1, len(posts)):
            if any(ord(ch) > 0xFFFF for ch in posts[pidx]["title"]):
                add_parity_case(f"{cid}_emoji_title", parity_request_from_history(posts, pidx))
                found = True
                break
        if found:
            break

    synthetic_past = [
        {"post_date": "2026-08-01T12:00:00Z", "title": "Old post", "views": 10000, "duration_s": 300, "is_short": 0},
        {"post_date": "2026-08-10T12:00:00Z", "title": "Second post", "views": 12000, "duration_s": 420, "is_short": 0},
        {"post_date": "2026-08-20T12:00:00Z", "title": "Short clip #1", "views": 9000, "duration_s": 55, "is_short": 1},
        # Exactly on as_of_date and strictly after must be dropped by both implementations
        {"post_date": "2026-09-01T00:00:00Z", "title": "Same-day leak", "views": 9999999, "duration_s": 30, "is_short": 1},
        {"post_date": "2026-09-05T12:00:00Z", "title": "Future leak", "views": 8888888, "duration_s": 20, "is_short": 1},
    ]
    add_parity_case(
        "synthetic_fallback_date_only",
        {
            "as_of_date": "2026-09-01",
            "followers": 50000,
            "past_posts": synthetic_past,
            "usual_window": USUAL_WINDOW,
        },
    )
    add_parity_case(
        "synthetic_emoji_question_offset",
        {
            "as_of_date": "2026-09-01T00:00:00+0000",
            "followers": 123456.0,
            "past_posts": synthetic_past,
            "target_duration_s": 59.5,
            "target_is_short": True,
            "target_title": "🚀 Launch Day! Part #2 😀 Why? 100% real",
            "usual_window": USUAL_WINDOW,
        },
    )
    add_parity_case(
        "synthetic_naive_space_timestamp",
        {
            "as_of_date": "2026-09-01 12:30:00",
            "followers": 1000.0,
            "past_posts": synthetic_past,
            "target_duration_s": 0.0,
            "target_is_short": 0,
            "target_title": "",
            "usual_window": USUAL_WINDOW,
        },
    )

    parity_path = args.out_dir / "feature_parity.json"
    parity_path.write_text(json.dumps({"cases": parity_cases}, indent=2), encoding="utf-8")

    collected_range = (min(collected_dates), max(collected_dates)) if collected_dates else ("unknown", "unknown")
    summary = {
        "total_raw_creators": len(all_raw_ids),
        "seen_creators": len(all_raw_ids) - len(unseen_raw_ids),
        "unseen_creators": len(unseen_raw_ids),
        "unseen_source": unseen_source,
        "unseen_anon_ids": sorted(anon_map[rid] for rid in unseen_raw_ids),
        "total_eligible_examples": len(records),
        "skipped_invalid_rows": skipped_invalid,
        "skipped_duplicate_rows": skipped_dupes,
        "split_counts": dict(split_counts),
        "train_cutoff": train_cutoff.isoformat(),
        "tune_cutoff": tune_cutoff.isoformat(),
        "collected_at_min": collected_range[0],
        "collected_at_max": collected_range[1],
        "min_history_posts": args.min_history,
        "usual_window": USUAL_WINDOW,
        "seed": args.seed,
        "histories_titles_sanitized": True,
        "feature_parity_cases": len(parity_cases),
    }
    summary_path = args.out_dir / "prep_summary.json"
    summary_path.write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
