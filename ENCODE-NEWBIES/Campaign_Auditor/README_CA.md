# Campaign Auditor (Agent 3) — Spend It Right

Machine learning system that scores a creator on two independent dimensions:
- Trust Score: reliability of observable historical engagement/posting patterns.
- Campaign Fit Score: semantic relevance of recent content to a campaign brief.

## Dataset

Source: `posts.csv` (YouNiverse-style YouTube metadata).

Schema (actual): `creator_name, creator_id, followers, video_id, title, date, views,
description, comments, tags, category_id, default_audio_language, likes, duration,
collected_at, seconds, is_short`.

Notes:
- `tags` are pipe-separated strings, converted to lists.
- `description` and `default_audio_language` can be missing.
- `likes`/`comments` may be missing.
- No negative engagement found; invalid/negative values are rejected.
- 54,708 posts, 299 creators, date range 2012-2026.

Limitations:
- Historical data only; views collected at crawl time.
- Engagement anomalies may be normal viral behaviour.
- Cannot establish fake followers or actual fraud.
- Labels generated heuristically are candidate labels, not verified ground truth.

## Setup

```bash
uv venv --python 3.11 .venv
uv pip install --python .venv/Scripts/python.exe -r requirements.txt
```

## Build processed data

```bash
.venv/Scripts/python.exe scripts/build_processed_dataset.py
.venv/Scripts/python.exe scripts/build_labeled_dataset.py
```

## Train classifier

```bash
.venv/Scripts/python.exe training/train_classifier.py
```

## Run API

```bash
.venv/Scripts/python.exe -m uvicorn api.main:app --host 0.0.0.0 --port 8000
```

Health: `GET /health`
Audit: `POST /campaign-auditor/audit`

## Tests

```bash
.venv/Scripts/python.exe -m pytest -q
```

## Evaluation

```bash
.venv/Scripts/python.exe training/evaluate.py
.venv/Scripts/python.exe training/calibrate_scores.py
```

## Input/Output

See `samples/audit_request.json` and `samples/audit_response.json`.

## Algorithms

- View/like anomalies: log1p views, past-only rolling median and MAD, robust Z = 0.6745*(x-median)/MAD (MAD=0 handled), like-to-view ratio Z, Isolation Forest.
- Posting gaps: median interval, max gap, gap score = max gap / median interval, recent gap.
- Topic switch: SentenceTransformer all-MiniLM-L6-v2 embeddings, cosine similarity between recent (last 5) and earlier posts.
- Classifier: SentenceTransformer embeddings + OneVsRest Logistic Regression, multi-label.
- Fit score: recency-weighted mean max topic similarity minus excluded-content penalty, clipped to [0,1].
- Trust score: starts at 1.0, subtracts calibrated penalties, avoids double-counting by evidence overlap, clipped to [0,1].

A trust score reflects reliability of observable patterns, not proof of fraud.
PY